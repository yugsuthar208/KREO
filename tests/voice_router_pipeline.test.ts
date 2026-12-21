import { describe, it, expect, afterAll } from 'vitest'
import { executionRouter } from '../src/main/core/performance/ExecutionRouter'
import { localComplexityGate, ExecutionTier, ExecutionRoute } from '../src/main/core/performance/LocalComplexityGate'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { planningEngine } from '../src/main/core/PlanningEngine'
import { browserConnectionManager } from '../src/main/core/browser/BrowserConnectionManager'

describe('KREO Phase 9 — Voice Pipeline & Deterministic Router Integration', () => {
  afterAll(async () => {
    await browserConnectionManager.disconnect()
  })

  it('Verifies command ownership suppression prevents duplicate Gemini tools', () => {
    const cmdId = 'cmd_test_' + Date.now()
    const uttId = 'utt_test_' + Date.now()

    // 1. FastPath claims ownership on early transcript
    const claim = commandOwnershipManager.claimCommand(cmdId, uttId, 'FASTPATH', 'browser_play_media', 'play believer on youtube')
    expect(claim.success).toBe(true)
    expect(claim.record.owner).toBe('FASTPATH')

    // 2. Gemini attempts to invoke a tool call for the same command
    const geminiCheck = commandOwnershipManager.shouldSuppressGeminiTool(uttId, 'play_youtube_video', { query: 'believer' }, cmdId)
    expect(geminiCheck.suppressed).toBe(true)
    expect(geminiCheck.reason?.toLowerCase()).toContain('fastpath')
  })

  it('Verifies conversational input routes to TIER_0 with handled=true and zero planner calls', async () => {
    const plannerCountBefore = planningEngine.getPlannerInvocationCount()
    const result = await executionRouter.routeAndExecute('tell me a funny story about space')

    expect(result.tier).toBe(ExecutionTier.TIER_0_CONVERSATIONAL)
    expect(result.handled).toBe(true)
    expect(result.plannerInvoked).toBe(false)
    expect(planningEngine.getPlannerInvocationCount()).toBe(plannerCountBefore)
  })

  it('Verifies "play Believer on YouTube" routes locally to TIER_1 and returns verified message without Gemini reasoning', async () => {
    const plannerCountBefore = planningEngine.getPlannerInvocationCount()
    const result = await executionRouter.routeAndExecute('play Believer on YouTube')

    console.log('[VOICE TEST RESULT - YouTube]:', {
      handled: result.handled,
      success: result.success,
      tier: result.tier,
      message: result.message,
      verified: result.verified
    })

    expect(result.handled).toBe(true)
    expect(result.success).toBe(true)
    expect(result.tier).toBe(ExecutionTier.TIER_1_DIRECT_ACTION)
    expect(result.route).toBe(ExecutionRoute.ROUTE_A_FASTPATH)
    expect(result.plannerInvoked).toBe(false)
    expect(planningEngine.getPlannerInvocationCount()).toBe(plannerCountBefore)
    expect(result.verified).toBe(true)
    expect(result.message).toBeDefined()
    expect(result.message?.toLowerCase()).toContain('youtube')
  }, 45000)

  it('Verifies "search on Google and show me the options" routes locally to TIER_1 without planner', async () => {
    const plannerCountBefore = planningEngine.getPlannerInvocationCount()
    const result = await executionRouter.routeAndExecute('search on Google and show me the options')

    console.log('[VOICE TEST RESULT - Google Search]:', {
      handled: result.handled,
      success: result.success,
      tier: result.tier,
      message: result.message
    })

    expect(result.handled).toBe(true)
    expect(result.success).toBe(true)
    expect(result.tier).toBe(ExecutionTier.TIER_1_DIRECT_ACTION)
    expect(result.plannerInvoked).toBe(false)
    expect(planningEngine.getPlannerInvocationCount()).toBe(plannerCountBefore)
    expect(result.verified).toBe(true)
  }, 35000)
})
