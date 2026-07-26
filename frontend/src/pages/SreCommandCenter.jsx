import { useState } from 'react'
import { ShieldAlert, ChevronRight, CheckCircle2 } from 'lucide-react'
import { useTelemetryStream } from '../api/telemetryClient'
import Navbar from '../components/Navbar'
import TelemetryBar from '../components/TelemetryBar'
import ServiceTopology from '../components/ServiceTopology'
import ThroughputChart from '../components/ThroughputChart'
import LiveLogTail from '../components/LiveLogTail'
import RcaIncidentDrawer from '../components/RcaIncidentDrawer'

export default function SreCommandCenter() {
  const {
    connected,
    streamMode,
    scenario,
    metrics,
    history,
    services,
    incidents,
    logs,
    benchmarks,
    chaosLoading,
    triggerChaos,
    fetchIncidentRca,
  } = useTelemetryStream()

  const [selectedService, setSelectedService] = useState('ALL')
  const [activeIncidentId, setActiveIncidentId] = useState(null)

  const selectedIncident =
    incidents.find((inc) => inc.id === activeIncidentId) || null

  const handleOpenIncident = async (incident) => {
    setActiveIncidentId(incident.id)
    if (!incident.rca_report) {
      try {
        await fetchIncidentRca(incident.id)
      } catch {
        // Drawer handles manual retry if request fails
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100">
      <Navbar
        connected={connected}
        streamMode={streamMode}
        scenario={scenario}
        chaosLoading={chaosLoading}
        onTriggerChaos={triggerChaos}
      />

      <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6">
        <TelemetryBar
          metrics={metrics}
          incidents={incidents}
          benchmarks={benchmarks}
        />

        {/* Topology + Throughput Chart */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <ServiceTopology
              services={services}
              incidents={incidents}
              selectedService={selectedService}
              onSelectService={setSelectedService}
              onOpenIncident={handleOpenIncident}
            />
          </div>
          <div className="lg:col-span-6">
            <ThroughputChart history={history} />
          </div>
        </div>

        {/* Correlated Incidents Strip + Live Streaming Log Console */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="flex flex-col rounded-xl border border-slate-800 bg-[#111827] p-4 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  Correlated Incidents
                </h2>
                <p className="text-xs text-slate-400">
                  Click any incident to open AI Root-Cause Analysis
                </p>
              </div>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                {incidents.length} total
              </span>
            </div>

            <div className="h-72 space-y-2.5 overflow-y-auto pr-1">
              {incidents.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-4 text-center">
                  <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-400/80" />
                  <p className="text-xs font-medium text-slate-300">
                    All 5 microservices operating normally
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Use the Chaos Injection controls above to simulate cascading failures.
                  </p>
                </div>
              ) : (
                incidents.map((inc) => {
                  const isActive = inc.status === 'active'
                  return (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => handleOpenIncident(inc)}
                      className={`w-full rounded-lg border p-3 text-left transition cursor-pointer ${
                        isActive
                          ? 'border-rose-500/50 bg-rose-950/20 hover:border-rose-400'
                          : 'border-slate-800 bg-[#090D16] hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-cyan-300">
                            {inc.id}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              isActive
                                ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            }`}
                          >
                            {inc.status}
                          </span>
                        </div>
                        <ChevronRight className="h-4 w-4 text-slate-500" />
                      </div>
                      <p className="mt-1.5 text-xs font-medium text-slate-200">
                        {inc.title}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                        <span>Root: {inc.root_cause_service}</span>
                        <span>•</span>
                        <span>
                          Err: {((inc.peak_error_rate || 0) * 100).toFixed(1)}%
                        </span>
                        <span>•</span>
                        <span>p95: {inc.peak_p95_ms}ms</span>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </section>

          <div className="lg:col-span-8">
            <LiveLogTail
              logs={logs}
              selectedService={selectedService}
              onSelectService={setSelectedService}
            />
          </div>
        </div>
      </main>

      <RcaIncidentDrawer
        incident={selectedIncident}
        onClose={() => setActiveIncidentId(null)}
        onGenerateRca={fetchIncidentRca}
      />
    </div>
  )
}
