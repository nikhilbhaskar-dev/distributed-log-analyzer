/**
 * 1-second sliding-window telemetry aggregator for per-service and global metrics.
 */
import { SERVICES } from '../streaming/serviceSimulator.js'

function percentile95(values) {
  const n = values.length
  if (n === 0) return 0
  if (n === 1) return Math.round(values[0] * 100) / 100
  const sorted = Float64Array.from(values).sort()
  const idx = Math.min(n - 1, Math.ceil(0.95 * n) - 1)
  return Math.round(sorted[idx] * 100) / 100
}

class SecondBucket {
  constructor(second) {
    this.second = second
    this.total = 0
    this.errors = 0
    this.warns = 0
    this.latSum = 0
    this.latencies = []
  }

  add(isError, isWarn, latency) {
    this.total += 1
    if (isError) this.errors += 1
    else if (isWarn) this.warns += 1
    this.latSum += latency
    if (this.latencies.length < 2048) {
      this.latencies.push(latency)
    } else if ((this.total & 3) === 0) {
      this.latencies[this.total % 2048] = latency
    }
  }
}

export class WindowAggregator {
  constructor(windowSeconds = 1, historySize = 120) {
    this.windowSeconds = Math.max(1, Number(windowSeconds))
    this.historySize = historySize
    this.totalLogsProcessed = 0
    this._activeSecond = Math.floor(Date.now() / 1000)
    this._globalBucket = new SecondBucket(this._activeSecond)
    this._serviceBuckets = Object.fromEntries(
      SERVICES.map((svc) => [svc, new SecondBucket(this._activeSecond)]),
    )
    this._history = []
    this._latestSnapshot = null
  }

  _resetBuckets(second) {
    this._activeSecond = second
    this._globalBucket = new SecondBucket(second)
    this._serviceBuckets = Object.fromEntries(
      SERVICES.map((svc) => [svc, new SecondBucket(second)]),
    )
  }

  ingestBatch(events) {
    if (!events || events.length === 0) return
    const g = this._globalBucket
    const buckets = this._serviceBuckets

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]
      const status = ev.status_code
      const level = ev.level
      const latency = Number(ev.latency_ms)
      const isError = level === 'ERROR' || status >= 500
      const isWarn = level === 'WARN' || (status >= 400 && status < 500)

      g.add(isError, isWarn, latency)
      let sb = buckets[ev.service]
      if (!sb) {
        sb = new SecondBucket(this._activeSecond)
        buckets[ev.service] = sb
      }
      sb.add(isError, isWarn, latency)
    }

    this.totalLogsProcessed += events.length
  }

  flushWindow(nowEpoch = null) {
    const ts = nowEpoch !== null ? nowEpoch : Date.now() / 1000
    const tsDate = new Date(ts * 1000)
    const tsIso = tsDate.toISOString()
    const timeLabel = tsIso.slice(11, 19)
    const g = this._globalBucket

    const eps = Math.round((g.total / this.windowSeconds) * 10) / 10
    const errorRate = g.total > 0 ? Math.round((g.errors / g.total) * 10000) / 10000 : 0
    const avgLat = g.total > 0 ? Math.round((g.latSum / g.total) * 100) / 100 : 0
    const p95Lat = percentile95(g.latencies)

    const servicesMetrics = {}
    for (const svc of SERVICES) {
      const sb = this._serviceBuckets[svc]
      const svcEps = Math.round((sb.total / this.windowSeconds) * 10) / 10
      const svcErrRate = sb.total > 0 ? Math.round((sb.errors / sb.total) * 10000) / 10000 : 0
      const svcAvg = sb.total > 0 ? Math.round((sb.latSum / sb.total) * 100) / 100 : 0
      const svcP95 = percentile95(sb.latencies)
      servicesMetrics[svc] = {
        service: svc,
        events_per_sec: svcEps,
        event_count: sb.total,
        error_count: sb.errors,
        warn_count: sb.warns,
        error_rate: svcErrRate,
        avg_latency_ms: svcAvg,
        p95_latency_ms: svcP95,
      }
    }

    const snapshot = {
      timestamp: tsIso,
      ts_epoch: Math.round(ts * 1000) / 1000,
      events_per_sec: eps,
      event_count: g.total,
      error_count: g.errors,
      warn_count: g.warns,
      error_rate: errorRate,
      avg_latency_ms: avgLat,
      p95_latency_ms: p95Lat,
      total_logs_processed: this.totalLogsProcessed,
      services: servicesMetrics,
    }

    this._history.push({
      timestamp: tsIso,
      time_label: timeLabel,
      events_per_sec: eps,
      error_count: g.errors,
      error_rate_pct: Math.round(errorRate * 10000) / 100,
      p95_latency_ms: p95Lat,
      is_anomaly: false,
    })
    if (this._history.length > this.historySize) {
      this._history.shift()
    }

    this._latestSnapshot = snapshot
    this._resetBuckets(Math.floor(ts) + 1)
    return snapshot
  }

  get history() {
    return this._history.slice()
  }

  get latestSnapshot() {
    return this._latestSnapshot
  }
}
