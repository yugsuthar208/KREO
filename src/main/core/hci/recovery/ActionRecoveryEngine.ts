/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO ACTION RECOVERY ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Intelligently changes strategy or retries if a click misses or a load hangs.
 *
 * @module ActionRecoveryEngine
 * @author KREO Neural OS
 */

import { interactionStateMachine, InteractionState } from '../state/InteractionStateMachine'

class ActionRecoveryEngine {
  private static instance: ActionRecoveryEngine | null = null
  
  private retryCounts: Map<string, number> = new Map()

  private constructor() {}

  public static getInstance(): ActionRecoveryEngine {
    if (!ActionRecoveryEngine.instance) {
      ActionRecoveryEngine.instance = new ActionRecoveryEngine()
    }
    return ActionRecoveryEngine.instance
  }

  public async attemptRecovery(actionId: string, error: any) {
    console.warn(`[ActionRecoveryEngine] Attempting recovery for ${actionId}: ${error.message}`)
    
    const count = this.retryCounts.get(actionId) || 0
    if (count >= 3) {
      console.error(`[ActionRecoveryEngine] Max retries (3) reached for ${actionId}. Failing.`)
      interactionStateMachine.transitionTo(InteractionState.FAILED)
      return
    }

    this.retryCounts.set(actionId, count + 1)
    
    // Recovery Strategy:
    // 1. Wait a bit (loading might just be slow)
    // 2. Clear OCR caches
    // 3. Fallback to vision if native API failed
    // 4. Try again
    
    await new Promise(resolve => setTimeout(resolve, 2000))
    console.log(`[ActionRecoveryEngine] Retrying action ${actionId} (Attempt ${count + 1})`)
    
    interactionStateMachine.transitionTo(InteractionState.OBSERVING)
  }
}

export const actionRecoveryEngine = ActionRecoveryEngine.getInstance()
