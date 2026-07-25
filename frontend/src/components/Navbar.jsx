import {
  Activity,
  DatabaseZap,
  Flame,
  CreditCard,
  RotateCcw,
  Radio,
  Wifi,
  WifiOff,
} from 'lucide-react'

const CHAOS_CONTROLS = [
  {
    id: 'db_pool_exhaustion',
    label: 'Inject DB Exhaustion',
    icon: DatabaseZap,
    activeClass: 'border-rose-500/80 bg-rose-500/20 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.25)]',
    idleClass: 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-rose-500/50 hover:text-rose-200',
  },
  {
    id: 'payment_gateway_timeout',
    label: 'Inject Payment Timeout',
    icon: CreditCard,
    activeClass: 'border-amber-500/80 bg-amber-500/20 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.25)]',
    idleClass: 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-amber-500/50 hover:text-amber-200',
  },
  {
    id: 'traffic_burst_5k',
    label: 'Burst 5K EPS',
    icon: Flame,
    activeClass: 'border-orange-500/80 bg-orange-500/20 text-orange-200 shadow-[0_0_16px_rgba(249,115,22,0.25)]',
    idleClass: 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-orange-500/50 hover:text-orange-200',
  },
  {
    id: 'recover_all',
    label: 'Reset Healthy',
    icon: RotateCcw,
    activeClass: 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200',
    idleClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/70 hover:bg-emerald-500/20',
  },
]

export default function Navbar({
  connected,
  streamMode,
  scenario,
  chaosLoading,
  onTriggerChaos,
}) {
  const isKafka = streamMode === 'kafka'

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#090D16]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.18)]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-slate-100 sm:text-lg">
                PulseTrace AI — Distributed Log Analyzer
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  connected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                }`}
              >
                {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {connected ? 'Live WS' : 'Reconnecting'}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                  isKafka
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                    : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300'
                }`}
              >
                <Radio className="h-3 w-3 animate-pulse" />
                {isKafka ? 'Kafka Stream' : 'In-Memory Stream Active'}
              </span>
              <span className="hidden text-slate-600 sm:inline">•</span>
              <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
                Scenario:{' '}
                <strong
                  className={
                    scenario === 'normal'
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }
                >
                  {scenario}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 hidden text-[11px] font-semibold uppercase tracking-wider text-slate-500 xl:inline">
            Chaos Engineering:
          </span>
          {CHAOS_CONTROLS.map((ctrl) => {
            const Icon = ctrl.icon
            const isActive =
              ctrl.id !== 'recover_all' && scenario === ctrl.id
            return (
              <button
                key={ctrl.id}
                type="button"
                disabled={chaosLoading}
                onClick={() => onTriggerChaos(ctrl.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer disabled:opacity-50 ${
                  isActive ? ctrl.activeClass : ctrl.idleClass
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{ctrl.label}</span>
              </button>
            )
          })}
        </div>
      </div>
    </header>
  )
}
