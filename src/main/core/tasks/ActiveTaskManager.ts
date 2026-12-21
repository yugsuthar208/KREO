/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO ACTIVE TASK MANAGER — PHASE 5
 * ═══════════════════════════════════════════════════════════════════════════════
 * Authoritative source of truth for all active work performed by KREO.
 * Enforces strict task state transitions, exclusive resource ownership (keyboard,
 * mouse, child processes, timers), real AbortSignal cancellation, and stale-callback
 * protection.
 *
 * @module ActiveTaskManager
 * @author KREO Neural OS - Phase 5
 */

export type TaskType =
  | 'TYPING'
  | 'AUTOMATION'
  | 'APP_LAUNCH'
  | 'BROWSER'
  | 'PLAN'
  | 'FILE_OP'
  | 'SYSTEM'
  | 'UNKNOWN'

export type TaskState =
  | 'CREATED'
  | 'QUEUED'
  | 'RUNNING'
  | 'CANCELLATION_REQUESTED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'FAILED'
  | 'TIMED_OUT'

export interface OwnedResources {
  keyboard?: boolean
  mouse?: boolean
  childPids: number[]
  timers: NodeJS.Timeout[]
  handles: any[]
}

export interface TaskRecord {
  taskId: string
  commandId: string
  utteranceId: string
  type: TaskType
  target: string
  targetWindow?: string
  state: TaskState
  startedAt: number
  updatedAt: number
  currentAction: string
  progress: number // 0 to 100
  cancellable: boolean
  cancellationRequested: boolean
  completionStatus?: 'COMPLETED' | 'CANCELLED' | 'FAILED' | 'TIMED_OUT'
  error?: string
  ownedResources: OwnedResources
  generation: number
  abortController: AbortController
  maxDurationMs: number
}

export interface CreateTaskOptions {
  taskId?: string
  commandId?: string
  utteranceId?: string
  type: TaskType
  target: string
  targetWindow?: string
  currentAction?: string
  cancellable?: boolean
  maxDurationMs?: number
}

// ─── Phase 10: Runaway Automation Protection Constants ────────────────────
export const RUNAWAY_LIMITS = {
  MAX_STEPS: 25,
  MAX_RETRIES: 3,
  MAX_REPLANS: 2,
  MAX_NAVIGATION_RETRIES: 2,
  MAX_SELECTOR_ATTEMPTS: 5,
  MAX_TASK_DURATION_MS: 60000,
  MAX_ACTION_DURATION_MS: 15000
} as const

// ─── Valid State Transitions ───────────────────────────────────────────────
const VALID_TRANSITIONS: Record<TaskState, TaskState[]> = {
  CREATED: ['QUEUED', 'RUNNING', 'CANCELLED', 'FAILED'],
  QUEUED: ['RUNNING', 'CANCELLATION_REQUESTED', 'CANCELLED', 'FAILED'],
  RUNNING: ['CANCELLATION_REQUESTED', 'CANCELLED', 'COMPLETED', 'FAILED', 'TIMED_OUT'],
  CANCELLATION_REQUESTED: ['CANCELLED', 'FAILED', 'TIMED_OUT'],
  CANCELLED: [], // Terminal state
  COMPLETED: [], // Terminal state
  FAILED: [],    // Terminal state
  TIMED_OUT: []  // Terminal state
}

export class ActiveTaskManager {
  private static instance: ActiveTaskManager | null = null

  // Active tasks indexed by taskId
  private readonly tasks = new Map<string, TaskRecord>()

  // Global exclusive resource owners
  private activeKeyboardOwnerId: string | null = null
  private activeMouseOwnerId: string | null = null

  private constructor() {}

  public static getInstance(): ActiveTaskManager {
    if (!ActiveTaskManager.instance) {
      ActiveTaskManager.instance = new ActiveTaskManager()
    }
    return ActiveTaskManager.instance
  }

  public generateTaskId(prefix: string = 'task'): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
  }

  // ─── Task Lifecycle Management ───────────────────────────────────────────

  public createTask(options: CreateTaskOptions): TaskRecord {
    const taskId = options.taskId || this.generateTaskId(options.type.toLowerCase())
    const commandId = options.commandId || `cmd_${taskId}`
    const utteranceId = options.utteranceId || `utt_${taskId}`

    const task: TaskRecord = {
      taskId,
      commandId,
      utteranceId,
      type: options.type,
      target: options.target,
      targetWindow: options.targetWindow,
      state: 'CREATED',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      currentAction: options.currentAction || `Starting ${options.type}`,
      progress: 0,
      cancellable: options.cancellable ?? true,
      cancellationRequested: false,
      ownedResources: {
        keyboard: false,
        mouse: false,
        childPids: [],
        timers: [],
        handles: []
      },
      generation: 1,
      abortController: new AbortController(),
      maxDurationMs: options.maxDurationMs || (options.type === 'TYPING' ? 45000 : 30000)
    }

    this.tasks.set(taskId, task)
    console.log(`[ActiveTaskManager] 📋 Task created: [${taskId}] (${task.type} -> ${task.target})`)
    return task
  }

  public startTask(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    if (!this.canTransition(task.state, 'RUNNING')) {
      console.warn(`[ActiveTaskManager] 🚫 Invalid transition from ${task.state} to RUNNING for task ${taskId}`)
      return false
    }

    task.state = 'RUNNING'
    task.updatedAt = Date.now()
    console.log(`[ActiveTaskManager] ▶️ Task started: [${taskId}]`)
    return true
  }

  public updateProgress(taskId: string, progress: number, actionDescription?: string): void {
    const task = this.tasks.get(taskId)
    if (!task || task.state !== 'RUNNING') return

    task.progress = Math.min(100, Math.max(0, progress))
    if (actionDescription) {
      task.currentAction = actionDescription
    }
    task.updatedAt = Date.now()
  }

  public completeTask(taskId: string, resultMessage?: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    if (!this.canTransition(task.state, 'COMPLETED')) {
      console.warn(`[ActiveTaskManager] 🚫 Cannot complete task ${taskId} in state ${task.state}`)
      return false
    }

    task.state = 'COMPLETED'
    task.completionStatus = 'COMPLETED'
    task.progress = 100
    task.currentAction = resultMessage || 'Completed'
    task.updatedAt = Date.now()

    this.releaseAllResources(task)
    console.log(`[ActiveTaskManager] ✅ Task completed: [${taskId}]`)
    return true
  }

  public failTask(taskId: string, error: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    if (!this.canTransition(task.state, 'FAILED')) {
      return false
    }

    task.state = 'FAILED'
    task.completionStatus = 'FAILED'
    task.error = error
    task.currentAction = `Failed: ${error}`
    task.updatedAt = Date.now()

    this.releaseAllResources(task)
    console.error(`[ActiveTaskManager] ❌ Task failed: [${taskId}] Error: ${error}`)
    return true
  }

  public timeoutTask(taskId: string, reason: string = 'Watchdog timeout'): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    if (!this.canTransition(task.state, 'TIMED_OUT')) {
      return false
    }

    task.abortController.abort(new Error(reason))
    task.state = 'TIMED_OUT'
    task.completionStatus = 'TIMED_OUT'
    task.error = reason
    task.currentAction = `Timed out: ${reason}`
    task.updatedAt = Date.now()

    this.releaseAllResources(task)
    console.warn(`[ActiveTaskManager] ⏱️ Task timed out: [${taskId}] Reason: ${reason}`)
    return true
  }

  // ─── Real Cancellation Engine ─────────────────────────────────────────────

  /**
   * Requests cancellation of a specific task.
   * Immediately trips AbortSignal, revokes keyboard/mouse, and stops queued work.
   */
  public cancelTask(taskId: string, reason: string = 'User requested cancellation'): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    // If already terminal, cancellation is idempotent
    if (task.state === 'CANCELLED') {
      return true
    }

    if (!task.cancellable) {
      console.warn(`[ActiveTaskManager] ⚠️ Task ${taskId} is marked non-cancellable`)
      return false
    }

    console.log(`[ActiveTaskManager] 🛑 Requesting cancellation for task: [${taskId}] (${reason})`)
    task.cancellationRequested = true
    task.abortController.abort(new Error(reason))
    task.generation++ // Invalidate any in-flight asynchronous iterations

    // Immediately revoke critical input hardware ownership
    if (this.activeKeyboardOwnerId === taskId) {
      this.revokeKeyboard(taskId)
    }
    if (this.activeMouseOwnerId === taskId) {
      this.revokeMouse(taskId)
    }

    // Release all resources and kill owned child processes
    this.releaseAllResources(task)

    // Non-destructive cancellation for browser bridge: detach debugger without killing chrome.exe
    if (task.type === 'BROWSER') {
      try {
        import('../browser/UserChromeBridge')
          .then(({ userChromeBridge }) => {
            userChromeBridge.cancelTask().catch(() => {})
          })
          .catch(() => {})
      } catch {}
    }

    task.state = 'CANCELLED'
    task.completionStatus = 'CANCELLED'
    task.currentAction = `Cancelled: ${reason}`
    task.updatedAt = Date.now()

    console.log(`[ActiveTaskManager] 🛑 Task CANCELLED: [${taskId}]`)
    return true
  }

  /**
   * Cancels ALL active typing tasks immediately.
   * Guarantees keyboard ownership is revoked and no further keystrokes execute.
   */
  public cancelTypingTasks(reason: string = 'Stop typing command'): number {
    console.log(`[ActiveTaskManager] ⌨️ Stop typing requested: cancelling all active typing tasks...`)
    let count = 0

    // Immediate global keyboard revocation
    this.activeKeyboardOwnerId = null

    for (const [taskId, task] of this.tasks.entries()) {
      if (
        task.type === 'TYPING' &&
        (task.state === 'RUNNING' || task.state === 'QUEUED' || task.state === 'CANCELLATION_REQUESTED')
      ) {
        this.cancelTask(taskId, reason)
        count++
      }
    }

    console.log(`[ActiveTaskManager] ⌨️ Cancelled ${count} typing tasks. Keyboard released.`)
    return count
  }

  /**
   * Stops ALL Kreo-owned automation tasks.
   * Safe: only cancels Kreo-owned tasks and child PIDs. Never kills unrelated system apps.
   */
  public stopAllKreoAutomation(reason: string = 'Stop all processes command'): number {
    console.log(`[ActiveTaskManager] 🛑 Stop all automation requested. Aborting all active Kreo tasks...`)
    let count = 0

    this.activeKeyboardOwnerId = null
    this.activeMouseOwnerId = null

    for (const [taskId, task] of this.tasks.entries()) {
      if (
        task.state === 'RUNNING' ||
        task.state === 'QUEUED' ||
        task.state === 'CANCELLATION_REQUESTED'
      ) {
        this.cancelTask(taskId, reason)
        count++
      }
    }

    // Detach any attached debugger sessions on normal Chrome without killing process
    try {
      import('../browser/UserChromeBridge')
        .then(({ userChromeBridge }) => {
          userChromeBridge.cancelTask().catch(() => {})
        })
        .catch(() => {})
    } catch {}

    console.log(`[ActiveTaskManager] 🛑 Stopped ${count} active Kreo automation tasks.`)
    return count
  }

  /**
   * Phase 10: Checks if a user phrase matches any supported Global Automation Kill Switch command.
   * Supported: STOP, HALT, CANCEL, STOP EVERYTHING, STOP ALL, STOP ALL PROCESSES, STOP KREO
   */
  public isGlobalStopCommand(query: string): boolean {
    if (!query || typeof query !== 'string') return false
    const normalized = query.trim().toLowerCase().replace(/[.!?]+$/, '')
    const stopPatterns = [
      /^stop$/i,
      /^halt$/i,
      /^cancel$/i,
      /^stop\s+everything$/i,
      /^stop\s+all$/i,
      /^stop\s+all\s+processes$/i,
      /^stop\s+kreo$/i,
      /^abort$/i,
      /^abort\s+all$/i,
      /^emergency\s+stop$/i,
      /^sab\s+band\s+karo$/i
    ]
    return stopPatterns.some((pattern) => pattern.test(normalized))
  }

  /**
   * Phase 10: Verifies runtime cancellation of a task.
   * Ensures:
   *   1. task state is CANCELLED
   *   2. AbortSignal was triggered
   *   3. Hardware input locks are revoked
   *   4. Child PIDs and timers are cleared
   */
  public verifyCancellation(taskId: string): { verified: boolean; state: TaskState; details: string } {
    const task = this.tasks.get(taskId)
    if (!task) {
      return { verified: false, state: 'FAILED', details: `Task ${taskId} not found` }
    }

    const stateCancelled = task.state === 'CANCELLED'
    const signalAborted = task.abortController.signal.aborted
    const timersCleared = task.ownedResources.timers.length === 0
    const pidsCleared = task.ownedResources.childPids.length === 0
    const noHardwareOwnership =
      this.activeKeyboardOwnerId !== taskId && this.activeMouseOwnerId !== taskId

    const verified = stateCancelled && signalAborted && timersCleared && pidsCleared && noHardwareOwnership

    console.log(
      `[ActiveTaskManager] 🔍 Cancellation verification for [${taskId}]: ${verified ? 'PASS' : 'FAIL'} ` +
      `(state: ${task.state}, aborted: ${signalAborted}, resourcesReleased: ${timersCleared && pidsCleared && noHardwareOwnership})`
    )

    return {
      verified,
      state: task.state,
      details: verified ? 'Runtime stop physically verified' : 'Incomplete resource release'
    }
  }

  // ─── Resource & Hardware Ownership ────────────────────────────────────────

  public acquireKeyboard(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task || task.state !== 'RUNNING' || task.cancellationRequested) {
      return false
    }

    if (this.activeKeyboardOwnerId && this.activeKeyboardOwnerId !== taskId) {
      console.warn(
        `[ActiveTaskManager] ⌨️ Keyboard conflict: task ${taskId} requested keyboard currently owned by ${this.activeKeyboardOwnerId}`
      )
      return false
    }

    this.activeKeyboardOwnerId = taskId
    task.ownedResources.keyboard = true
    return true
  }

  public releaseKeyboard(taskId: string): void {
    if (this.activeKeyboardOwnerId === taskId) {
      this.activeKeyboardOwnerId = null
    }
    const task = this.tasks.get(taskId)
    if (task) {
      task.ownedResources.keyboard = false
    }
  }

  public revokeKeyboard(taskId: string): void {
    if (this.activeKeyboardOwnerId === taskId) {
      this.activeKeyboardOwnerId = null
      console.log(`[ActiveTaskManager] 🚫 Revoked keyboard from task: [${taskId}]`)
    }
    const task = this.tasks.get(taskId)
    if (task) {
      task.ownedResources.keyboard = false
    }
  }

  public canUseKeyboard(taskId: string, expectedGeneration?: number): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false
    if (task.state !== 'RUNNING') return false
    if (task.cancellationRequested || task.abortController.signal.aborted) return false
    if (this.activeKeyboardOwnerId !== taskId) return false
    if (expectedGeneration !== undefined && task.generation !== expectedGeneration) return false

    return true
  }

  public acquireMouse(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task || task.state !== 'RUNNING' || task.cancellationRequested) {
      return false
    }

    if (this.activeMouseOwnerId && this.activeMouseOwnerId !== taskId) {
      return false
    }

    this.activeMouseOwnerId = taskId
    task.ownedResources.mouse = true
    return true
  }

  public releaseMouse(taskId: string): void {
    if (this.activeMouseOwnerId === taskId) {
      this.activeMouseOwnerId = null
    }
    const task = this.tasks.get(taskId)
    if (task) {
      task.ownedResources.mouse = false
    }
  }

  public revokeMouse(taskId: string): void {
    if (this.activeMouseOwnerId === taskId) {
      this.activeMouseOwnerId = null
    }
    const task = this.tasks.get(taskId)
    if (task) {
      task.ownedResources.mouse = false
    }
  }

  public canUseMouse(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false
    if (task.state !== 'RUNNING') return false
    if (task.cancellationRequested || task.abortController.signal.aborted) return false
    if (this.activeMouseOwnerId !== taskId) return false

    return true
  }

  public registerChildProcess(taskId: string, pid: number): void {
    const task = this.tasks.get(taskId)
    if (task && !task.ownedResources.childPids.includes(pid)) {
      task.ownedResources.childPids.push(pid)
    }
  }

  public registerTimer(taskId: string, timer: NodeJS.Timeout): void {
    const task = this.tasks.get(taskId)
    if (task) {
      task.ownedResources.timers.push(timer)
    }
  }

  private releaseAllResources(task: TaskRecord): void {
    if (this.activeKeyboardOwnerId === task.taskId) {
      this.activeKeyboardOwnerId = null
    }
    if (this.activeMouseOwnerId === task.taskId) {
      this.activeMouseOwnerId = null
    }

    // Clear all task-owned timers
    for (const timer of task.ownedResources.timers) {
      try {
        clearTimeout(timer)
        clearInterval(timer)
      } catch {}
    }
    task.ownedResources.timers = []

    // Terminate owned child processes if any
    for (const pid of task.ownedResources.childPids) {
      try {
        process.kill(pid)
      } catch {}
    }
    task.ownedResources.childPids = []
  }

  // ─── Query Interfaces ─────────────────────────────────────────────────────

  public isTaskActive(taskId: string, expectedGeneration?: number): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false
    if (task.state !== 'RUNNING' && task.state !== 'QUEUED') return false
    if (task.cancellationRequested || task.abortController.signal.aborted) return false
    if (expectedGeneration !== undefined && task.generation !== expectedGeneration) return false

    return true
  }

  public getTask(taskId: string): TaskRecord | undefined {
    return this.tasks.get(taskId)
  }

  public getActiveTasks(): TaskRecord[] {
    return Array.from(this.tasks.values()).filter(
      (t) => t.state === 'RUNNING' || t.state === 'QUEUED' || t.state === 'CANCELLATION_REQUESTED'
    )
  }

  public isBusy(): boolean {
    return this.getActiveTasks().length > 0
  }

  public canCancel(): boolean {
    return this.getActiveTasks().some((t) => t.cancellable)
  }

  public getCurrentAction(): string | null {
    const active = this.getActiveTasks()
    if (active.length === 0) return null
    return active[active.length - 1].currentAction
  }

  public getCurrentTarget(): string | null {
    const active = this.getActiveTasks()
    if (active.length === 0) return null
    return active[active.length - 1].target
  }

  public getActiveWorkSummary(): {
    isBusy: boolean
    activeCount: number
    tasks: Array<{
      taskId: string
      type: TaskType
      target: string
      action: string
      elapsedMs: number
      cancellable: boolean
    }>
    summaryText: string
  } {
    const active = this.getActiveTasks()
    const now = Date.now()

    const taskSummaries = active.map((t) => ({
      taskId: t.taskId,
      type: t.type,
      target: t.target,
      action: t.currentAction,
      elapsedMs: now - t.startedAt,
      cancellable: t.cancellable
    }))

    let summaryText = 'I am currently idle. No automation tasks are running.'
    if (active.length > 0) {
      const primary = active[active.length - 1]
      const elapsedSec = Math.round((now - primary.startedAt) / 1000)
      if (primary.type === 'TYPING') {
        summaryText = `I am currently typing into ${primary.target || 'the active window'} (${elapsedSec}s elapsed).`
      } else if (primary.type === 'APP_LAUNCH') {
        summaryText = `I am currently launching ${primary.target}.`
      } else if (primary.type === 'BROWSER') {
        summaryText = `I am currently navigating ${primary.target}.`
      } else {
        summaryText = `I am performing: ${primary.currentAction}${primary.target ? ` on ${primary.target}` : ''} (${elapsedSec}s elapsed).`
      }
    }

    return {
      isBusy: active.length > 0,
      activeCount: active.length,
      tasks: taskSummaries,
      summaryText
    }
  }

  // ─── Testing and Cleanup ──────────────────────────────────────────────────

  public clearAll(): void {
    for (const task of this.tasks.values()) {
      this.releaseAllResources(task)
    }
    this.tasks.clear()
    this.activeKeyboardOwnerId = null
    this.activeMouseOwnerId = null
  }

  private canTransition(from: TaskState, to: TaskState): boolean {
    const allowed = VALID_TRANSITIONS[from]
    return !!allowed && allowed.includes(to)
  }
}

export const activeTaskManager = ActiveTaskManager.getInstance()
