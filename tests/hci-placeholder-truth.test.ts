import { afterEach, describe, expect, it } from 'vitest'
import { autonomousInteractionLoop } from '../src/main/core/hci/state/AutonomousInteractionLoop'
import { interactionStateMachine, InteractionState } from '../src/main/core/hci/state/InteractionStateMachine'

afterEach(() => autonomousInteractionLoop.stopLoop())
describe('unconfigured autonomous HCI truth', () => {
  it('does not manufacture goal completion from timed state transitions', async () => {
    interactionStateMachine.transitionTo(InteractionState.OBSERVING)
    const result = await autonomousInteractionLoop.startLoop('unconfigured owned goal')
    expect(result).toMatchObject({ success: false, verified: false, error: 'AUTONOMOUS_BACKEND_UNAVAILABLE' })
    expect(interactionStateMachine.getState()).toBe(InteractionState.FAILED)
  })
})
