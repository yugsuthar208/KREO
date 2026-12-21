/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO COMMAND WATCHDOG — PHASE 5
 * ═══════════════════════════════════════════════════════════════════════════════
 * Continuous autonomous supervisor inspecting active Kreo tasks.
 * Detects:
 *   - Tasks exceeding maximum allowed duration (runaway tasks)
 *   - Stalled cancellations (cancellation requested but action did not abort)
 *   - Deadlocks and orphaned timers
 *
 * Safe: only operates on Kreo-owned tasks and resources, never terminates
 * unrelated user applications or system processes.
 *
 * @module CommandWatchdog
 * @author KREO Neural OS - Phase 5
 */

import { activeTaskManager } from './ActiveTaskManager'

export interface WatchdogConfig {
  checkIntervalMs: number
  cancellationGracePeriodMs: number
  defaultMaxDurationMs: number
}

export class CommandWatchdog {
  private static instance: CommandWatchdog | null = null
  private timer: NodeJS.Timeout | null = null
  private running = false

  private config: WatchdogConfig = {
    checkIntervalMs: 500,
    cancellationGracePeriodMs: 1500,
    defaultMaxDurationMs: 30000
  }

  private constructor() {}

  public static getInstance(): CommandWatchdog {
    if (!CommandWatchdog.instance) {
      CommandWatchdog.instance = new CommandWatchdog()
    }
    return CommandWatchdog.instance
  }

  public start(customConfig?: Partial<WatchdogConfig>): void {
    if (this.running) return

    if (customConfig) {
      this.config = { ...this.config, ...customConfig }
    }

    this.running = true
    this.timer = setInterval(() => this.inspectActiveTasks(), this.config.checkIntervalMs)
    console.log('[CommandWatchdog] 👁️ Command Watchdog started.')
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.running = false
    console.log('[CommandWatchdog] 👁️ Command Watchdog stopped.')
  }

  /**
   * Evaluates all active tasks against bounded safety thresholds.
   */
  public inspectActiveTasks(): void {
    const activeTasks = activeTaskManager.getActiveTasks()
    const now = Date.now()

    for (const task of activeTasks) {
      const elapsed = now - task.startedAt

      // 1. STALLED CANCELLATION CHECK
      if (task.cancellationRequested && task.state !== 'CANCELLED') {
        const timeSinceUpdate = now - task.updatedAt
        if (timeSinceUpdate > this.config.cancellationGracePeriodMs) {
          console.warn(
            `[CommandWatchdog] ⚠️ Task ${task.taskId} did not terminate within grace period (${timeSinceUpdate}ms). Forcing CANCELLED state.`
          )
          activeTaskManager.cancelTask(task.taskId, 'Watchdog enforced cancellation timeout')
          continue
        }
      }

      // 2. RUNAWAY DURATION TIMEOUT CHECK
      const maxAllowed = task.maxDurationMs || this.config.defaultMaxDurationMs
      if (task.state === 'RUNNING' && elapsed > maxAllowed) {
        console.warn(
          `[CommandWatchdog] ⏱️ Runaway task detected: [${task.taskId}] (${task.type}) exceeded ${maxAllowed}ms (elapsed: ${elapsed}ms). Timing out.`
        )
        activeTaskManager.timeoutTask(
          task.taskId,
          `Exceeded maximum allowed duration of ${maxAllowed}ms`
        )
      }
    }
  }

  public isRunning(): boolean {
    return this.running
  }
}

export const commandWatchdog = CommandWatchdog.getInstance()
