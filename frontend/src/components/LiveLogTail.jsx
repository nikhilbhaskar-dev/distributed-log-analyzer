import { useEffect, useMemo, useRef, useState } from 'react'
import { Terminal, Search, Pause, Play, Filter } from 'lucide-react'

const SERVICES = [
  'ALL',
  'api-gateway',
  'auth-service',
  'order-service',
  'payment-gateway',
  'inventory-db',
]

const SEVERITIES = ['ALL', 'INFO', 'WARN', 'ERROR']

const LEVEL_BADGE = {
  INFO: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  WARN: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  ERROR: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
}

export default function LiveLogTail({
  logs,
  selectedService,
  onSelectService,
}) {
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState('ALL')
  const [paused, setPaused] = useState(false)
  const [frozenLogs, setFrozenLogs] = useState([])
  const scrollContainerRef = useRef(null)

  const displaySource = paused ? frozenLogs : logs

  const togglePause = () => {
    if (!paused) {
      setFrozenLogs(logs)
      setPaused(true)
    } else {
      setPaused(false)
    }
  }

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase()
    return displaySource.filter((log) => {
      if (selectedService !== 'ALL' && log.service !== selectedService) {
        return false
      }
      if (severity !== 'ALL' && log.level !== severity) {
        return false
      }
      if (query) {
        const hay = `${log.service} ${log.trace_id} ${log.status_code} ${log.message}`.toLowerCase()
        if (!hay.includes(query)) return false
      }
      return true
    })
  }, [displaySource, selectedService, severity, search])

  useEffect(() => {
    if (paused) return
    const el = scrollContainerRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [filteredLogs, paused])

  return (
    <section className="flex flex-col rounded-xl border border-slate-800 bg-[#111827] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Streaming Log Console
          </h2>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
            {filteredLogs.length} lines
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter trace_id, message, status..."
              className="w-52 rounded-lg border border-slate-700 bg-[#090D16] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none sm:w-60"
            />
          </div>

          {/* Service dropdown */}
          <div className="relative flex items-center">
            <Filter className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
            <select
              value={selectedService}
              onChange={(e) => onSelectService(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#090D16] py-1.5 pl-8 pr-3 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              {SERVICES.map((svc) => (
                <option key={svc} value={svc}>
                  {svc === 'ALL' ? 'All Services' : svc}
                </option>
              ))}
            </select>
          </div>

          {/* Severity pills */}
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#090D16] p-0.5">
            {SEVERITIES.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setSeverity(lvl)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  severity === lvl
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          {/* Pause/Resume toggle */}
          <button
            type="button"
            onClick={togglePause}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              paused
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
            }`}
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        className="h-72 overflow-y-auto rounded-lg border border-slate-800/90 bg-[#090D16] p-2 font-mono text-xs"
      >
        {filteredLogs.length === 0 ? (
          <div className="flex h-full items-center justify-center text-slate-500">
            No matching log events in stream buffer.
          </div>
        ) : (
          <div className="space-y-1">
            {filteredLogs.slice(-180).map((log, idx) => {
              const badge = LEVEL_BADGE[log.level] || LEVEL_BADGE.INFO
              const timeStr = (log.timestamp || '').slice(11, 23)
              return (
                <div
                  key={`${log.trace_id}-${log.service}-${idx}`}
                  className={`flex flex-wrap items-center gap-2 rounded px-2 py-1 hover:bg-slate-900/90 ${
                    log.level === 'ERROR' ? 'bg-rose-950/15' : ''
                  }`}
                >
                  <span className="shrink-0 text-[11px] text-slate-500">
                    {timeStr}
                  </span>
                  <span
                    className={`w-13 shrink-0 rounded border px-1.5 py-0.5 text-center text-[10px] font-semibold ${badge}`}
                  >
                    {log.level}
                  </span>
                  <span className="w-32 shrink-0 truncate text-cyan-300">
                    {log.service}
                  </span>
                  <span
                    className={`w-10 shrink-0 text-[11px] ${
                      log.status_code >= 500
                        ? 'text-rose-400'
                        : log.status_code >= 400
                          ? 'text-amber-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {log.status_code}
                  </span>
                  <span className="w-16 shrink-0 text-right text-[11px] text-slate-400">
                    {Number(log.latency_ms || 0).toFixed(0)}ms
                  </span>
                  <span className="shrink-0 text-[11px] text-indigo-300/80">
                    {log.trace_id}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-slate-200">
                    {log.message}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
