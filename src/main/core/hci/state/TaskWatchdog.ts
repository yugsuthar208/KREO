/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO TASK WATCHDOG
 * ═══════════════════════════════════════════════════════════════════════════════
 * Continuous watchdog detecting stuck loops, frozen automation, and deadlocks.
 *
 * @module TaskWatchdog
 * @author KREO Neural OS
 */

import { interactionStateMachine, InteractionState } from './InteractionStateMachine'
import { autonomySafetyManager } from '../security/AutonomySafetyManager'

class TaskWatchdog {
  private static instance: TaskWatchdog | null = null
  
  private watchdogTimer: NodeJS.Timeout | null = null
  private lastStateChangeTimestamp: number = Date.now()
  private stateTimeouts: Record<string, number> = {
    [InteractionState.OBSERVING]: 15000,
    [InteractionState.PLANNING]: 30000,
    [InteractionState.MOVING_CURSOR]: 10000,
    [InteractionState.CLICKING]: 5000,
    [InteractionState.TYPING]: 30000,
    [InteractionState.VERIFYING]: 20000,
    [InteractionState.WAITING]: 60000,
    [InteractionState.RECOVERING]: 30000
  }

  private constructor() {}

  public static getInstance(): TaskWatchdog {
    if (!TaskWatchdog.instance) {
      TaskWatchdog.instance = new TaskWatchdog()
    }
    return TaskWatchdog.instance
  }

  public start() {
    if (this.watchdogTimer) return
    console.log('[TaskWatchdog] Watchdog started.')
    
    // Poll every 1 second
    this.watchdogTimer = setInterval(() => {
      this.checkDeadlock()
    }, 1000)
  }

  public stop() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer)
      this.watchdogTimer = null
      console.log('[TaskWatchdog] Watchdog stopped.')
    }
  }

  public ping() {
    this.lastStateChangeTimestamp = Date.now()
  }

  private checkDeadlock() {
    if (autonomySafetyManager.isSystemHalted()) return

    const currentState = interactionStateMachine.getState()
    
    // IDLE, PAUSED, FAILED don't timeout
    if (
      currentState === InteractionState.IDLE || 
      currentState === InteractionState.PAUSED || 
      currentState === InteractionState.FAILED
    ) {
      return
    }

    const elapsed = Date.now() - this.lastStateChangeTimestamp
    const maxAllowed = this.stateTimeouts[currentState] || 30000

    if (elapsed > maxAllowed) {
      console.error(`[TaskWatchdog] ⚠️ DEADLOCK DETECTED! State ${currentState} has hung for ${elapsed}ms.`)
      // Try to recover, or trigger safety manager
      interactionStateMachine.transitionTo(InteractionState.RECOVERING)
      autonomySafetyManager.triggerEmergencyStop(`Watchdog Timeout in state: ${currentState}`)
    }
  }
}

export const taskWatchdog = TaskWatchdog.getInstance()
