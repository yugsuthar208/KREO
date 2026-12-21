/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO INTERACTION STATE MACHINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Rigid state machine for the interaction loop.
 *
 * @module InteractionStateMachine
 * @author KREO Neural OS
 */

import { eventBus } from '../../events/EventBus'

export enum InteractionState {
  IDLE = 'IDLE',
  OBSERVING = 'OBSERVING',
  PLANNING = 'PLANNING',
  MOVING_CURSOR = 'MOVING_CURSOR',
  CLICKING = 'CLICKING',
  TYPING = 'TYPING',
  VERIFYING = 'VERIFYING',
  WAITING = 'WAITING',
  RECOVERING = 'RECOVERING',
  FAILED = 'FAILED',
  PAUSED = 'PAUSED'
}

class InteractionStateMachine {
  private static instance: InteractionStateMachine | null = null
  
  private currentState: InteractionState = InteractionState.IDLE
  private previousState: InteractionState = InteractionState.IDLE

  private constructor() {}

  public static getInstance(): InteractionStateMachine {
    if (!InteractionStateMachine.instance) {
      InteractionStateMachine.instance = new InteractionStateMachine()
    }
    return InteractionStateMachine.instance
  }

  public transitionTo(newState: InteractionState) {
    if (this.currentState === InteractionState.FAILED && newState !== InteractionState.IDLE && newState !== InteractionState.RECOVERING) {
      console.warn(`[InteractionStateMachine] Cannot transition from FAILED to ${newState} without RECOVERING or resetting to IDLE.`)
      return
    }

    if (this.currentState === InteractionState.PAUSED && newState !== InteractionState.IDLE && newState !== this.previousState) {
      console.warn(`[InteractionStateMachine] Cannot transition from PAUSED to ${newState}. Must resume to previous state or reset to IDLE.`)
      return
    }

    this.previousState = this.currentState
    this.currentState = newState
    
    console.log(`[InteractionStateMachine] State transition: ${this.previousState} -> ${this.currentState}`)
    eventBus.emitEvent('hci-state-changed', { 
      previous: this.previousState, 
      current: this.currentState, 
      timestamp: Date.now() 
    })
  }

  public getState(): InteractionState {
    return this.currentState
  }

  public getPreviousState(): InteractionState {
    return this.previousState
  }
}

export const interactionStateMachine = InteractionStateMachine.getInstance()
