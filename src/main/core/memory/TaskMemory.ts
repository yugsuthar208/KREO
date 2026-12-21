/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Task Memory
 *  Full task lifecycle management: create → active → complete/fail
 *  Tracks interrupted tasks for session recovery.
 * ═══════════════════════════════════════════════════════════════
 */

import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

// ─── Types ───────────────────────────────────────────────────

/** Task lifecycle states */
export type TaskStatus = 'pending' | 'active' | 'completed' | 'failed' | 'interrupted'

/** Priority levels (affects scoring weight) */
export type TaskPriority = 'critical' | 'high' | 'medium' | 'low'

/** A task record with full lifecycle metadata */
export interface TaskRecord {
  /** Unique task identifier */
  id: string
  /** Human-readable task description */
  description: string
  /** Current lifecycle status */
  status: TaskStatus
  /** Priority level */
  priority: TaskPriority
  /** Result summary (set on completion) */
  result?: string
  /** Error message (set on failure) */
  error?: string
  /** Unix epoch ms — when the task was created */
  createdAt: number
  /** Unix epoch ms — last modification time */
  updatedAt: number
  /** Unix epoch ms — when the task was completed/failed */
  completedAt?: number
}

// ─── TaskMemory ──────────────────────────────────────────────

class TaskMemory {
  private tasks: TaskRecord[] = []
  private filePath: string = ''
  private initialized = false
  private dirty = false
  private flushTimer: ReturnType<typeof setTimeout> | null = null

  private static readonly FLUSH_INTERVAL_MS = 1500

  /**
   * Initialize the task memory store.
   * Loads existing tasks from disk and marks stale active tasks as interrupted.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    const memoryDir = path.join(app.getPath('userData'), 'KreoMemory')
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true })
    }

    this.filePath = path.join(memoryDir, 'tasks.json')
    this.tasks = this.loadFromDisk()

    // Mark previously-active tasks as interrupted (OS was restarted)
    let interrupted = 0
    for (const task of this.tasks) {
      if (task.status === 'active') {
        task.status = 'interrupted'
        task.updatedAt = Date.now()
        interrupted++
      }
    }
    if (interrupted > 0) {
      this.dirty = true
      this.scheduleDiskFlush()
    }

    this.initialized = true
    console.log(
      `[KREO-MEM] TaskMemory initialized — ${this.tasks.length} tasks ` +
      `(${interrupted} marked interrupted)`
    )
  }

  // ─── Lifecycle Methods ──────────────────────────────────

  /**
   * Create a new task in 'pending' state.
   *
   * @param description — What needs to be done
   * @param priority — Priority level
   * @returns The created TaskRecord
   */
  async createTask(
    description: string,
    priority: TaskPriority = 'medium'
  ): Promise<TaskRecord> {
    await this.ensureInitialized()

    const now = Date.now()
    const task: TaskRecord = {
      id: crypto.randomUUID(),
      description,
      status: 'pending',
      priority,
      createdAt: now,
      updatedAt: now
    }

    this.tasks.push(task)
    this.dirty = true
    this.scheduleDiskFlush()
    return { ...task }
  }

  /**
   * Update a task with partial changes.
   * Automatically updates the `updatedAt` timestamp.
   *
   * @param taskId — ID of the task to update
   * @param updates — Partial fields to merge
   * @returns The updated task, or null if not found
   */
  async updateTask(
    taskId: string,
    updates: Partial<Omit<TaskRecord, 'id' | 'createdAt'>>
  ): Promise<TaskRecord | null> {
    await this.ensureInitialized()

    const task = this.tasks.find((t) => t.id === taskId)
    if (!task) return null

    if (updates.description !== undefined) task.description = updates.description
    if (updates.status !== undefined) task.status = updates.status
    if (updates.priority !== undefined) task.priority = updates.priority
    if (updates.result !== undefined) task.result = updates.result
    if (updates.error !== undefined) task.error = updates.error
    if (updates.completedAt !== undefined) task.completedAt = updates.completedAt

    task.updatedAt = Date.now()

    this.dirty = true
    this.scheduleDiskFlush()
    return { ...task }
  }

  /**
   * Mark a task as completed with a result summary.
   *
   * @param taskId — ID of the task
   * @param result — Completion result/summary
   */
  async completeTask(taskId: string, result: string): Promise<TaskRecord | null> {
    return this.updateTask(taskId, {
      status: 'completed',
      result,
      completedAt: Date.now()
    })
  }

  /**
   * Mark a task as failed with an error message.
   *
   * @param taskId — ID of the task
   * @param error — Error description
   */
  async failTask(taskId: string, error: string): Promise<TaskRecord | null> {
    return this.updateTask(taskId, {
      status: 'failed',
      error,
      completedAt: Date.now()
    })
  }

  // ─── Query Methods ──────────────────────────────────────

  /**
   * Get all tasks that are currently pending or active.
   */
  async getActiveTasks(): Promise<TaskRecord[]> {
    await this.ensureInitialized()
    return this.tasks
      .filter((t) => t.status === 'pending' || t.status === 'active')
      .map((t) => ({ ...t }))
  }

  /**
   * Get completed and failed tasks, newest first.
   *
   * @param limit — Maximum results (default 20)
   */
  async getTaskHistory(limit: number = 20): Promise<TaskRecord[]> {
    await this.ensureInitialized()

    const history = this.tasks
      .filter((t) => t.status === 'completed' || t.status === 'failed')
      .sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt))

    return history.slice(0, limit).map((t) => ({ ...t }))
  }

  /**
   * Get tasks that were started but neither completed nor failed.
   * These are tasks from previous sessions that were interrupted by shutdown/crash.
   */
  async getInterruptedTasks(): Promise<TaskRecord[]> {
    await this.ensureInitialized()
    return this.tasks
      .filter((t) => t.status === 'interrupted')
      .map((t) => ({ ...t }))
  }

  /**
   * Get a single task by ID.
   */
  async getTask(taskId: string): Promise<TaskRecord | null> {
    await this.ensureInitialized()
    const task = this.tasks.find((t) => t.id === taskId)
    return task ? { ...task } : null
  }

  /**
   * Get all tasks sorted by priority (critical first) then creation time.
   */
  async getAllTasks(): Promise<TaskRecord[]> {
    await this.ensureInitialized()

    const priorityOrder: Record<TaskPriority, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3
    }

    return [...this.tasks]
      .sort((a, b) => {
        const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority]
        return pDiff !== 0 ? pDiff : b.createdAt - a.createdAt
      })
      .map((t) => ({ ...t }))
  }

  /**
   * Total number of tasks.
   */
  get count(): number {
    return this.tasks.length
  }

  // ─── Disk Persistence ───────────────────────────────────

  private loadFromDisk(): TaskRecord[] {
    try {
      if (!fs.existsSync(this.filePath)) return []
      const raw = fs.readFileSync(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as TaskRecord[]) : []
    } catch (err) {
      console.error('[KREO-MEM] Failed to load tasks:', err)
      return []
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(this.filePath, JSON.stringify(this.tasks), 'utf-8')
      this.dirty = false
    } catch (err) {
      console.error('[KREO-MEM] Failed to persist tasks:', err)
    }
  }

  private scheduleDiskFlush(): void {
    this.dirty = true
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => {
      if (this.dirty) this.saveToDisk()
    }, TaskMemory.FLUSH_INTERVAL_MS)
  }

  /** Force-flush to disk. */
  flushSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    if (this.dirty) this.saveToDisk()
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) await this.initialize()
  }
}

// ─── Singleton Export ────────────────────────────────────────

export const taskMemory = new TaskMemory()
export default TaskMemory
