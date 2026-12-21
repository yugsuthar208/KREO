import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  RiRobot2Line,
  RiBrainLine,
  RiCpuLine,
  RiFlashlightLine,
  RiCheckboxCircleLine,
  RiCloseCircleLine,
  RiLoader4Line,
  RiTimeLine,
  RiSignalWifi3Line,
  RiAlertLine,
  RiRefreshLine,
  RiShieldFlashLine,
  RiBarChartLine
} from 'react-icons/ri'

interface ModelStatus {
  id: string
  name: string
  provider: string
  isAvailable: boolean
  avgLatencyMs: number
  strengths: string[]
}

interface AgentState {
  taskId: string
  taskDescription: string
  model: string
  status: 'pending' | 'running' | 'done' | 'failed' | 'retrying'
  elapsedMs: number
  retries: number
}

const PROVIDER_COLORS: Record<string, string> = {
  gemini: 'text-blue-400 border-blue-500/30 bg-blue-500/10',
  groq: 'text-orange-400 border-orange-500/30 bg-orange-500/10',
  openrouter: 'text-purple-400 border-purple-500/30 bg-purple-500/10',
  nvidia: 'text-green-400 border-green-500/30 bg-green-500/10'
}

const STATUS_CONFIG = {
  pending: {
    label: 'QUEUED',
    color: 'text-zinc-400',
    icon: <RiTimeLine />,
    bg: 'bg-zinc-800/50 border-zinc-700/50'
  },
  running: {
    label: 'EXECUTING',
    color: 'text-emerald-400',
    icon: <RiLoader4Line className="animate-spin" />,
    bg: 'bg-emerald-900/20 border-emerald-500/30'
  },
  done: {
    label: 'COMPLETE',
    color: 'text-cyan-400',
    icon: <RiCheckboxCircleLine />,
    bg: 'bg-cyan-900/10 border-cyan-500/20'
  },
  failed: {
    label: 'FAILED',
    color: 'text-red-400',
    icon: <RiCloseCircleLine />,
    bg: 'bg-red-900/20 border-red-500/30'
  },
  retrying: {
    label: 'RETRYING',
    color: 'text-yellow-400',
    icon: <RiRefreshLine className="animate-spin" />,
    bg: 'bg-yellow-900/10 border-yellow-500/20'
  }
}

export default function AgentsView() {
  const [models, setModels] = useState<ModelStatus[]>([])
  const [agentStates, setAgentStates] = useState<AgentState[]>([])
  const [routerStatus, setRouterStatus] = useState<{
    total: number
    available: number
    providers: string[]
  } | null>(null)
  const [taskCount, setTaskCount] = useState({ total: 0, success: 0, failed: 0 })
  const [uptime, setUptime] = useState(0)

  useEffect(() => {
    const startTime = Date.now()
    const uptimeInterval = setInterval(() => {
      setUptime(Math.floor((Date.now() - startTime) / 1000))
    }, 1000)

    const fetchStatus = async () => {
      try {
        if (window.electron?.ipcRenderer) {
          const [status, modelList] = await Promise.all([
            window.electron.ipcRenderer.invoke('kreo-model-status'),
            window.electron.ipcRenderer.invoke('kreo-model-list')
          ])
          if (status) setRouterStatus(status)
          if (modelList && Array.isArray(modelList)) setModels(modelList)
        }
      } catch (e) {}
    }

    fetchStatus()
    const statusInterval = setInterval(fetchStatus, 5000)

    // Simulate agent states for demo (replace with real IPC when manager brain is connected)
    const demoStates: AgentState[] = []
    setAgentStates(demoStates)

    return () => {
      clearInterval(uptimeInterval)
      clearInterval(statusInterval)
    }
  }, [])

  const formatUptime = (s: number) => {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = s % 60
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }

  const availableCount = models.filter((m) => m.isAvailable).length
  const totalModels = models.length

  return (
    <div className="w-full h-full min-h-0 p-6 bg-black text-zinc-100 overflow-y-auto scrollbar-small">
      <motion.div
        className="w-full max-w-6xl mx-auto flex flex-col gap-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-emerald-500/10 rounded-2xl border border-emerald-500/20">
              <RiRobot2Line size={32} className="text-emerald-400" />
            </div>
            <div>
              <h2 className="text-2xl font-black tracking-tight text-white">AGENT COMMAND CENTER</h2>
              <p className="text-xs text-zinc-500 font-mono mt-0.5 tracking-widest">
                MULTI-MODEL ORCHESTRATION ENGINE v2.0
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg">
              <RiShieldFlashLine className="text-emerald-400" size={14} />
              <span className="text-[10px] font-mono font-bold text-emerald-400 tracking-widest">
                UPTIME {formatUptime(uptime)}
              </span>
            </div>
            <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3 py-1.5 rounded-lg">
              <RiSignalWifi3Line className="text-cyan-400" size={14} />
              <span className="text-[10px] font-mono font-bold text-cyan-400 tracking-widest">
                {availableCount}/{totalModels} MODELS ONLINE
              </span>
            </div>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            {
              label: 'AVAILABLE MODELS',
              value: String(availableCount),
              icon: <RiCpuLine />,
              color: 'text-emerald-400',
              glow: 'shadow-[0_0_20px_rgba(16,185,129,0.15)]'
            },
            {
              label: 'PROVIDERS ONLINE',
              value: String(routerStatus?.providers?.length || 0),
              icon: <RiSignalWifi3Line />,
              color: 'text-cyan-400',
              glow: 'shadow-[0_0_20px_rgba(6,182,212,0.15)]'
            },
            {
              label: 'TASKS COMPLETED',
              value: String(taskCount.success),
              icon: <RiCheckboxCircleLine />,
              color: 'text-purple-400',
              glow: ''
            },
            {
              label: 'TASKS FAILED',
              value: String(taskCount.failed),
              icon: <RiAlertLine />,
              color: taskCount.failed > 0 ? 'text-red-400' : 'text-zinc-600',
              glow: ''
            }
          ].map((stat, i) => (
            <motion.div
              key={i}
              className={`bg-black/40 backdrop-blur-xl border border-white/5 rounded-2xl p-4 flex flex-col gap-2 ${stat.glow}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <div className={`${stat.color} text-lg`}>{stat.icon}</div>
              <div className="text-2xl font-black font-mono text-white">{stat.value}</div>
              <div className="text-[9px] font-mono tracking-widest text-zinc-500 uppercase">
                {stat.label}
              </div>
            </motion.div>
          ))}
        </div>

        {/* Active Agents */}
        <div className="bg-black/40 backdrop-blur-xl border border-white/5 rounded-2xl p-5">
          <div className="flex items-center justify-between border-b border-white/5 pb-4 mb-4">
            <span className="text-[10px] font-bold tracking-widest text-zinc-400 flex items-center gap-2">
              <RiFlashlightLine className="text-emerald-400" />
              ACTIVE AGENT THREADS
            </span>
            <span className="text-[8px] font-mono text-emerald-500/50 tracking-widest">
              REAL-TIME
            </span>
          </div>

          <AnimatePresence>
            {agentStates.length === 0 ? (
              <motion.div
                className="flex flex-col items-center justify-center py-12 text-zinc-700 gap-3"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <RiRobot2Line size={40} />
                <span className="text-[10px] tracking-widest font-mono uppercase">
                  STANDBY — NO ACTIVE AGENTS
                </span>
                <span className="text-[9px] text-zinc-800 font-mono">
                  Agents will appear here when KREO processes commands
                </span>
              </motion.div>
            ) : (
              agentStates.map((agent, i) => {
                const config = STATUS_CONFIG[agent.status]
                return (
                  <motion.div
                    key={agent.taskId}
                    className={`flex items-center gap-4 p-3 rounded-xl border mb-2 ${config.bg}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <div className={`text-xl ${config.color}`}>{config.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-mono text-zinc-200 truncate">
                        {agent.taskDescription}
                      </div>
                      <div className="text-[9px] text-zinc-500 font-mono mt-0.5">
                        MODEL: {agent.model} | RETRIES: {agent.retries}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`text-[9px] font-bold font-mono tracking-widest ${config.color}`}>
                        {config.label}
                      </span>
                      <span className="text-[8px] text-zinc-600 font-mono">
                        {agent.elapsedMs}ms
                      </span>
                    </div>
                  </motion.div>
                )
              })
            )}
          </AnimatePresence>
        </div>

        {/* Model Grid */}
        <div className="bg-black/40 backdrop-blur-xl border border-white/5 rounded-2xl p-5">
          <div className="flex items-center justify-between border-b border-white/5 pb-4 mb-4">
            <span className="text-[10px] font-bold tracking-widest text-zinc-400 flex items-center gap-2">
              <RiBrainLine className="text-purple-400" />
              NEURAL MODEL REGISTRY
            </span>
            <span className="text-[8px] font-mono text-zinc-600">
              {availableCount} / {totalModels} ACTIVE
            </span>
          </div>

          {models.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-zinc-700 gap-2">
              <RiBarChartLine size={32} />
              <span className="text-[10px] tracking-widest font-mono uppercase">
                ADD API KEYS IN SETTINGS → API KEYS TO ACTIVATE MODELS
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {models.map((model, i) => {
                const providerColor =
                  PROVIDER_COLORS[model.provider] ||
                  'text-zinc-400 border-zinc-700/30 bg-zinc-800/20'
                return (
                  <motion.div
                    key={model.id}
                    className={`relative rounded-xl border p-4 flex flex-col gap-2 transition-all ${
                      model.isAvailable
                        ? 'bg-white/3 border-white/10 hover:border-white/20'
                        : 'bg-black/20 border-white/3 opacity-40'
                    }`}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.03 }}
                  >
                    {/* Status dot */}
                    <div
                      className={`absolute top-3 right-3 w-2 h-2 rounded-full ${
                        model.isAvailable
                          ? 'bg-emerald-400 shadow-[0_0_6px_#34d399] animate-pulse'
                          : 'bg-zinc-700'
                      }`}
                    />

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[8px] font-bold font-mono tracking-widest px-2 py-0.5 rounded border ${providerColor}`}
                      >
                        {model.provider.toUpperCase()}
                      </span>
                    </div>

                    <div className="text-xs font-bold text-zinc-200 leading-tight pr-4">
                      {model.name}
                    </div>

                    <div className="flex items-center gap-2 mt-1">
                      <RiTimeLine size={10} className="text-zinc-600" />
                      <span className="text-[9px] text-zinc-600 font-mono">
                        ~{model.avgLatencyMs}ms avg
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1 mt-1">
                      {model.strengths.slice(0, 3).map((s) => (
                        <span
                          key={s}
                          className="text-[8px] font-mono text-zinc-600 bg-white/3 border border-white/5 px-1.5 py-0.5 rounded"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          )}
        </div>

        {/* Routing Intelligence */}
        <div className="bg-black/40 backdrop-blur-xl border border-white/5 rounded-2xl p-5">
          <div className="flex items-center gap-2 border-b border-white/5 pb-4 mb-4">
            <RiBarChartLine className="text-cyan-400" />
            <span className="text-[10px] font-bold tracking-widest text-zinc-400">
              SMART ROUTING LOGIC
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { task: 'CODING', model: 'DeepSeek R1 (Groq) → DeepSeek V3 (OpenRouter)', color: 'text-orange-400' },
              { task: 'SPEED CRITICAL', model: 'Llama 3.3 70B (Groq) ~200ms', color: 'text-yellow-400' },
              { task: 'DEEP REASONING', model: 'Gemini 2.5 Flash → Nemotron-70B (NVIDIA)', color: 'text-blue-400' },
              { task: 'ANALYSIS / RESEARCH', model: 'Gemini 2.5 Flash → Llama 405B (OpenRouter)', color: 'text-purple-400' },
              { task: 'CREATIVE / GENERAL', model: 'Groq Llama → Gemini 2.0 Flash', color: 'text-emerald-400' },
              { task: 'FAILSAFE', model: 'Auto-retry → 3 fallback models → Error HUD', color: 'text-red-400' }
            ].map((rule, i) => (
              <div
                key={i}
                className="flex items-start gap-3 bg-white/2 border border-white/5 rounded-lg p-3"
              >
                <div className={`text-[8px] font-bold font-mono tracking-widest ${rule.color} mt-0.5 shrink-0 w-24`}>
                  {rule.task}
                </div>
                <div className="text-[9px] text-zinc-500 font-mono leading-relaxed">
                  → {rule.model}
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  )
}
