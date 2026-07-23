/**
 * Directed microservice dependency-graph incident correlator grouping cascading alerts.
 */
import { SERVICE_DEPENDENCIES } from '../streaming/serviceSimulator.js'

const SERVICE_DEPTH = {
  'api-gateway': 0,
  'auth-service': 1,
  'order-service': 1,
  'payment-gateway': 2,
  'inventory-db': 2,
}

const UPSTREAM_CALLERS = {}
for (const svc of Object.keys(SERVICE_DEPENDENCIES)) {
  UPSTREAM_CALLERS[svc] = []
}
for (const [parent, children] of Object.entries(SERVICE_DEPENDENCIES)) {
  for (const child of children) {
    UPSTREAM_CALLERS[child].push(parent)
  }
}

export class IncidentCorrelator {
  constructor(maxIncidents = 50) {
    this.maxIncidents = maxIncidents
    this.incidents = []
    this.byId = new Map()
    this.counter = 1000
    this.healthyStreak = 0
  }

  _findPropagationPath(rootService, anomalousSet) {
    const path = [rootService]
    const visited = new Set([rootService])
    const frontier = [rootService]

    while (frontier.length > 0) {
      const current = frontier.shift()
      for (const caller of UPSTREAM_CALLERS[current] || []) {
        if (anomalousSet.has(caller) && !visited.has(caller)) {
          visited.add(caller)
          path.push(caller)
          frontier.push(caller)
        }
      }
    }
    return path
  }

  _extractSampleTraces(affectedServices, recentLogs, limit = 9) {
    const affectedSet = new Set(affectedServices)
    const errorLogs = []
    for (let i = recentLogs.length - 1; i >= 0; i--) {
      const log = recentLogs[i]
      if (
        affectedSet.has(log.service) &&
        (log.level === 'ERROR' || log.level === 'WARN')
      ) {
        errorLogs.push(log)
      }
    }
    if (errorLogs.length === 0) return []

    const traceGroups = new Map()
    for (const log of errorLogs) {
      const tid = log.trace_id || ''
      if (!traceGroups.has(tid)) traceGroups.set(tid, [])
      traceGroups.get(tid).push(log)
    }

    const sortedGroups = Array.from(traceGroups.values()).sort(
      (a, b) => b.length - a.length,
    )
    const samples = []
    for (const grp of sortedGroups) {
      grp.sort(
        (a, b) => (SERVICE_DEPTH[b.service] || 0) - (SERVICE_DEPTH[a.service] || 0),
      )
      for (const item of grp) {
        samples.push(item)
        if (samples.length >= limit) return samples
      }
    }
    return samples
  }

  _serialize(inc) {
    const { _startedEpoch, ...rest } = inc
    return rest
  }

  correlate(snapshot, anomalyEval, recentLogs) {
    const nowEpoch = Date.now() / 1000
    const nowIso = new Date(nowEpoch * 1000).toISOString()
    const svcEvals = anomalyEval.services || {}
    const svcMetrics = snapshot.services || {}

    const anomalousServices = Object.entries(svcEvals)
      .filter(([, info]) => info.is_anomaly)
      .map(([svc]) => svc)

    if (anomalousServices.length === 0) {
      this.healthyStreak += 1
      if (this.healthyStreak >= 2) {
        for (const inc of this.incidents) {
          if (inc.status === 'active') {
            inc.status = 'resolved'
            inc.resolved_at = nowIso
            inc.mttr_seconds = Math.round((nowEpoch - inc._startedEpoch) * 10) / 10
          }
        }
      }
      return { incidents: this.listIncidents(), newlyCreated: [] }
    }

    this.healthyStreak = 0
    const anomalousSet = new Set(anomalousServices)

    const rootService = anomalousServices.slice().sort((a, b) => {
      const depthDiff = (SERVICE_DEPTH[b] || 0) - (SERVICE_DEPTH[a] || 0)
      if (depthDiff !== 0) return depthDiff
      const errDiff =
        (svcMetrics[b]?.error_rate || 0) - (svcMetrics[a]?.error_rate || 0)
      if (errDiff !== 0) return errDiff
      return (svcMetrics[b]?.p95_latency_ms || 0) - (svcMetrics[a]?.p95_latency_ms || 0)
    })[0]

    const propagationPath = this._findPropagationPath(rootService, anomalousSet)
    const affectedServices = Array.from(
      new Set([...propagationPath, ...anomalousServices]),
    )
    const sampleTraces = this._extractSampleTraces(affectedServices, recentLogs)

    const rootMetrics = svcMetrics[rootService] || {}
    const rootEval = svcEvals[rootService] || {}
    const severity = affectedServices.some(
      (s) => svcEvals[s]?.health === 'Critical',
    )
      ? 'Critical'
      : 'Degraded'

    const existing = this.incidents.find(
      (inc) => inc.status === 'active' && inc.root_cause_service === rootService,
    )

    const newlyCreated = []
    if (existing) {
      existing.last_seen = nowIso
      existing.severity = severity
      existing.affected_services = affectedServices
      existing.propagation_path = propagationPath
      existing.peak_error_rate =
        Math.round(
          Math.max(existing.peak_error_rate, rootMetrics.error_rate || 0) * 10000,
        ) / 10000
      existing.peak_p95_ms =
        Math.round(
          Math.max(existing.peak_p95_ms, rootMetrics.p95_latency_ms || 0) * 100,
        ) / 100
      existing.correlated_alert_count += anomalousServices.length
      if (sampleTraces.length > 0) {
        existing.sample_traces = sampleTraces
      }
    } else {
      this.counter += 1
      const id = `INC-${this.counter}`
      const incident = {
        id,
        title: `${rootService} failure cascading across ${affectedServices.length} services`,
        summary:
          (rootEval.reasons && rootEval.reasons[0]) ||
          'Anomalous latency/error cascade',
        root_cause_service: rootService,
        affected_services: affectedServices,
        propagation_path: propagationPath,
        severity,
        status: 'active',
        started_at: nowIso,
        last_seen: nowIso,
        resolved_at: null,
        mttr_seconds: null,
        _startedEpoch: nowEpoch,
        peak_error_rate: Math.round((rootMetrics.error_rate || 0) * 10000) / 10000,
        peak_p95_ms: Math.round((rootMetrics.p95_latency_ms || 0) * 100) / 100,
        correlated_alert_count: anomalousServices.length,
        sample_traces: sampleTraces,
        rca_report: null,
      }
      this.incidents.unshift(incident)
      this.byId.set(id, incident)
      if (this.incidents.length > this.maxIncidents) {
        const removed = this.incidents.pop()
        if (removed) this.byId.delete(removed.id)
      }
      newlyCreated.push(this._serialize(incident))
    }

    return { incidents: this.listIncidents(), newlyCreated }
  }

  listIncidents() {
    return this.incidents.map((inc) => this._serialize(inc))
  }

  getIncident(id) {
    const inc = this.byId.get(id)
    return inc ? this._serialize(inc) : null
  }

  attachRca(id, rcaReport) {
    const inc = this.byId.get(id)
    if (!inc) return null
    inc.rca_report = rcaReport
    return this._serialize(inc)
  }
}
