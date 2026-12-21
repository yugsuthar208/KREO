/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — TASK ↔ SCREEN CORRELATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Links active tasks from ActiveTaskManager to the observed screen state.
 * Detects focus mismatches: wrong app has focus while a TYPING task is running,
 * Kreo is typing into Notepad but Chrome stole focus, etc.
 *
 * Integrates with: ActiveTaskManager, ScreenStateCache, WindowsUIAProvider.
 * Called by: ScreenControlEngine (passive monitoring), ghost-control (pre-type check).
 *
 * @module TaskScreenCorrelator
 * @author KREO Neural OS — Phase 7
 */

import { activeTaskManager, TaskRecord } from '../tasks/ActiveTaskManager'
import { windowsUIAProvider } from './WindowsUIAProvider'
import { screenStateCache } from './ScreenStateCache'
import type { TaskScreenCorrelation, ScreenState, ScreenFailureReason } from './ScreenTypes'

// ─── Correlator ───────────────────────────────────────────────────────────────

export class TaskScreenCorrelator {
  private static instance: TaskScreenCorrelator | null = null
  private correlations = new Map<string, TaskScreenCorrelation>()

  private constructor() {}

  public static getInstance(): TaskScreenCorrelator {
    if (!TaskScreenCorrelator.instance) {
      TaskScreenCorrelator.instance = new TaskScreenCorrelator()
    }
    return TaskScreenCorrelator.instance
  }

  // ─── Registration ─────────────────────────────────────────────────────────

  /**
   * Registers an expected screen state for a task.
   * Call this when a task starts and the target is known.
   */
  public registerTaskExpectation(
    taskId: string,
    expected: {
      processName?: string
      windowTitleFragment?: string
      url?: string
    }
  ): void {
    const correlation: TaskScreenCorrelation = {
      taskId,
      expectedProcessName: expected.processName,
      expectedWindowTitleFragment: expected.windowTitleFragment,
      expectedUrl: expected.url,
      lastCorrelatedAt: Date.now(),
      correlationConfidence: 1.0
    }
    this.correlations.set(taskId, correlation)
    console.log(
      `[SCREEN] Task "${taskId}" registered. Expecting process="${expected.processName ?? 'any'}", ` +
      `title="${expected.windowTitleFragment ?? 'any'}"`
    )
  }

  /**
   * Removes task correlation when task completes or is cancelled.
   */
  public deregisterTask(taskId: string): void {
    this.correlations.delete(taskId)
  }

  // ─── Correlation Check ────────────────────────────────────────────────────

  /**
   * Checks if the current active window matches the registered expectation for a task.
   * Returns true if the screen state is consistent with the task target.
   * Returns false + mismatch reason if there is a conflict.
   */
  public checkCorrelation(taskId: string): {
    matches: boolean
    reason?: ScreenFailureReason
    activeWindowTitle?: string
    activeProcessName?: string
  } {
    const correlation = this.correlations.get(taskId)
    if (!correlation) {
      // No expectation registered — cannot verify, assume OK
      return { matches: true }
    }

    const activeWin = windowsUIAProvider.getActiveWindow()
    if (!activeWin) {
      return {
        matches: false,
        reason: 'VERIFICATION_UNAVAILABLE'
      }
    }

    const processMatch =
      !correlation.expectedProcessName ||
      activeWin.processName
        ?.toLowerCase()
        .includes(correlation.expectedProcessName.toLowerCase().replace('.exe', ''))

    const titleMatch =
      !correlation.expectedWindowTitleFragment ||
      activeWin.title
        ?.toLowerCase()
        .includes(correlation.expectedWindowTitleFragment.toLowerCase())

    if (!processMatch || !titleMatch) {
      const reason: ScreenFailureReason = 'TARGET_MISMATCH'
      correlation.mismatchReason = reason
      correlation.correlationConfidence = 0.0
      correlation.lastCorrelatedAt = Date.now()

      console.warn(
        `[SCREEN] Task "${taskId}" correlation MISMATCH. ` +
        `Expected process="${correlation.expectedProcessName}", ` +
        `got process="${activeWin.processName}" title="${activeWin.title}"`
      )

      return {
        matches: false,
        reason,
        activeWindowTitle: activeWin.title,
        activeProcessName: activeWin.processName
      }
    }

    // Update correlation state
    correlation.correlationConfidence = 1.0
    correlation.lastCorrelatedAt = Date.now()
    correlation.mismatchReason = undefined

    return {
      matches: true,
      activeWindowTitle: activeWin.title,
      activeProcessName: activeWin.processName
    }
  }

  // ─── Active Task Screen Audit ─────────────────────────────────────────────

  /**
   * Audits ALL active tasks against current screen state.
   * Called by ScreenControlEngine every time screen state changes.
   * Logs warnings for any task whose focus is lost.
   */
  public auditActiveTasks(screenState: ScreenState): void {
    const activeTasks = activeTaskManager.getActiveTasks()
    if (activeTasks.length === 0) return

    for (const task of activeTasks) {
      if (task.type !== 'TYPING' && task.type !== 'AUTOMATION') continue

      const correlation = this.correlations.get(task.taskId)
      if (!correlation) continue

      const { matches, reason, activeWindowTitle } = this.checkCorrelation(task.taskId)

      if (!matches) {
        // Emit structured log for CommandWatchdog to pick up
        console.warn(
          `[SCREEN] ⚠️ Focus mismatch detected during ${task.type} task "${task.taskId}". ` +
          `Screen shows: "${screenState.activeWindow?.title ?? 'unknown'}" ` +
          `(${screenState.activeWindow?.processName ?? 'unknown'}). ` +
          `Task expects: process="${correlation.expectedProcessName}". ` +
          `Reason: ${reason}`
        )
        // NOTE: We log but do NOT cancel the task here.
        // ghost-control.ts does the authoritative cancellation via verifyAndEnsureTargetFocus().
        // This auditor is informational for diagnostics and telemetry only.
      }
    }
  }

  // ─── URL Correlation for Browser Tasks ────────────────────────────────────

  /**
   * Returns true if the current browser URL matches the expected URL for a task.
   * Used by BrowserStateProvider integration.
   */
  public checkBrowserCorrelation(taskId: string, currentUrl: string): boolean {
    const correlation = this.correlations.get(taskId)
    if (!correlation?.expectedUrl) return true // No URL expectation — allow

    return currentUrl.toLowerCase().includes(correlation.expectedUrl.toLowerCase())
  }

  // ─── Query ────────────────────────────────────────────────────────────────

  public getCorrelation(taskId: string): TaskScreenCorrelation | undefined {
    return this.correlations.get(taskId)
  }

  public getAllCorrelations(): TaskScreenCorrelation[] {
    return Array.from(this.correlations.values())
  }
}

export const taskScreenCorrelator = TaskScreenCorrelator.getInstance()
