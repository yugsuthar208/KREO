/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AGENT ORCHESTRATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * The central nervous system of the KREO Multi-Agent Framework. Handles task
 * delegation, parallel decomposition, agent selection, telemetry, and all IPC
 * communication between the Electron renderer and the agent swarm.
 *
 * Architecture:
 *   - Facade pattern: single entry point for all agent operations
 *   - Capability-based routing: tasks are matched to agents by required skills
 *   - Parallel decomposition: complex tasks are split and executed concurrently
 *   - Full telemetry: real-time stats on agent utilization and task throughput
 *   - IPC bridge: 7 registered channels for renderer ↔ agent communication
 *
 * Tasks use the real harness or registered capabilities. Completion requires
 * verified execution evidence; unsupported tasks fail without simulation.
 *
 * @module AgentOrchestrator
 * @author KREO Neural OS
 */

import { ipcMain } from 'electron'
import crypto from 'crypto'

import { AgentCommunicationBus, agentBus } from './AgentCommunicationBus'
import type { AgentMessage } from './AgentCommunicationBus'
import { eventBus } from '../events/EventBus'
import { AgentRegistry, agentRegistry } from './AgentRegistry'
import type { AgentDefinition, AgentStatus } from './AgentRegistry'
import { universalAccessToolHarness } from '../harness/UniversalAccessToolHarness'
import { CapabilityExecutor } from '../capabilities/CapabilityExecutor'
import { intentReconciliationEngine } from '../system/IntentReconciliationEngine'

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

/** Priority levels for task scheduling */
export type TaskPriority = 'critical' | 'high' | 'medium' | 'low'

/** Terminal status of a completed task */
export type TaskResultStatus = 'completed' | 'failed' | 'timeout'

/**
 * A task to be delegated to a specialized agent.
 */
export interface AgentTask {
  /** Unique task identifier (UUID v4) */
  readonly id: string
  /** Human-readable description of what needs to be done */
  readonly description: string
  /** Required capability tags — used for agent matching */
  readonly requiredCapabilities: string[]
  /** Scheduling priority */
  readonly priority: TaskPriority
  /** Optional additional context to feed the agent */
  readonly context?: string
  /** Task timeout in milliseconds (default: 30000) */
  readonly timeout?: number
  readonly postcondition?: import('../system/IntentReconciliationEngine').FilePostcondition
}

/**
 * Result of a completed (or failed) agent task.
 */
export interface AgentTaskResult {
  /** ID of the originating task */
  readonly taskId: string
  /** ID of the agent that executed (or attempted) the task */
  readonly agentId: string
  /** Terminal status */
  readonly status: TaskResultStatus
  /** Result payload on success */
  readonly result?: unknown
  /** Error message on failure */
  readonly error?: string
  /** Execution duration in milliseconds */
  readonly duration: number
  /** Completion timestamp (Unix epoch ms) */
  readonly timestamp: number
}

/**
 * System-wide telemetry snapshot of the agent framework.
 */
export interface AgentTelemetry {
  /** Total number of registered agents */
  readonly totalAgents: number
  /** Number of agents currently idle */
  readonly idleAgents: number
  /** Number of agents currently processing tasks */
  readonly busyAgents: number
  /** Number of agents in error state */
  readonly errorAgents: number
  /** Number of agents offline */
  readonly offlineAgents: number
  /** Cumulative count of tasks processed since boot */
  readonly totalTasksProcessed: number
  /** Rolling average task duration in milliseconds */
  readonly averageTaskDuration: number
  /** Tasks currently in the active queue awaiting execution */
  readonly activeTaskQueue: AgentTask[]
  /** Most recent task results (last 50) */
  readonly recentResults: AgentTaskResult[]
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

/** Default task timeout: 30 seconds */
const DEFAULT_TIMEOUT_MS = 30_000

/** Maximum recent results retained for telemetry */
const MAX_RECENT_RESULTS = 50

/** Simulated execution latency range (ms) — Phase 1 only */

// ─────────────────────────────────────────────────────────────────────────────
// ORCHESTRATOR
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Central orchestrator that coordinates the entire KREO agent swarm.
 *
 * Responsibilities:
 * - Task intake and validation
 * - Capability-based agent selection
 * - Task decomposition for complex/multi-step objectives
 * - Parallel execution and result aggregation
 * - Real-time telemetry and IPC bridge
 *
 * @example
 * ```ts
 * const orchestrator = AgentOrchestrator.getInstance()
 * await orchestrator.initialize()
 * const result = await orchestrator.delegateTask({
 *   id: crypto.randomUUID(),
 *   description: 'Refactor the auth module',
 *   requiredCapabilities: ['refactoring', 'code_generation'],
 *   priority: 'high'
 * })
 * ```
 */
export class AgentOrchestrator {
  private static instance: AgentOrchestrator | null = null

  /** Reference to the agent registry */
  private readonly registry: AgentRegistry
  /** Reference to the communication bus */
  private readonly bus: AgentCommunicationBus

  /** Active task queue — tasks awaiting or currently in execution */
  private readonly taskQueue: AgentTask[] = []
  private readonly activeExecutions = new Map<string, Promise<Record<string, unknown>>>()
  /** Recent results for telemetry */
  private readonly recentResults: AgentTaskResult[] = []
  /** Cumulative task counter */
  private totalTasksProcessed: number = 0
  /** Running sum of task durations for average calculation */
  private totalDurationMs: number = 0
  /** Initialization flag */
  private initialized: boolean = false

  private constructor() {
    this.registry = agentRegistry
    this.bus = agentBus
  }

  /**
   * Returns the singleton orchestrator instance.
   */
  public static getInstance(): AgentOrchestrator {
    if (!AgentOrchestrator.instance) {
      AgentOrchestrator.instance = new AgentOrchestrator()
    }
    return AgentOrchestrator.instance
  }

  // ─── LIFECYCLE ─────────────────────────────────────────────────────────

  /**
   * Boot up the agent framework.
   * Initializes the registry, communication bus, and wires up internal listeners.
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  public async initialize(): Promise<void> {
    if (this.initialized) return

    try {
      // Subscribe the orchestrator to system-wide topics
      this.bus.subscribe('orchestrator', 'agent-status', (msg: AgentMessage) => {
        try {
          const { agentId, status } = msg.payload as { agentId: string; status: AgentStatus }
          if (agentId && status) {
            this.registry.updateAgentStatus(agentId, status)
          }
        } catch {
          // Malformed status update — silently ignore
        }
      })

      this.bus.subscribe('orchestrator', 'task-complete', (msg: AgentMessage) => {
        try {
          const result = msg.payload as AgentTaskResult
          if (result?.taskId) {
            this.recordResult(result)
          }
        } catch {
          // Malformed result — silently ignore
        }
      })

      this.initialized = true
      console.log('[ORCHESTRATOR] Agent framework initialized — 7 agents online')
      eventBus.emitEvent('system-log', { level: 'info', module: 'AgentOrchestrator', message: 'Agent framework initialized' });
    } catch (error) {
      console.error('[ORCHESTRATOR] Initialization failed:', error)
      throw error
    }
  }

  // ─── TASK DELEGATION ───────────────────────────────────────────────────

  /**
   * Delegate a task to the best available agent based on required capabilities.
   *
   * Flow:
   * 1. Validate task and find matching agent
   * 2. Set agent status to 'busy'
   * 3. Execute task through the harness or capability registry
   * 4. Record result and restore agent status
   * 5. Broadcast result on the communication bus
   *
   * @param task - The task to delegate
   * @returns The task result upon completion, failure, or timeout
   */
  public async delegateTask(task: AgentTask): Promise<AgentTaskResult> {
    const startTime = Date.now()

    try {
      // Validate task
      if (!task.id || !task.description || !task.requiredCapabilities?.length) {
        return this.buildFailureResult(task, 'orchestrator', 'INVALID_TASK: Missing required fields', startTime)
      }
      if (intentReconciliationEngine.isIntentInterrupted(task.description.trim())) {
        return this.buildFailureResult(task, 'orchestrator', 'OUTCOME_UNKNOWN: This interrupted intent requires independent reconciliation before another dispatch.', startTime)
      }

      // Find best agent
      const agent = this.selectAgent(task.requiredCapabilities)
      if (!agent) {
        return this.buildFailureResult(
          task,
          'orchestrator',
          `NO_CAPABLE_AGENT: No idle agent found with capabilities [${task.requiredCapabilities.join(', ')}]`,
          startTime
        )
      }

      // Enqueue and mark agent busy
      this.taskQueue.push(task)
      this.registry.updateAgentStatus(agent.id, 'busy')

      // Publish task assignment on the bus
      this.bus.publish('task-assigned', {
        fromAgent: 'orchestrator',
        type: 'task_request',
        payload: { taskId: task.id, agentId: agent.id, description: task.description }
      })

      try {
        // Execute task through the harness or capability registry
        const result = await this.executeTask(task, agent)

        // Record and broadcast
        this.recordResult(result)
        this.bus.publish('task-complete', {
          fromAgent: agent.id,
          type: 'task_result',
          payload: result
        })
        eventBus.emitEvent('telemetry-updated', { type: 'agent-task-completed', taskId: task.id, agentId: agent.id, status: result.status });

        return result
      } finally {
        const release = () => {
          this.registry.updateAgentStatus(agent.id, 'idle')
          this.dequeueTask(task.id)
        }
        const active = this.activeExecutions.get(agent.id)
        if (active) void active.then(release, release)
        else release()
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error)
      const failResult = this.buildFailureResult(task, 'orchestrator', `DELEGATION_ERROR: ${errMsg}`, startTime)
      this.recordResult(failResult)
      return failResult
    }
  }

  /**
   * Decompose a complex task description into sub-tasks and execute them in parallel.
   *
   * Heuristic decomposition strategy:
   * 1. Split by numbered steps (e.g., "1. ...", "2. ...")
   * 2. If no numbered steps, split by " and " conjunctions
   * 3. If still a single task, execute as-is
   *
   * Each sub-task is auto-assigned capabilities using keyword analysis.
   *
   * @param complexTask - Natural language description of the complex task
   * @returns Array of results from all sub-tasks
   */
  public async decomposeAndExecute(complexTask: string): Promise<AgentTaskResult[]> {
    try {
      if (!complexTask?.trim()) {
        return [
          this.buildFailureResult(
            { id: crypto.randomUUID(), description: complexTask, requiredCapabilities: [], priority: 'medium' } as AgentTask,
            'orchestrator',
            'EMPTY_TASK: No task description provided',
            Date.now()
          )
        ]
      }

      // Decompose into sub-task descriptions
      const subDescriptions = this.decomposeTask(complexTask)

      // Build AgentTask objects with auto-detected capabilities
      const subTasks: AgentTask[] = subDescriptions.map((desc, index) => ({
        id: crypto.randomUUID(),
        description: desc.trim(),
        requiredCapabilities: this.inferCapabilities(desc),
        priority: this.inferPriority(index, subDescriptions.length),
        context: `Sub-task ${index + 1}/${subDescriptions.length} of: "${complexTask.substring(0, 200)}"`,
        timeout: DEFAULT_TIMEOUT_MS
      }))

      // Broadcast decomposition plan
      this.bus.publish('task-decomposed', {
        fromAgent: 'orchestrator',
        type: 'status_update',
        payload: {
          originalTask: complexTask.substring(0, 500),
          subTaskCount: subTasks.length,
          subTaskIds: subTasks.map((t) => t.id)
        }
      })

      // Execute all sub-tasks in parallel
      const results = await Promise.all(subTasks.map((task) => this.delegateTask(task)))

      return results
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error)
      console.error('[ORCHESTRATOR] decomposeAndExecute failed:', errMsg)
      return [
        this.buildFailureResult(
          { id: crypto.randomUUID(), description: complexTask, requiredCapabilities: [], priority: 'medium' } as AgentTask,
          'orchestrator',
          `DECOMPOSITION_ERROR: ${errMsg}`,
          Date.now()
        )
      ]
    }
  }

  // ─── AGENT SELECTION ───────────────────────────────────────────────────

  /**
   * Select the best available agent for a set of required capabilities.
   *
   * Selection algorithm:
   * 1. Find all agents matching ANY of the required capabilities
   * 2. Filter to only idle agents
   * 3. Rank by number of matching capabilities (descending)
   * 4. On tie, prefer agents with higher maxConcurrentTasks (more capable hardware)
   *
   * @param capabilities - Required capability tags
   * @returns Best matching idle agent, or `null` if none available
   */
  public selectAgent(capabilities: string[]): AgentDefinition | null {
    try {
      if (!capabilities?.length) return null

      const candidates = this.registry.getAgentsByCapabilities(capabilities)

      // Filter to idle agents only
      const idle = candidates.filter((a) => a.status === 'idle')

      if (idle.length === 0) {
        // Fallback: if no idle agents, check for agents that can handle more concurrent tasks
        // For Phase 1, we simply return null
        return null
      }

      // Best match is first (already sorted by match count from registry)
      return idle[0]
    } catch (error) {
      console.error('[ORCHESTRATOR] Agent selection error:', error)
      return null
    }
  }

  // ─── TELEMETRY ─────────────────────────────────────────────────────────

  /**
   * Returns health metrics for observability.
   */
  public getHealth() {
    return {
      status: 'healthy',
      totalAgents: this.registry.count,
      totalTasksProcessed: this.totalTasksProcessed,
      activeTasks: this.taskQueue.length,
      averageTaskDuration: this.totalTasksProcessed > 0 ? Math.round(this.totalDurationMs / this.totalTasksProcessed) : 0,
      uptime: process.uptime()
    };
  }

  /**
   * Get a comprehensive telemetry snapshot of the entire agent framework.
   *
   * @returns Real-time telemetry data
   */
  public getAgentTelemetry(): AgentTelemetry {
    const statusSummary = this.registry.getStatusSummary()
    const avgDuration =
      this.totalTasksProcessed > 0
        ? Math.round(this.totalDurationMs / this.totalTasksProcessed)
        : 0

    return {
      totalAgents: this.registry.count,
      idleAgents: statusSummary.idle,
      busyAgents: statusSummary.busy,
      errorAgents: statusSummary.error,
      offlineAgents: statusSummary.offline,
      totalTasksProcessed: this.totalTasksProcessed,
      averageTaskDuration: avgDuration,
      activeTaskQueue: [...this.taskQueue],
      recentResults: [...this.recentResults]
    }
  }

  // ─── IPC BRIDGE ────────────────────────────────────────────────────────

  /**
   * Register all IPC handlers for renderer ↔ agent framework communication.
   *
   * Channels:
   * - `agents-delegate-task`    — Delegate a task to the best agent
   * - `agents-decompose-task`   — Decompose and execute a complex task
   * - `agents-get-all`          — List all registered agents
   * - `agents-get-status`       — Get status of a specific agent
   * - `agents-get-telemetry`    — Get system-wide telemetry
   * - `agents-get-message-history` — Get communication bus message history
   * - `agents-register-custom`  — Register a custom agent definition
   */
  public registerIPCHandlers(): void {
    // ── Delegate task ────────────────────────────────────────────────────
    ipcMain.handle('agents-delegate-task', async (_, taskInput: Partial<AgentTask>) => {
      try {
        const task: AgentTask = {
          id: taskInput.id || crypto.randomUUID(),
          description: taskInput.description || '',
          requiredCapabilities: taskInput.requiredCapabilities || [],
          priority: taskInput.priority || 'medium',
          context: taskInput.context,
          timeout: taskInput.timeout || DEFAULT_TIMEOUT_MS
        }

        const result = await this.delegateTask(task)
        return { success: true, result }
      } catch (error: unknown) {
        const errMsg = error instanceof Error ? error.message : String(error)
        return { success: false, error: errMsg }
      }
    })

    // ── Decompose and execute complex task ───────────────────────────────
    ipcMain.handle(
      'agents-decompose-task',
      async (_, { task }: { task: string }) => {
        try {
          const results = await this.decomposeAndExecute(task)
          return { success: true, results }
        } catch (error: unknown) {
          const errMsg = error instanceof Error ? error.message : String(error)
          return { success: false, error: errMsg }
        }
      }
    )

    // ── List all agents ─────────────────────────────────────────────────
    ipcMain.handle('agents-get-all', async () => {
      try {
        const agents = this.registry.getAllAgents()
        return { success: true, agents }
      } catch (error: unknown) {
        const errMsg = error instanceof Error ? error.message : String(error)
        return { success: false, error: errMsg }
      }
    })

    // ── Get agent status ────────────────────────────────────────────────
    ipcMain.handle('agents-get-status', async (_, { agentId }: { agentId: string }) => {
      try {
        const agent = this.registry.getAgent(agentId)
        if (!agent) {
          return { success: false, error: `Agent "${agentId}" not found` }
        }
        return {
          success: true,
          agentId: agent.id,
          name: agent.name,
          status: agent.status,
          capabilities: agent.capabilities,
          modelPreference: agent.modelPreference
        }
      } catch (error: unknown) {
        const errMsg = error instanceof Error ? error.message : String(error)
        return { success: false, error: errMsg }
      }
    })

    // ── Get system telemetry ────────────────────────────────────────────
    ipcMain.handle('agents-get-telemetry', async () => {
      try {
        const telemetry = this.getAgentTelemetry()
        return { success: true, telemetry }
      } catch (error: unknown) {
        const errMsg = error instanceof Error ? error.message : String(error)
        return { success: false, error: errMsg }
      }
    })

    // ── Get message history ─────────────────────────────────────────────
    ipcMain.handle(
      'agents-get-message-history',
      async (_, { topic, limit }: { topic?: string; limit?: number }) => {
        try {
          const history = this.bus.getMessageHistory(topic, limit)
          return { success: true, history }
        } catch (error: unknown) {
          const errMsg = error instanceof Error ? error.message : String(error)
          return { success: false, error: errMsg }
        }
      }
    )

    // ── Register custom agent ───────────────────────────────────────────
    ipcMain.handle(
      'agents-register-custom',
      async (
        _,
        definition: {
          id: string
          name: string
          description: string
          capabilities: string[]
          systemPrompt: string
          modelPreference?: string
          maxConcurrentTasks?: number
        }
      ) => {
        try {
          if (!definition.id || !definition.name || !definition.capabilities?.length) {
            return { success: false, error: 'Missing required fields: id, name, capabilities' }
          }

          this.registry.registerAgent({
            id: definition.id,
            name: definition.name,
            description: definition.description || '',
            capabilities: definition.capabilities,
            systemPrompt: definition.systemPrompt || '',
            modelPreference: definition.modelPreference || 'gemini-2.5-flash',
            maxConcurrentTasks: definition.maxConcurrentTasks || 3,
            status: 'idle'
          })

          // Broadcast new agent registration
          this.bus.publish('agent-registered', {
            fromAgent: 'orchestrator',
            type: 'status_update',
            payload: { agentId: definition.id, name: definition.name }
          })

          return { success: true, agentId: definition.id }
        } catch (error: unknown) {
          const errMsg = error instanceof Error ? error.message : String(error)
          return { success: false, error: errMsg }
        }
      }
    )

    console.log('[ORCHESTRATOR] IPC handlers registered — 7 channels active')
  }

  // ─── INTERNAL: TASK EXECUTION ──────────────────────────────────────────

  /**
   * Execute a task on a specific agent.
   *
   * Routes real execution and propagates the task deadline to cancellable providers.
   *
   * @param task - The task to execute
   * @param agent - The assigned agent
   * @returns Task result
   */
  private async executeTask(task: AgentTask, agent: AgentDefinition): Promise<AgentTaskResult> {
    const startTime = Date.now()
    const timeout = task.timeout || DEFAULT_TIMEOUT_MS
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()

    try {
      // Persist uncertainty before dispatch so an OS crash cannot erase in-flight effects.
      intentReconciliationEngine.registerInterruptedIntent(task.description.trim(), task.id, agent.id, task.postcondition)
      intentReconciliationEngine.markExecuting(task.description.trim(), task.id)
      const harnessPromise = this.attemptHarnessExecution(task, agent, controller.signal)
      this.activeExecutions.set(agent.id, harnessPromise)
      const settled = () => {
        intentReconciliationEngine.markSettled(task.description.trim(), task.id)
        if (this.activeExecutions.get(agent.id) === harnessPromise) this.activeExecutions.delete(agent.id)
      }
      void harnessPromise.then(settled, settled)

      const result = await Promise.race([
        harnessPromise,
        new Promise<string>((resolve) => {
          timeoutHandle = setTimeout(() => {
            controller.abort()
            resolve('__TIMEOUT__')
          }, timeout)
        })
      ])

      if (result === '__TIMEOUT__') {
        return {
          taskId: task.id,
          agentId: agent.id,
          status: 'timeout',
          error: `Task exceeded ${timeout}ms timeout; mutation outcome unknown until independently reconciled`,
          duration: Date.now() - startTime,
          timestamp: Date.now()
        }
      }

      if (typeof result !== 'object' || result.success !== true || result.verified !== true) {
        return {
          taskId: task.id, agentId: agent.id, status: 'failed', result,
          error: typeof result === 'object' && typeof result.error === 'string'
            ? result.error : 'OUTCOME_UNVERIFIED: Agent task completion could not be established.',
          duration: Date.now() - startTime, timestamp: Date.now()
        }
      }

      intentReconciliationEngine.confirmExecution(task.description.trim(), task.id, result)
      return {
        taskId: task.id,
        agentId: agent.id,
        status: 'completed',
        result,
        duration: Date.now() - startTime,
        timestamp: Date.now()
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error)
      return {
        taskId: task.id,
        agentId: agent.id,
        status: 'failed',
        error: errMsg,
        duration: Date.now() - startTime,
        timestamp: Date.now()
      }
    } finally {
      clearTimeout(timeoutHandle)
    }
  }

  /**
   * Attempts real execution through the AI Harness (Universal Access tools & capabilities).
   */
  private async attemptHarnessExecution(
    task: AgentTask,
    agent: AgentDefinition,
    signal: AbortSignal
  ): Promise<Record<string, unknown>> {
    const desc = task.description?.trim() || ''

    // 1. Direct CLI / command prefix
    if (
      desc.startsWith('npm ') ||
      desc.startsWith('git ') ||
      desc.startsWith('node ') ||
      desc.startsWith('powershell ') ||
      desc.startsWith('python ') ||
      desc.startsWith('dir ') ||
      desc.startsWith('ls ')
    ) {
      const cmdRes = await universalAccessToolHarness.executeCommand(desc, { timeout: task.timeout, signal,
        verify: task.postcondition ? async () => (await intentReconciliationEngine.verifyInFlight(desc, task.id)).verified : undefined })
      return {
        executedVia: 'AI_HARNESS_CLI',
        agentId: agent.id,
        agentName: agent.name,
        success: cmdRes.success,
        verified: cmdRes.verified,
        result: cmdRes.data,
        error: cmdRes.error,
        processedAt: new Date().toISOString()
      }
    }

    // 2. Try routing via CapabilityExecutor
    try {
      const capRes = await CapabilityExecutor.executeIntent(desc, {}, { signal })
      return {
          executedVia: 'AI_HARNESS_CAPABILITY',
          agentId: agent.id,
          agentName: agent.name,
          success: capRes.success,
          verified: capRes.verified,
          result: capRes.data || capRes.logs,
          error: capRes.error,
          status: capRes.status,
          processedAt: new Date().toISOString()
      }
    } catch (error) {
      return { success: false, verified: false, error: error instanceof Error ? error.message : String(error) }
    }
  }


  // ─── INTERNAL: TASK DECOMPOSITION ──────────────────────────────────────

  /**
   * Decompose a complex task description into individual sub-task strings.
   *
   * Strategy:
   * 1. Try numbered steps first (e.g., "1. ...\n2. ...")
   * 2. Fall back to splitting by " and " / " then " conjunctions
   * 3. If still singular, return as-is
   */
  private decomposeTask(description: string): string[] {
    // Strategy 1: Numbered steps
    const numberedPattern = /(?:^|\n)\s*\d+[\.\)]\s+/
    if (numberedPattern.test(description)) {
      const steps = description
        .split(/\n\s*\d+[\.\)]\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)

      if (steps.length > 1) return steps
    }

    // Strategy 2: Bullet points
    const bulletPattern = /(?:^|\n)\s*[-•*]\s+/
    if (bulletPattern.test(description)) {
      const steps = description
        .split(/\n\s*[-•*]\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)

      if (steps.length > 1) return steps
    }

    // Strategy 3: Conjunction splitting (" and then ", " and ", " then ")
    const conjunctionPattern = /\s+and then\s+|\s+and\s+|\s+then\s+/i
    const parts = description
      .split(conjunctionPattern)
      .map((s) => s.trim())
      .filter((s) => s.length > 10) // Ignore fragments shorter than 10 chars

    if (parts.length > 1) return parts

    // Fallback: return as a single task
    return [description]
  }

  /**
   * Infer required capabilities from a task description using keyword analysis.
   *
   * Maps common keywords to capability tags recognized by registered agents.
   */
  private inferCapabilities(description: string): string[] {
    const lower = description.toLowerCase()
    const capabilities: string[] = []

    /** Keyword → capability mapping */
    const capabilityKeywords: Record<string, string[]> = {
      code_generation: ['code', 'implement', 'create function', 'build', 'develop', 'program', 'script', 'write code'],
      debugging: ['debug', 'fix bug', 'error', 'troubleshoot', 'diagnose', 'stack trace', 'exception'],
      architecture: ['architect', 'design system', 'infrastructure', 'scalab', 'microservice'],
      refactoring: ['refactor', 'clean up', 'restructure', 'optimize code', 'improve code'],
      web_research: ['research', 'search', 'find information', 'look up', 'investigate', 'google'],
      summarization: ['summarize', 'summary', 'brief', 'tldr', 'digest', 'overview'],
      data_analysis: ['analyze data', 'statistics', 'metrics', 'chart', 'graph', 'dataset'],
      memory_retrieval: ['remember', 'recall', 'previous conversation', 'history', 'what did'],
      memory_storage: ['save this', 'store', 'memorize', 'keep note', 'remember this'],
      context_building: ['context', 'background', 'relevant info'],
      screenshot_analysis: ['screenshot', 'screen capture', 'what\'s on screen'],
      ocr: ['ocr', 'extract text', 'read text from image', 'read from screen'],
      ui_understanding: ['ui', 'interface', 'layout', 'component', 'button', 'form', 'widget'],
      error_detection: ['visual error', 'broken ui', 'layout issue', 'display bug'],
      adb_control: ['adb', 'android device', 'phone', 'tap', 'swipe', 'mobile'],
      app_automation: ['launch app', 'open app', 'automate app', 'mobile app'],
      device_management: ['device', 'bluetooth', 'wifi toggle', 'gps', 'battery'],
      workflow_execution: ['workflow', 'pipeline', 'automate', 'batch', 'process'],
      task_scheduling: ['schedule', 'cron', 'timer', 'recurring', 'interval'],
      file_management: ['file', 'folder', 'directory', 'rename', 'move', 'copy', 'organize'],
      task_decomposition: ['break down', 'decompose', 'split task', 'sub-task', 'plan steps'],
      planning: ['plan', 'strategy', 'roadmap', 'approach', 'how to'],
      prioritization: ['prioritize', 'priority', 'urgent', 'important', 'critical'],
      coordination: ['coordinate', 'orchestrate', 'sync', 'delegate', 'assign']
    }

    for (const [capability, keywords] of Object.entries(capabilityKeywords)) {
      for (const keyword of keywords) {
        if (lower.includes(keyword)) {
          capabilities.push(capability)
          break // One keyword match per capability is sufficient
        }
      }
    }

    // Default fallback: if no capabilities detected, assign to planner
    if (capabilities.length === 0) {
      capabilities.push('planning')
    }

    return capabilities
  }

  /**
   * Infer task priority based on position in the decomposition sequence.
   * Earlier tasks get higher priority (may unblock later tasks).
   */
  private inferPriority(index: number, total: number): TaskPriority {
    if (total <= 1) return 'medium'
    if (index === 0) return 'high'
    if (index === total - 1) return 'low'
    return 'medium'
  }

  // ─── INTERNAL: RESULT MANAGEMENT ───────────────────────────────────────

  /**
   * Record a task result in the telemetry store.
   */
  private recordResult(result: AgentTaskResult): void {
    this.recentResults.push(result)
    if (this.recentResults.length > MAX_RECENT_RESULTS) {
      this.recentResults.shift()
    }

    this.totalTasksProcessed++
    this.totalDurationMs += result.duration
  }

  /**
   * Remove a task from the active queue by ID.
   */
  private dequeueTask(taskId: string): void {
    const index = this.taskQueue.findIndex((t) => t.id === taskId)
    if (index !== -1) {
      this.taskQueue.splice(index, 1)
    }
  }

  /**
   * Build a standardized failure result.
   */
  private buildFailureResult(
    task: Pick<AgentTask, 'id'>,
    agentId: string,
    error: string,
    startTime: number
  ): AgentTaskResult {
    return {
      taskId: task.id,
      agentId,
      status: 'failed',
      error,
      duration: Date.now() - startTime,
      timestamp: Date.now()
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON & REGISTRATION
// ─────────────────────────────────────────────────────────────────────────────

/** Global singleton instance of the orchestrator */
export const agentOrchestrator = AgentOrchestrator.getInstance()

/**
 * Initialize and register the entire KREO Multi-Agent Framework.
 *
 * Call this once during app startup (in `index.ts`) to:
 * 1. Boot the agent registry with 7 built-in agents
 * 2. Initialize the communication bus
 * 3. Register all IPC handlers for renderer communication
 *
 * @example
 * ```ts
 * import { registerAgentFramework } from './core/agents/AgentOrchestrator'
 * // In app.whenReady():
 * registerAgentFramework()
 * ```
 */
export async function registerAgentFramework(): Promise<void> {
  try {
    await agentOrchestrator.initialize()
    agentOrchestrator.registerIPCHandlers()
    console.log('[KREO] Multi-Agent Framework online — all systems nominal')
  } catch (error) {
    console.error('[KREO] Failed to initialize agent framework:', error)
  }
}

export default AgentOrchestrator
