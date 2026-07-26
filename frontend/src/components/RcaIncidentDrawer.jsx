import { useState } from 'react'
import {
  X,
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  AlertOctagon,
  Wrench,
  FileCode2,
  Loader2,
} from 'lucide-react'

export default function RcaIncidentDrawer({
  incident,
  onClose,
  onGenerateRca,
}) {
  const [copied, setCopied] = useState(false)
  const [loadingRca, setLoadingRca] = useState(false)

  if (!incident) return null

  const rca = incident.rca_report

  const handleGenerate = async () => {
    setLoadingRca(true)
    try {
      await onGenerateRca(incident.id)
    } finally {
      setLoadingRca(false)
    }
  }

  const handleCopyMarkdown = async () => {
    const markdown =
      rca?.markdown_summary ||
      `# ${incident.id}: ${incident.title}\n\n- **Root Cause Service:** ${incident.root_cause_service}\n- **Propagation Path:** ${(incident.propagation_path || []).join(' -> ')}`
    try {
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard fallback ignored if blocked
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-[#0D1321] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-rose-300">
                {incident.id}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  incident.status === 'active'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                }`}
              >
                {incident.status}
              </span>
              {incident.mttr_seconds != null && (
                <span className="font-mono text-xs text-slate-400">
                  MTTR: {incident.mttr_seconds}s
                </span>
              )}
            </div>
            <h3 className="mt-2 text-base font-semibold text-slate-100">
              {incident.title}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-200 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied Markdown</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="Close RCA drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Failure Propagation Path */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
              Failure Propagation Path
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              {(incident.propagation_path || [incident.root_cause_service]).map(
                (svc, idx, arr) => (
                  <div key={svc} className="flex items-center gap-2">
                    <span
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-medium ${
                        idx === 0
                          ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                      }`}
                    >
                      {svc}
                      {idx === 0 ? ' (root)' : ''}
                    </span>
                    {idx < arr.length - 1 && (
                      <ArrowRight className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>
                ),
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-4 font-mono text-xs text-slate-400">
              <span>
                Peak Error Rate:{' '}
                <strong className="text-rose-300">
                  {((incident.peak_error_rate || 0) * 100).toFixed(1)}%
                </strong>
              </span>
              <span>
                Peak p95 Latency:{' '}
                <strong className="text-amber-300">
                  {incident.peak_p95_ms || 0} ms
                </strong>
              </span>
              <span>
                Correlated Alerts:{' '}
                <strong className="text-slate-200">
                  {incident.correlated_alert_count || 1}
                </strong>
              </span>
            </div>
          </div>

          {/* AI Root-Cause Analysis Report */}
          <div className="rounded-xl border border-cyan-500/30 bg-[#111827] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Sparkles className="h-4 w-4 text-cyan-400" />
                AI Root-Cause Analysis
              </h4>
              {rca ? (
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                  {rca.provider}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={loadingRca}
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
                >
                  {loadingRca && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Generate AI RCA
                </button>
              )}
            </div>

            {rca ? (
              <div className="space-y-4 text-sm">
                <p className="leading-relaxed text-slate-200">
                  {rca.executive_summary}
                </p>

                <div>
                  <h5 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Cascading Impact Chain
                  </h5>
                  <ol className="list-inside list-decimal space-y-1 font-mono text-xs text-slate-300">
                    {(rca.cascading_impact_chain || []).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ol>
                </div>

                <div>
                  <h5 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Key Error Signatures
                  </h5>
                  <ul className="space-y-1.5">
                    {(rca.key_error_signatures || []).map((sig, i) => (
                      <li
                        key={i}
                        className="rounded-md border border-slate-800 bg-[#090D16] px-2.5 py-1.5 font-mono text-xs text-rose-300"
                      >
                        {sig}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h5 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-400">
                    <Wrench className="h-3.5 w-3.5" />
                    Immediate Remediation Steps
                  </h5>
                  <ol className="list-inside list-decimal space-y-1.5 text-xs text-slate-200">
                    {(rca.immediate_remediation_steps || []).map((step, i) => (
                      <li key={i} className="leading-relaxed">
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Click &quot;Generate AI RCA&quot; to analyze correlated error traces and synthesize remediation steps.
              </p>
            )}
          </div>

          {/* Sample Error Traces */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <FileCode2 className="h-3.5 w-3.5 text-indigo-400" />
              Correlated Error Traces
            </h4>
            <div className="space-y-2">
              {(incident.sample_traces || []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  No trace samples captured for this window.
                </p>
              ) : (
                incident.sample_traces.map((trace, i) => (
                  <div
                    key={`${trace.trace_id}-${trace.service}-${i}`}
                    className="rounded-lg border border-slate-800/90 bg-[#090D16] p-2.5 font-mono text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-cyan-300">
                        {trace.service}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-indigo-300">{trace.trace_id}</span>
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-300">
                          HTTP {trace.status_code}
                        </span>
                        <span className="text-amber-300">
                          {trace.latency_ms}ms
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-slate-300">{trace.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
