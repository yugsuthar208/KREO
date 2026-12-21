/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO FOCUS LOCK MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Prevents accidental clicks during automation by locking UI input focus.
 *
 * @module FocusLockManager
 * @author KREO Neural OS
 */

import { ipcMain } from 'electron'

class FocusLockManager {
  private static instance: FocusLockManager | null = null
  private lockedProcess: string | null = null
  private lockTimestamp: number = 0

  private constructor() {
    this.registerIPCHandlers()
  }

  public static getInstance(): FocusLockManager {
    if (!FocusLockManager.instance) {
      FocusLockManager.instance = new FocusLockManager()
    }
    return FocusLockManager.instance
  }

  public lockFocus(processName: string): void {
    this.lockedProcess = processName
    this.lockTimestamp = Date.now()
    console.log(`[FocusLockManager] 🔒 Focus locked to: ${processName}`)
  }

  public releaseFocus(): void {
    const prev = this.lockedProcess
    this.lockedProcess = null
    console.log(`[FocusLockManager] 🔓 Focus lock released from: ${prev}`)
  }

  public isFocusLocked(): boolean {
    // Auto-release after 60 seconds (safety valve)
    if (this.lockedProcess && Date.now() - this.lockTimestamp > 60000) {
      console.warn('[FocusLockManager] ⚠️ Auto-releasing stale focus lock.')
      this.releaseFocus()
      return false
    }
    return this.lockedProcess !== null
  }

  public getLockedProcess(): string | null {
    return this.lockedProcess
  }

  private registerIPCHandlers(): void {
    ipcMain.handle('focus-lock-status', () => ({ locked: this.isFocusLocked(), process: this.lockedProcess }))
    ipcMain.handle('focus-lock-release', () => this.releaseFocus())
  }
}

export const focusLockManager = FocusLockManager.getInstance()
