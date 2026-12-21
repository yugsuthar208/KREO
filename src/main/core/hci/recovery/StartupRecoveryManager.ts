/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO STARTUP RECOVERY MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Restores memory, context, and active agents when KREO auto-launches on PC boot.
 *
 * @module StartupRecoveryManager
 * @author KREO Neural OS
 */

import { app } from 'electron'
import { workflowContinuationEngine } from './WorkflowContinuationEngine'

class StartupRecoveryManager {
  private static instance: StartupRecoveryManager | null = null
  
  private constructor() {}

  public static getInstance(): StartupRecoveryManager {
    if (!StartupRecoveryManager.instance) {
      StartupRecoveryManager.instance = new StartupRecoveryManager()
    }
    return StartupRecoveryManager.instance
  }

  public setupAutoLaunch() {
    app.setLoginItemSettings({
      openAtLogin: true,
      openAsHidden: true
    })
    console.log('[StartupRecoveryManager] Registered OS login item settings.')
  }

  public async runBootRecovery() {
    console.log('[StartupRecoveryManager] Running boot recovery sequence...')
    
    // Check for pending workflows from previous session
    await workflowContinuationEngine.resumePendingWorkflows()
  }
}

export const startupRecoveryManager = StartupRecoveryManager.getInstance()
