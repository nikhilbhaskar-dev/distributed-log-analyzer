import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { TrendingUp } from 'lucide-react'

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null
  const point = payload[0]?.payload || {}
  return (
    <div className="rounded-lg border border-slate-700 bg-[#0F172A]/95 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 font-mono font-semibold text-slate-200">{label}</p>
      <div className="space-y-1 font-mono">
        <div className="flex items-center justify-between gap-4">
          <span className="text-cyan-300">Throughput:</span>
          <span className="font-semibold text-slate-100">
            {Number(point.events_per_sec || 0).toLocaleString()} EPS
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-rose-300">Error Spikes:</span>
          <span className="font-semibold text-rose-200">
            {point.error_count || 0} ({point.error_rate_pct || 0}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-amber-300">p95 Latency:</span>
          <span className="font-semibold text-slate-100">
            {point.p95_latency_ms || 0} ms
          </span>
        </div>
      </div>
    </div>
  )
}

export default function ThroughputChart({ history }) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-800 bg-[#111827] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <TrendingUp className="h-4 w-4 text-cyan-400" />
            Real-Time Throughput & Anomaly Timeline
          </h2>
          <p className="text-xs text-slate-400">
            Rolling 1-second Events/Sec and Error Spike overlays
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-cyan-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-cyan-400" /> Events / Sec
          </span>
          <span className="flex items-center gap-1.5 text-rose-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Error Spikes
          </span>
        </div>
      </div>

      <div className="min-h-[300px] flex-1">
        {history.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
            Waiting for initial 1-second telemetry window...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart
              data={history}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="epsGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
              <XAxis
                dataKey="time_label"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                minTickGap={24}
              />
              <YAxis
                yAxisId="left"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                width={54}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="#64748B"
                tick={{ fill: '#FDA4AF', fontSize: 11 }}
                width={42}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="events_per_sec"
                stroke="#22d3ee"
                strokeWidth={2}
                fill="url(#epsGradient)"
                isAnimationActive={false}
              />
              <Bar
                yAxisId="right"
                dataKey="error_count"
                fill="#f43f5e"
                radius={[3, 3, 0, 0]}
                maxBarSize={14}
                opacity={0.85}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
