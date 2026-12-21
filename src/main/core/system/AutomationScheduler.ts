/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AUTOMATION SCHEDULER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Prevents conflicting automations from running simultaneously.
 * Queues tasks and executes them in order.
 *
 * @module AutomationScheduler
 * @author KREO Neural OS
 */

import { ipcMain } from 'electron'
import { eventBus } from '../events/EventBus'

export interface AutomationTask {
  id: string
  name: string
  priority: 'critical' | 'high' | 'normal' | 'low'
  scheduledAt: number
  execute: () => Promise<void>
}

class AutomationScheduler {
  private static instance: AutomationScheduler | null = null
  private queue: AutomationTask[] = []
  private running: boolean = false
  private currentTask: AutomationTask | null = null
  private completedCount: number = 0
  private failedCount: number = 0

  private constructor() {
    this.registerIPCHandlers()
  }

  public static getInstance(): AutomationScheduler {
    if (!AutomationScheduler.instance) {
      AutomationScheduler.instance = new AutomationScheduler()
    }
    return AutomationScheduler.instance
  }

  public async schedule(task: Omit<AutomationTask, 'id' | 'scheduledAt'>): Promise<void> {
    const fullTask: AutomationTask = {
      ...task,
      id: `task-${Date.now()}`,
      scheduledAt: Date.now()
    }

    // Critical tasks jump the queue
    if (task.priority === 'critical') {
      this.queue.unshift(fullTask)
    } else {
      this.queue.push(fullTask)
    }

    console.log(`[AutomationScheduler] Queued task: "${task.name}" (${task.priority}) — Queue length: ${this.queue.length}`)
    this.emitTelemetry()

    if (!this.running) {
      this.processQueue()
    }
  }

  public cancelTask(taskId: string): void {
    this.queue = this.queue.filter(t => t.id !== taskId)
    console.log(`[AutomationScheduler] Cancelled task: ${taskId}`)
  }

  public getQueue(): Omit<AutomationTask, 'execute'>[] {
    return this.queue.map(({ execute: _, ...rest }) => rest)
  }

  public isRunning(): boolean {
    return this.running
  }

  public getCurrentTask(): string | null {
    return this.currentTask?.name || null
  }

  public clearQueue(): void {
    this.queue = []
    console.log('[AutomationScheduler] Queue cleared.')
  }

  private async processQueue(): Promise<void> {
    if (this.running || this.queue.length === 0) return
    this.running = true

    while (this.queue.length > 0) {
      this.currentTask = this.queue.shift()!
      console.log(`[AutomationScheduler] ▶️ Executing: "${this.currentTask.name}"`)

      try {
        await this.currentTask.execute()
        this.completedCount++
        console.log(`[AutomationScheduler] ✅ Completed: "${this.currentTask.name}"`)
      } catch (err: any) {
        this.failedCount++
        console.error(`[AutomationScheduler] ❌ Task failed: "${this.currentTask.name}" — ${err.message}`)
      }
      this.emitTelemetry()
    }

    this.currentTask = null
    this.running = false
    this.emitTelemetry()
  }

  private emitTelemetry(): void {
    eventBus.emit('telemetry:automation-scheduler', {
      queueLength: this.queue.length,
      activeTask: this.currentTask?.name ?? null,
      completedCount: this.completedCount,
      failedCount: this.failedCount,
      timestamp: Date.now()
    })
  }

  private registerIPCHandlers(): void {
    ipcMain.handle('scheduler-queue', () => this.getQueue())
    ipcMain.handle('scheduler-is-running', () => this.isRunning())
    ipcMain.handle('scheduler-current-task', () => this.getCurrentTask())
    ipcMain.handle('scheduler-clear', () => this.clearQueue())
  }
}

export const automationScheduler = AutomationScheduler.getInstance()
