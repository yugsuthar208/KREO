import { describe, it, expect, afterAll } from 'vitest'
import { browserTaskEngine } from '../src/main/core/browser/BrowserTaskEngine'
import { browserConnectionManager } from '../src/main/core/browser/BrowserConnectionManager'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'

describe('KREO Phase 9 — Live Real-World Browser Execution Acceptance Suite', () => {
  afterAll(async () => {
    await browserConnectionManager.disconnect()
  })

  it('Test Google: "search on Google and show me the options"', async () => {
    const result = await browserTaskEngine.execute('search on Google and show me the options')
    console.log('[E2E TEST 1 RESULT]:', result.message)
    expect(result.success).toBe(true)
    expect(result.verified).toBe(true)
    expect(result.data?.url).toContain('google.com')
  }, 35000)

  it('Test Google + Open First: "search Google for OpenAI and open the first result"', async () => {
    const result = await browserTaskEngine.execute('search Google for OpenAI and open the first result')
    console.log('[E2E TEST 2 RESULT]:', result.message)
    expect(result.success).toBe(true)
    expect(result.verified).toBe(true)
    expect(result.data?.destinationUrl || result.newState?.url).toBeDefined()
  }, 35000)

  it('Test YouTube Playback: "play Believer on YouTube"', async () => {
    const result = await browserTaskEngine.execute('play Believer on YouTube')
    console.log('[E2E TEST 3 RESULT]:', result.message)
    expect(result.success).toBe(true)
    expect(result.verified).toBe(true)
    expect(result.data?.url).toContain('youtube.com/watch')
  }, 45000)

  it('Test ActiveTaskManager Cancellation: Instant abort on STOP', async () => {
    // Start task in background
    const taskPromise = browserTaskEngine.execute('play any sad song on YouTube')
    
    // Wait 500ms then issue STOP command to ActiveTaskManager
    await new Promise((r) => setTimeout(r, 500))
    const stoppedCount = activeTaskManager.stopAllKreoAutomation('User voice command: STOP')
    expect(stoppedCount).toBeGreaterThanOrEqual(1)

    const result = await taskPromise
    console.log('[E2E TEST 4 CANCEL RESULT]:', result.message, result.failureReason)
    expect(result.success).toBe(false)
    expect(result.failureReason).toBe('CANCELLED')
  }, 30000)
})
