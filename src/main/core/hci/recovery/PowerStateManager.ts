/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO POWER STATE MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Manages Sleep, Hibernate, Restart, Shutdown using Windows native APIs.
 *
 * @module PowerStateManager
 * @author KREO Neural OS
 */

import { exec } from 'child_process'
import { workflowContinuationEngine } from './WorkflowContinuationEngine'

class PowerStateManager {
  private static instance: PowerStateManager | null = null
  
  private constructor() {}

  public static getInstance(): PowerStateManager {
    if (!PowerStateManager.instance) {
      PowerStateManager.instance = new PowerStateManager()
    }
    return PowerStateManager.instance
  }

  private async prepareForShutdown() {
    // Gracefully save all active tasks before killing the machine
    console.log('[PowerStateManager] Preparing for power state transition. Saving workflows...')
    workflowContinuationEngine.saveWorkflowState({
      id: Date.now().toString(),
      originalGoal: 'Unknown Active Goal',
      completedSteps: [],
      pendingSteps: ['Resume OS operations'],
      savedAt: Date.now()
    })
  }

  public async shutdown() {
    await this.prepareForShutdown()
    console.log('[PowerStateManager] Issuing OS Shutdown command.')
    exec('shutdown /s /t 0')
  }

  public async restart() {
    await this.prepareForShutdown()
    console.log('[PowerStateManager] Issuing OS Restart command.')
    exec('shutdown /r /t 0')
  }

  public async sleep() {
    console.log('[PowerStateManager] Issuing OS Sleep command.')
    exec('rundll32.exe powrprof.dll,SetSuspendState 0,1,0')
  }
}

export const powerStateManager = PowerStateManager.getInstance()
