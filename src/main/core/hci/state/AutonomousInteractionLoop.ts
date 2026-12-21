import { interactionStateMachine, InteractionState } from './InteractionStateMachine'

/** This legacy entry point has no configured execution backend. Never simulate actions. */
class AutonomousInteractionLoop {
  public async startLoop(initialGoal: string): Promise<{ success: false; verified: false; error: string }> {
    interactionStateMachine.transitionTo(InteractionState.FAILED)
    return { success: false, verified: false, error: typeof initialGoal === 'string' && initialGoal.trim()
      ? 'AUTONOMOUS_BACKEND_UNAVAILABLE' : 'INVALID_GOAL' }
  }

  public stopLoop(): void {
    interactionStateMachine.transitionTo(InteractionState.IDLE)
  }
}

export const autonomousInteractionLoop = new AutonomousInteractionLoop()
