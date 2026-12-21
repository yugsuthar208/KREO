/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AUTOMATION TRANSACTION LOG
 * ═══════════════════════════════════════════════════════════════════════════════
 * Full audit log of every action KREO executes.
 * Essential for debugging runaway loops and replaying failures.
 *
 * @module AutomationTransactionLog
 * @author KREO Neural OS
 */

import fs from 'fs'
import path from 'path'
import { app, ipcMain } from 'electron'
import { eventBus } from '../events/EventBus'

export interface ActionResult {
  success: boolean
  method: string
  durationMs: number
  error?: string
}

export interface TransactionEntry {
  id: string
  timestamp: number
  actionType: string
  actionTarget: string
  result: ActionResult
  goalId?: string
  confidence?: number
}

class AutomationTransactionLog {
  private static instance: AutomationTransactionLog | null = null
  private entries: TransactionEntry[] = []
  private logPath: string

  private constructor() {
    this.logPath = path.join(app.getPath('userData'), 'automation_log.jsonl')
    this.registerIPCHandlers()
  }

  public static getInstance(): AutomationTransactionLog {
    if (!AutomationTransactionLog.instance) {
      AutomationTransactionLog.instance = new AutomationTransactionLog()
    }
    return AutomationTransactionLog.instance
  }

  public logAction(actionType: string, actionTarget: string, result: ActionResult, meta?: { goalId?: string; confidence?: number }): void {
    const entry: TransactionEntry = {
      id: `txn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      actionType,
      actionTarget,
      result,
      goalId: meta?.goalId,
      confidence: meta?.confidence
    }

    this.entries = [...this.entries.slice(-200), entry]

    // Append to JSONL file
    try {
      fs.appendFileSync(this.logPath, JSON.stringify(entry) + '\n')
    } catch { /* ignore write errors */ }

    if (!result.success) {
      console.warn(`[AutomationTransactionLog] ❌ FAILED: ${actionType} on "${actionTarget}" — ${result.error}`)
    }

    this.emitTelemetry(entry)
  }

  public getLogs(limit = 50): TransactionEntry[] {
    return this.entries.slice(-limit)
  }

  public getFailures(limit = 20): TransactionEntry[] {
    return this.entries.filter(e => !e.result.success).slice(-limit)
  }

  public exportLogs(outputPath: string): void {
    try {
      fs.copyFileSync(this.logPath, outputPath)
      console.log(`[AutomationTransactionLog] Exported logs to: ${outputPath}`)
    } catch (e) {
      console.error('[AutomationTransactionLog] Export failed:', e)
    }
  }

  public clearLogs(): void {
    this.entries = []
    try { fs.writeFileSync(this.logPath, '') } catch { /* ignore */ }
  }

  private registerIPCHandlers(): void {
    ipcMain.handle('txlog-get', (_e, limit?: number) => this.getLogs(limit))
    ipcMain.handle('txlog-get-failures', (_e, limit?: number) => this.getFailures(limit))
    ipcMain.handle('txlog-clear', () => this.clearLogs())
  }

  private emitTelemetry(entry: TransactionEntry): void {
    eventBus.emit('telemetry:transaction-log', {
      totalLogged: this.entries.length,
      lastEntry: {
        action: `${entry.actionType}:${entry.actionTarget}`,
        status: entry.result.success ? 'success' : 'failed',
        duration: entry.result.durationMs,
        timestamp: entry.timestamp
      }
    })
  }
}

export const automationTransactionLog = AutomationTransactionLog.getInstance()
