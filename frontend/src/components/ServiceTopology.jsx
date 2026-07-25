import {
  Globe,
  KeyRound,
  ShoppingCart,
  CreditCard,
  Database,
  AlertTriangle,
  Sparkles,
} from 'lucide-react'

const SERVICE_NODES = [
  {
    id: 'api-gateway',
    label: 'api-gateway',
    role: 'Edge Ingress',
    icon: Globe,
    xPct: 50,
    yPct: 16,
    x: 380,
    y: 58,
  },
  {
    id: 'auth-service',
    label: 'auth-service',
    role: 'JWT & Session',
    icon: KeyRound,
    xPct: 22,
    yPct: 50,
    x: 167,
    y: 180,
  },
  {
    id: 'order-service',
    label: 'order-service',
    role: 'Order Saga',
    icon: ShoppingCart,
    xPct: 68,
    yPct: 50,
    x: 517,
    y: 180,
  },
  {
    id: 'payment-gateway',
    label: 'payment-gateway',
    role: 'PSP Egress',
    icon: CreditCard,
    xPct: 48,
    yPct: 84,
    x: 365,
    y: 302,
  },
  {
    id: 'inventory-db',
    label: 'inventory-db',
    role: 'Postgres Pool',
    icon: Database,
    xPct: 82,
    yPct: 84,
    x: 623,
    y: 302,
  },
]

const EDGES = [
  { from: 'api-gateway', to: 'auth-service' },
  { from: 'api-gateway', to: 'order-service' },
  { from: 'order-service', to: 'payment-gateway' },
  { from: 'order-service', to: 'inventory-db' },
]

const HEALTH_STYLES = {
  Healthy: {
    border: 'border-emerald-500/40 hover:border-emerald-400',
    bg: 'bg-[#0F172A]/95',
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  Degraded: {
    border: 'border-amber-500/60 hover:border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.18)]',
    bg: 'bg-amber-950/20',
    dot: 'bg-amber-400 animate-pulse',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  },
  Critical: {
    border: 'border-rose-500/80 hover:border-rose-400 shadow-[0_0_22px_rgba(244,63,94,0.28)]',
    bg: 'bg-rose-950/30',
    dot: 'bg-rose-400 animate-ping',
    badge: 'bg-rose-500/20 text-rose-200 border-rose-500/50',
  },
}

export default function ServiceTopology({
  services,
  incidents,
  selectedService,
  onSelectService,
  onOpenIncident,
}) {
  const activeIncidents = incidents.filter((inc) => inc.status === 'active')
  const primaryIncident = activeIncidents[0] || null
  const affectedSet = new Set(primaryIncident?.affected_services || [])
  const rootService = primaryIncident?.root_cause_service || null

  const nodeById = Object.fromEntries(SERVICE_NODES.map((n) => [n.id, n]))

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-800 bg-[#111827] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Microservice Dependency Topology
          </h2>
          <p className="text-xs text-slate-400">
            Live DAG health & cascading failure propagation
          </p>
        </div>

        {primaryIncident ? (
          <button
            type="button"
            onClick={() => onOpenIncident(primaryIncident)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
            <span>
              {primaryIncident.id}: Root Cause {primaryIncident.root_cause_service}
            </span>
            <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
          </button>
        ) : (
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Healthy
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Degraded
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-400" /> Critical
            </span>
          </div>
        )}
      </div>

      <div className="relative min-h-[340px] flex-1 overflow-hidden rounded-lg border border-slate-800/80 bg-[#090D16]/90">
        {/* Background subtle dot grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage: 'radial-gradient(#334155 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        {/* SVG Directed Dependency Edges */}
        <svg
          viewBox="0 0 760 360"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <marker
              id="arrow-normal"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#475569" />
            </marker>
            <marker
              id="arrow-alert"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#f43f5e" />
            </marker>
          </defs>

          {EDGES.map((edge) => {
            const fromNode = nodeById[edge.from]
            const toNode = nodeById[edge.to]
            const isCascade =
              affectedSet.has(edge.from) && affectedSet.has(edge.to)

            // Offset slightly toward midpoint so arrows remain visible beside node cards
            const midX = (fromNode.x + toNode.x) / 2
            const midY = (fromNode.y + toNode.y) / 2

            return (
              <g key={`${edge.from}->${edge.to}`}>
                <line
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  stroke={isCascade ? 'rgba(244, 63, 94, 0.35)' : '#1E293B'}
                  strokeWidth={isCascade ? 5 : 2}
                />
                <line
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={midX}
                  y2={midY}
                  stroke={isCascade ? '#fb7185' : '#475569'}
                  strokeWidth={isCascade ? 2.5 : 1.75}
                  className={isCascade ? 'animate-edge-flow' : ''}
                  markerEnd={
                    isCascade ? 'url(#arrow-alert)' : 'url(#arrow-normal)'
                  }
                />
                {isCascade && (
                  <line
                    x1={midX}
                    y1={midY}
                    x2={toNode.x}
                    y2={toNode.y}
                    stroke="#f43f5e"
                    strokeWidth={2.5}
                    className="animate-edge-flow"
                  />
                )}
              </g>
            )
          })}
        </svg>

        {/* Positioned Interactive Service Cards */}
        {SERVICE_NODES.map((node) => {
          const Icon = node.icon
          const stats = services?.[node.id] || {}
          const health = stats.health || 'Healthy'
          const style = HEALTH_STYLES[health] || HEALTH_STYLES.Healthy
          const p95 = stats.p95_latency_ms ?? 0
          const errPct = ((stats.error_rate ?? 0) * 100).toFixed(1)
          const eps = stats.events_per_sec ?? 0
          const isSelected = selectedService === node.id
          const isRootCause = rootService === node.id

          return (
            <button
              key={node.id}
              type="button"
              onClick={() =>
                onSelectService(isSelected ? 'ALL' : node.id)
              }
              style={{
                left: `${node.xPct}%`,
                top: `${node.yPct}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`absolute w-[176px] sm:w-[192px] rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer backdrop-blur-sm ${
                style.border
              } ${style.bg} ${
                isSelected ? 'ring-2 ring-cyan-400/70' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span className="truncate font-mono text-xs font-semibold text-slate-100">
                    {node.label}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${style.badge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                  {isRootCause ? 'ROOT' : health}
                </span>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-1 border-t border-slate-800/80 pt-1.5 font-mono text-[10px]">
                <div>
                  <span className="block text-[9px] text-slate-500">p95</span>
                  <span
                    className={
                      p95 > 400
                        ? 'font-semibold text-rose-300'
                        : p95 > 150
                          ? 'text-amber-300'
                          : 'text-slate-200'
                    }
                  >
                    {p95.toFixed(0)}ms
                  </span>
                </div>
                <div>
                  <span className="block text-[9px] text-slate-500">ERR</span>
                  <span
                    className={
                      Number(errPct) >= 5
                        ? 'font-semibold text-rose-300'
                        : Number(errPct) >= 2
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }
                  >
                    {errPct}%
                  </span>
                </div>
                <div>
                  <span className="block text-[9px] text-slate-500">EPS</span>
                  <span className="text-cyan-300">{eps.toFixed(0)}</span>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
