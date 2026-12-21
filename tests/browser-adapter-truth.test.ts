import { afterEach, describe, expect, it, vi } from 'vitest'
import axios from 'axios'
import { googleAdapter } from '../src/main/core/browser/adapters/GoogleAdapter'
import { youTubeAdapter } from '../src/main/core/browser/adapters/YouTubeAdapter'
import { browserActionEngine } from '../src/main/core/browser/BrowserActionEngine'
import * as launcher from '../src/main/core/browser/DefaultChromeLauncher'

describe('browser adapter postcondition truth', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

  it('does not complete open-first-result when no result exists', async () => {
    vi.useFakeTimers()
    vi.spyOn(browserActionEngine, 'navigate').mockResolvedValue({ success: true, verified: true, action: 'navigate', message: '', durationMs: 0 })
    vi.spyOn(browserActionEngine, 'getState').mockResolvedValue({ url: 'https://www.google.com/search?q=fixture', searchResults: [] } as never)
    vi.spyOn(browserActionEngine, 'getActivePage').mockReturnValue(null)
    vi.spyOn(axios, 'get').mockRejectedValue(new Error('No fixture results'))
    const promise = googleAdapter.execute({ query: 'fixture-query', openFirstResult: true })
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.failureReason).toBe('ELEMENT_NOT_FOUND')
  })

  it('does not verify playback after launching a direct candidate', async () => {
    vi.useFakeTimers()
    vi.spyOn(browserActionEngine, 'ensureConnected').mockResolvedValue({})
    vi.spyOn(browserActionEngine, 'navigate').mockResolvedValue({ success: true, verified: true, action: 'navigate', message: '', durationMs: 0 })
    vi.spyOn(browserActionEngine, 'getState').mockResolvedValue({ searchResults: [] } as never)
    vi.spyOn(launcher, 'searchYouTubeDirect').mockResolvedValue([{ id: 'fixture', title: 'Fixture video', url: 'https://www.youtube.com/watch?v=fixture' }])
    vi.spyOn(launcher, 'openInDefaultChrome').mockResolvedValue(true)
    const promise = youTubeAdapter.play({ songTitle: 'Fixture video' })
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.verified).toBe(false)
    expect(result.data.currentTime).toBeUndefined()
  })

  it('propagates failed playback verification after opening a watch page', async () => {
    vi.useFakeTimers()
    vi.spyOn(browserActionEngine, 'ensureConnected').mockResolvedValue({ waitForSelector: async () => undefined })
    vi.spyOn(browserActionEngine, 'navigate').mockResolvedValue({ success: true, verified: true, action: 'navigate', message: '', durationMs: 0 })
    vi.spyOn(browserActionEngine, 'getState').mockResolvedValue({ searchResults: [{ title: 'Fixture', url: 'https://www.youtube.com/watch?v=fixture' }] } as never)
    vi.spyOn(browserActionEngine, 'playMedia').mockResolvedValue({ success: false, verified: false, action: 'play', message: 'Autoplay blocked', durationMs: 0 })
    const promise = youTubeAdapter.play({ songTitle: 'Fixture' })
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.data?.currentTime).toBeUndefined()
  })
})
