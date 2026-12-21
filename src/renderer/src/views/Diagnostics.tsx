import { useEffect, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  RiBrainLine,
  RiCpuLine,
  RiEyeLine,
  RiRobot2Line,
  RiTerminalWindowLine,
  RiTimeLine,
  RiRefreshLine,
  RiPulseLine,
  RiDatabase2Line,
  RiFlowChart
} from 'react-icons/ri'

/* ═══════════════════════════════════════════════════════════════
   KREO DIAGNOSTICS DASHBOARD
   Live telemetry for Memory, Context, Agents, and Execution.
   ═══════════════════════════════════════════════════════════════ */

interface AgentInfo {
  id: string
  name: string
  status: string
  capabilities: string[]
  description: string
}

interface AgentTelemetry {
  totalAgents: number
  idleAgents: number
  busyAgents: number
  totalTasksProcessed: number
  averageTaskDuration: number
  activeTaskQueue: any[]
  recentResults: any[]
}

interface ActiveWindowInfo {
  processName: string
  title: string
  path: string
  timestamp: number
}

interface TaskRecord {
  id: string
  description: string
  status: string
  priority: string
  createdAt: number
  updatedAt: number
}

type SubTab = 'agents' | 'memory' | 'context' | 'execution'

const cardClass =
  'bg-[#0a0a0f] border border-white/5 rounded-2xl p-5 flex flex-col gap-4 hover:border-white/10 transition-all shadow-lg'
const metricBox =
  'bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1'
const labelClass = 'text-[9px] text-zinc-500 font-mono uppercase tracking-widest'
const valueClass = 'text-sm text-white font-mono'

const DiagnosticsView = () => {
  const [subTab, setSubTab] = useState<SubTab>('agents')
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [telemetry, setTelemetry] = useState<AgentTelemetry | null>(null)
  const [activeWindow, setActiveWindow] = useState<ActiveWindowInfo | null>(null)
  const [contextSummary, setContextSummary] = useState<string>('')
  const [activeTasks, setActiveTasks] = useState<TaskRecord[]>([])
  const [messageHistory, setMessageHistory] = useState<any[]>([])
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Live telemetry states from the 4 new cognitive runtime engines
  const [schedulerTelemetry, setSchedulerTelemetry] = useState<{
    queueLength: number
    activeTask: string | null
    completedCount: number
    failedCount: number
  } | null>(null)

  const [goalTelemetry, setGoalTelemetry] = useState<{
    activeGoal: string | null
    status: string
    stepIndex: number
    totalSteps: number
    rollbackCount: number
  } | null>(null)

  const [confidenceTelemetry, setConfidenceTelemetry] = useState<{
    lastAction: string | null
    confidenceScore: number
    recommendation: string
    retryCount: number
  } | null>(null)

  const [txLogTelemetry, setTxLogTelemetry] = useState<{
    totalLogged: number
    lastEntry: {
      action: string
      status: string
      duration: number
      timestamp: number
    } | null
  } | null>(null)

  const refresh = useCallback(async () => {
    setIsRefreshing(true)
    try {
      if (window.electron?.ipcRenderer) {
        const [
          agentList,
          telem,
          win,
          ctx,
          tasks,
          msgs,
          schedQueue,
          schedRunning,
          schedCurrent,
          activeGoal,
          recentConfidence,
          txLogs
        ] = await Promise.all([
          window.electron.ipcRenderer.invoke('agents-get-all').catch(() => []),
          window.electron.ipcRenderer.invoke('agents-get-telemetry').catch(() => null),
          window.electron.ipcRenderer.invoke('context-get-active-window').catch(() => null),
          window.electron.ipcRenderer.invoke('context-get-graph-summary').catch(() => ''),
          window.electron.ipcRenderer.invoke('memory-get-active-tasks').catch(() => []),
          window.electron.ipcRenderer.invoke('agents-get-message-history').catch(() => []),
          window.electron.ipcRenderer.invoke('scheduler-queue').catch(() => []),
          window.electron.ipcRenderer.invoke('scheduler-is-running').catch(() => false),
          window.electron.ipcRenderer.invoke('scheduler-current-task').catch(() => null),
          window.electron.ipcRenderer.invoke('goal-get-active').catch(() => null),
          window.electron.ipcRenderer.invoke('confidence-get-recent').catch(() => []),
          window.electron.ipcRenderer.invoke('txlog-get').catch(() => [])
        ])

        setAgents(Array.isArray(agentList) ? agentList : (agentList?.agents || []))
        setTelemetry(telem?.success !== false ? telem : null)
        setActiveWindow(win)
        setContextSummary(ctx || '')
        setActiveTasks(Array.isArray(tasks) ? tasks : (tasks?.tasks || []))
        setMessageHistory(Array.isArray(msgs) ? msgs : (msgs?.messages || []))

        // Set initial/fallback telemetry values from IPC queries
        setSchedulerTelemetry(prev => prev || {
          queueLength: Array.isArray(schedQueue) ? schedQueue.length : 0,
          activeTask: schedCurrent,
          completedCount: 0,
          failedCount: 0
        })

        setGoalTelemetry(prev => prev || {
          activeGoal: activeGoal?.description ?? null,
          status: activeGoal?.status ?? 'idle',
          stepIndex: activeGoal?.currentStepIndex ?? 0,
          totalSteps: activeGoal?.plan?.length ?? 0,
          rollbackCount: 0
        })

        const lastConf = Array.isArray(recentConfidence) ? recentConfidence[recentConfidence.length - 1] : null
        setConfidenceTelemetry(prev => prev || {
          lastAction: lastConf?.action ?? null,
          confidenceScore: lastConf?.score ?? 0,
          recommendation: lastConf?.recommendedAction ?? 'execute',
          retryCount: 0
        })

        setTxLogTelemetry(prev => prev || {
          totalLogged: Array.isArray(txLogs) ? txLogs.length : 0,
          lastEntry: (Array.isArray(txLogs) && txLogs.length > 0) ? {
            action: `${txLogs[txLogs.length - 1].actionType}:${txLogs[txLogs.length - 1].actionTarget}`,
            status: txLogs[txLogs.length - 1].result?.success ? 'success' : 'failed',
            duration: txLogs[txLogs.length - 1].result?.durationMs ?? 0,
            timestamp: txLogs[txLogs.length - 1].timestamp
          } : null
        })
      }
    } catch (e) {}
    setIsRefreshing(false)
  }, [])

  // Listen to active telemetry streams from main process engines via preload bridge
  useEffect(() => {
    if (window.diagnostics) {
      window.diagnostics.onAutomationScheduler((data) => {
        setSchedulerTelemetry(data)
      })
      window.diagnostics.onGoalRuntime((data) => {
        setGoalTelemetry(data)
      })
      window.diagnostics.onConfidenceEngine((data) => {
        setConfidenceTelemetry(data)
      })
      window.diagnostics.onTransactionLog((data) => {
        setTxLogTelemetry(data)
      })

      return () => {
        window.diagnostics.removeAllListeners()
      }
    }
    return undefined
  }, [])

  useEffect(() => {
    refresh()
    const interval = setInterval(refresh, 3000)
    return () => clearInterval(interval)
  }, [refresh])

  const statusColor = (s: string) => {
    if (s === 'idle') return 'text-emerald-400'
    if (s === 'busy') return 'text-cyan-400 animate-pulse'
    if (s === 'error') return 'text-red-400'
    return 'text-zinc-600'
  }

  const statusDot = (s: string) => {
    if (s === 'idle') return 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
    if (s === 'busy') return 'bg-cyan-400 shadow-[0_0_8px_#06b6d4] animate-pulse'
    if (s === 'error') return 'bg-red-400 shadow-[0_0_8px_#f87171]'
    return 'bg-zinc-600'
  }

  const priorityColor = (p: string) => {
    if (p === 'critical') return 'text-red-400 bg-red-500/10 border-red-500/20'
    if (p === 'high') return 'text-orange-400 bg-orange-500/10 border-orange-500/20'
    if (p === 'medium') return 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20'
    return 'text-zinc-400 bg-zinc-500/10 border-zinc-500/20'
  }

  return (
    <div className="w-full h-full min-h-0 p-6 md:p-10 lg:p-12 flex flex-col items-center bg-black text-zinc-100 overflow-y-auto scrollbar-small">
      <motion.div
        className="w-full max-w-6xl flex flex-col gap-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-[#111] rounded-2xl border border-emerald-500/20 flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.1)]">
              <RiPulseLine size={28} className="text-emerald-400" />
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Neural Diagnostics</h2>
              <p className="text-[10px] text-zinc-500 font-mono tracking-widest uppercase mt-0.5">
                LIVE TELEMETRY • AGENT MONITORING • COGNITIVE STATE
              </p>
            </div>
          </div>
          <button
            onClick={refresh}
            disabled={isRefreshing}
            className="cursor-pointer flex items-center gap-2 px-5 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs font-bold tracking-widest text-zinc-300 transition-all"
          >
            <RiRefreshLine size={16} className={isRefreshing ? 'animate-spin' : ''} />
            {isRefreshing ? 'SCANNING...' : 'REFRESH'}
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex bg-[#0a0a0c] p-1 rounded-xl border border-white/10 w-full md:w-fit shadow-lg">
          {([
            { id: 'agents' as SubTab, icon: <RiRobot2Line size={14} />, label: 'AGENTS' },
            { id: 'memory' as SubTab, icon: <RiBrainLine size={14} />, label: 'MEMORY' },
            { id: 'context' as SubTab, icon: <RiEyeLine size={14} />, label: 'CONTEXT' },
            { id: 'execution' as SubTab, icon: <RiTerminalWindowLine size={14} />, label: 'EXECUTION' }
          ]).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-2.5 text-[10px] font-bold tracking-widest rounded-lg transition-all duration-300 cursor-pointer ${
                subTab === tab.id
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]'
                  : 'text-zinc-500 hover:text-white hover:bg-white/5'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          {/* ═══════ AGENTS TAB ═══════ */}
          {subTab === 'agents' && (
            <motion.div
              key="agents"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex flex-col gap-6"
            >
              {/* Telemetry Overview */}
              {telemetry && (
                <div className={cardClass}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                    <RiFlowChart className="text-cyan-400" size={18} /> System-Wide Agent Telemetry
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className={metricBox}>
                      <span className={labelClass}>Total Agents</span>
                      <span className={`${valueClass} text-emerald-400`}>{telemetry.totalAgents}</span>
                    </div>
                    <div className={metricBox}>
                      <span className={labelClass}>Idle</span>
                      <span className={`${valueClass} text-emerald-400`}>{telemetry.idleAgents}</span>
                    </div>
                    <div className={metricBox}>
                      <span className={labelClass}>Busy</span>
                      <span className={`${valueClass} text-cyan-400`}>{telemetry.busyAgents}</span>
                    </div>
                    <div className={metricBox}>
                      <span className={labelClass}>Tasks Processed</span>
                      <span className={valueClass}>{telemetry.totalTasksProcessed}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Agent Registry */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiRobot2Line className="text-emerald-400" size={18} /> Agent Registry
                  <span className="ml-auto text-[10px] text-zinc-500 font-mono">{agents.length} REGISTERED</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {agents.map((agent) => (
                    <div
                      key={agent.id}
                      className="bg-[#050505] border border-white/5 rounded-xl p-4 flex flex-col gap-2 hover:border-white/15 transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full ${statusDot(agent.status)}`} />
                          <span className="text-xs font-bold text-white">{agent.name}</span>
                        </div>
                        <span className={`text-[9px] font-mono tracking-widest uppercase ${statusColor(agent.status)}`}>
                          {agent.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-500 font-mono leading-relaxed">{agent.description}</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {agent.capabilities.slice(0, 4).map((cap) => (
                          <span
                            key={cap}
                            className="text-[8px] font-mono bg-white/5 text-zinc-400 px-2 py-0.5 rounded border border-white/5"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                  {agents.length === 0 && (
                    <div className="col-span-2 text-center py-8">
                      <RiRobot2Line size={36} className="text-zinc-800 mx-auto mb-2" />
                      <p className="text-[10px] text-zinc-600 font-mono">NO AGENTS REGISTERED</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Message Bus */}
              {messageHistory.length > 0 && (
                <div className={cardClass}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                    <RiPulseLine className="text-purple-400" size={18} /> Communication Bus
                    <span className="ml-auto text-[10px] text-zinc-500 font-mono">{messageHistory.length} MESSAGES</span>
                  </div>
                  <div className="max-h-48 overflow-y-auto scrollbar-small flex flex-col gap-1">
                    {messageHistory.slice(-10).reverse().map((msg: any, i: number) => (
                      <div key={i} className="bg-[#050505] border border-white/5 rounded-lg px-3 py-2 flex items-center gap-3">
                        <span className="text-[9px] text-cyan-400/60 font-mono w-24 shrink-0">{msg.fromAgent}</span>
                        <span className="text-[9px] text-zinc-600 font-mono">→</span>
                        <span className="text-[9px] text-zinc-400 font-mono truncate">{msg.topic}: {msg.type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* ═══════ MEMORY TAB ═══════ */}
          {subTab === 'memory' && (
            <motion.div
              key="memory"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex flex-col gap-6"
            >
              {/* Active Tasks */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiDatabase2Line className="text-orange-400" size={18} /> Active Task Memory
                  <span className="ml-auto text-[10px] text-zinc-500 font-mono">{activeTasks.length} TASKS</span>
                </div>
                {activeTasks.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {activeTasks.map((task) => (
                      <div key={task.id} className="bg-[#050505] border border-white/5 rounded-lg p-3 flex items-center gap-3">
                        <span className={`text-[9px] font-mono tracking-widest uppercase px-2 py-0.5 rounded border ${priorityColor(task.priority)}`}>
                          {task.priority}
                        </span>
                        <span className="text-[10px] text-zinc-300 font-mono truncate flex-1">{task.description}</span>
                        <span className="text-[9px] text-zinc-600 font-mono">{task.status}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6">
                    <RiBrainLine size={32} className="text-zinc-800 mx-auto mb-2" />
                    <p className="text-[10px] text-zinc-600 font-mono">NO ACTIVE TASKS IN MEMORY</p>
                  </div>
                )}
              </div>

              {/* Memory System Info */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiBrainLine className="text-emerald-400" size={18} /> Cognitive Memory Layers
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: 'Conversation Memory', icon: '💬', desc: 'Dialogue turns + auto-summarization' },
                    { label: 'Episodic Memory', icon: '📅', desc: 'OS event timeline' },
                    { label: 'Semantic Memory', icon: '🧠', desc: 'Facts, concepts, user profile' },
                    { label: 'Task Memory', icon: '📋', desc: 'Active/interrupted workflows' }
                  ].map((layer) => (
                    <div key={layer.label} className={metricBox}>
                      <span className="text-lg">{layer.icon}</span>
                      <span className="text-[10px] text-white font-bold">{layer.label}</span>
                      <span className="text-[9px] text-zinc-600 font-mono">{layer.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* ═══════ CONTEXT TAB ═══════ */}
          {subTab === 'context' && (
            <motion.div
              key="context"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex flex-col gap-6"
            >
              {/* Active Window */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiEyeLine className="text-cyan-400" size={18} /> Active Window Tracking
                </div>
                {activeWindow ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className={metricBox}>
                      <span className={labelClass}>Process</span>
                      <span className={`${valueClass} text-emerald-400`}>{activeWindow.processName || 'Unknown'}</span>
                    </div>
                    <div className={`${metricBox} md:col-span-2`}>
                      <span className={labelClass}>Window Title</span>
                      <span className={`${valueClass} text-zinc-300 truncate`}>{activeWindow.title || 'N/A'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <p className="text-[10px] text-zinc-600 font-mono">WINDOW TRACKER INITIALIZING...</p>
                  </div>
                )}
              </div>

              {/* Context Graph */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiFlowChart className="text-purple-400" size={18} /> Realtime Context Graph
                </div>
                <div className="bg-[#050505] border border-white/5 rounded-xl p-4 max-h-60 overflow-y-auto scrollbar-small">
                  <pre className="text-[10px] font-mono text-zinc-400 whitespace-pre-wrap leading-relaxed">
                    {contextSummary || 'Context graph is building...'}
                  </pre>
                </div>
              </div>

              {/* Context Sources */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiCpuLine className="text-zinc-400" size={18} /> Context Sources
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: 'Window Tracker', status: 'ACTIVE', color: 'text-emerald-400' },
                    { label: 'File Indexer', status: 'ACTIVE', color: 'text-emerald-400' },
                    { label: 'Browser Tracker', status: 'ACTIVE', color: 'text-emerald-400' },
                    { label: 'Context Graph', status: 'ACTIVE', color: 'text-emerald-400' }
                  ].map((src) => (
                    <div key={src.label} className={metricBox}>
                      <span className={labelClass}>{src.label}</span>
                      <span className={`text-[10px] font-mono font-bold ${src.color}`}>{src.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* ═══════ EXECUTION TAB ═══════ */}
          {subTab === 'execution' && (
            <motion.div
              key="execution"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex flex-col gap-6"
            >
              {/* Cognitive Orchestration: Goal Execution Runtime & Scheduler */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Goal Execution Runtime */}
                <div className={cardClass}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                    <RiFlowChart className="text-emerald-400" size={18} /> Goal Runtime Engine
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <span className={labelClass}>Active Goal Intent</span>
                      <span className="text-xs text-white font-semibold truncate bg-zinc-950 p-2.5 rounded border border-white/5 font-mono">
                        {goalTelemetry?.activeGoal || 'NO ACTIVE GOAL'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className={metricBox}>
                        <span className={labelClass}>Runtime Status</span>
                        <span className={`text-xs font-bold font-mono tracking-wider ${
                          goalTelemetry?.status === 'executing' ? 'text-cyan-400 animate-pulse' :
                          goalTelemetry?.status === 'completed' ? 'text-emerald-400' :
                          goalTelemetry?.status === 'failed' ? 'text-red-400' : 'text-zinc-500'
                        }`}>
                          {(goalTelemetry?.status || 'IDLE').toUpperCase()}
                        </span>
                      </div>
                      <div className={metricBox}>
                        <span className={labelClass}>Safety Rollbacks</span>
                        <span className={`text-sm font-mono font-bold ${
                          (goalTelemetry?.rollbackCount || 0) > 0 ? 'text-orange-400' : 'text-zinc-400'
                        }`}>
                          {goalTelemetry?.rollbackCount ?? 0}
                        </span>
                      </div>
                    </div>

                    {goalTelemetry && goalTelemetry.totalSteps > 0 && (
                      <div className="flex flex-col gap-1.5 mt-1">
                        <div className="flex justify-between items-center text-[9px] font-mono uppercase tracking-widest text-zinc-500">
                          <span>Progress</span>
                          <span className="text-cyan-400">Step {goalTelemetry.stepIndex} of {goalTelemetry.totalSteps}</span>
                        </div>
                        <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden border border-white/5">
                          <div
                            className="bg-gradient-to-r from-emerald-500 to-cyan-400 h-full rounded-full transition-all duration-500"
                            style={{ width: `${(goalTelemetry.stepIndex / goalTelemetry.totalSteps) * 100}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Automation Scheduler */}
                <div className={cardClass}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                    <RiTerminalWindowLine className="text-cyan-400" size={18} /> Automation Scheduler
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <span className={labelClass}>Currently Executing Task</span>
                      <span className="text-xs text-white font-semibold truncate bg-zinc-950 p-2.5 rounded border border-white/5 font-mono">
                        {schedulerTelemetry?.activeTask || 'QUEUE IS EMPTY'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className={metricBox}>
                        <span className={labelClass}>In Queue</span>
                        <span className="text-xs text-zinc-300 font-mono font-bold">
                          {schedulerTelemetry?.queueLength ?? 0} TASKS
                        </span>
                      </div>
                      <div className={metricBox}>
                        <span className={labelClass}>Completed</span>
                        <span className="text-xs text-emerald-400 font-mono font-bold">
                          {schedulerTelemetry?.completedCount ?? 0}
                        </span>
                      </div>
                      <div className={metricBox}>
                        <span className={labelClass}>Failed</span>
                        <span className="text-xs text-red-400 font-mono font-bold">
                          {schedulerTelemetry?.failedCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Confidence Engine & Transaction Log */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Confidence Engine */}
                <div className={cardClass}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                    <RiCpuLine className="text-purple-400" size={18} /> Action Confidence Engine
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <span className={labelClass}>Last Evaluated Action</span>
                        <span className="text-[11px] text-zinc-300 font-mono bg-zinc-950 px-2.5 py-1.5 rounded border border-white/5 truncate">
                          {confidenceTelemetry?.lastAction || 'N/A'}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className={labelClass}>Decision Strategy</span>
                        <span className={`text-[11px] font-mono px-2.5 py-1.5 rounded border ${
                          confidenceTelemetry?.recommendation === 'abort' ? 'text-red-400 bg-red-500/10 border-red-500/20' :
                          confidenceTelemetry?.recommendation === 'confirm' ? 'text-orange-400 bg-orange-500/10 border-orange-500/20' :
                          confidenceTelemetry?.recommendation === 'retry' ? 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' :
                          'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                        } uppercase tracking-wider text-center`}>
                          {confidenceTelemetry?.recommendation || 'execute'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 mt-1">
                      <div className="flex justify-between items-center text-[9px] font-mono uppercase tracking-widest text-zinc-500">
                        <span>Confidence Score</span>
                        <span className={
                          (confidenceTelemetry?.confidenceScore ?? 0) >= 0.85 ? 'text-emerald-400' :
                          (confidenceTelemetry?.confidenceScore ?? 0) >= 0.65 ? 'text-orange-400' : 'text-red-400'
                        }>
                          {((confidenceTelemetry?.confidenceScore ?? 0) * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden border border-white/5">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            (confidenceTelemetry?.confidenceScore ?? 0) >= 0.85 ? 'bg-emerald-400' :
                            (confidenceTelemetry?.confidenceScore ?? 0) >= 0.65 ? 'bg-orange-400' : 'bg-red-400'
                          }`}
                          style={{ width: `${(confidenceTelemetry?.confidenceScore ?? 0) * 100}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/5 pt-2 mt-1">
                      <span className={labelClass}>Engine Retries</span>
                      <span className="text-xs text-zinc-300 font-mono font-semibold">
                        {confidenceTelemetry?.retryCount ?? 0}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Transaction Log */}
                <div className={cardClass}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                    <RiDatabase2Line className="text-orange-400" size={18} /> Transaction Log Stream
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className={metricBox}>
                        <span className={labelClass}>Total Logged Operations</span>
                        <span className="text-xs text-zinc-300 font-mono font-semibold">
                          {txLogTelemetry?.totalLogged ?? 0} ACTIONS
                        </span>
                      </div>
                      <div className={metricBox}>
                        <span className={labelClass}>Last Status</span>
                        <span className={`text-xs font-mono font-bold ${
                          txLogTelemetry?.lastEntry?.status === 'success' ? 'text-emerald-400' :
                          txLogTelemetry?.lastEntry?.status === 'failed' ? 'text-red-400' : 'text-zinc-500'
                        }`}>
                          {(txLogTelemetry?.lastEntry?.status || 'N/A').toUpperCase()}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 mt-1 bg-zinc-950 p-2 rounded border border-white/5 font-mono">
                      <span className={labelClass}>Last Recorded Target</span>
                      <span className="text-[10px] text-zinc-300 truncate mt-0.5">
                        {txLogTelemetry?.lastEntry?.action || 'NO ACTIONS RECORDED'}
                      </span>
                    </div>

                    {txLogTelemetry?.lastEntry && (
                      <div className="flex items-center justify-between border-t border-white/5 pt-2 mt-1">
                        <span className={labelClass}>Duration</span>
                        <span className="text-xs text-zinc-400 font-mono">
                          {txLogTelemetry.lastEntry.duration}ms
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Legacy / Static Engine Status Cards */}
              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiTerminalWindowLine className="text-zinc-400" size={18} /> Underlying OS Core Status
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {[
                    { label: 'Shell Engine', desc: 'PowerShell subprocess manager', status: 'ONLINE' },
                    { label: 'Retry Engine', desc: 'Auto error recovery strategies', status: 'ONLINE' },
                    { label: 'Desktop Control', desc: 'Mouse/keyboard automation via nut.js', status: 'ONLINE' }
                  ].map((engine) => (
                    <div key={engine.label} className="bg-[#050505] border border-white/5 rounded-xl p-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{engine.label}</span>
                        <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                          {engine.status}
                        </span>
                      </div>
                      <p className="text-[9px] text-zinc-500 font-mono">{engine.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className={cardClass}>
                <div className="flex items-center gap-2 text-sm font-semibold text-white border-b border-white/5 pb-3">
                  <RiTimeLine className="text-cyan-400" size={18} /> Vision Pipeline
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: 'Screen Capture', desc: 'Electron desktopCapturer' },
                    { label: 'OCR Processor', desc: 'Tesseract.js local engine' },
                    { label: 'UI Detector', desc: 'Bounding box classifier' },
                    { label: 'Error Scanner', desc: 'Regex error detection' }
                  ].map((v) => (
                    <div key={v.label} className={metricBox}>
                      <span className={labelClass}>{v.label}</span>
                      <span className="text-[10px] text-zinc-300 font-mono">{v.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}

export default DiagnosticsView
