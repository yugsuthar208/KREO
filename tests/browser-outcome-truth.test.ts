import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserActionEngine } from '../src/main/core/browser/BrowserActionEngine'
import { userChromeBridge } from '../src/main/core/browser/UserChromeBridge'
import * as launcher from '../src/main/core/browser/DefaultChromeLauncher'

describe('browser disconnected outcome truth', () => {
  beforeEach(() => {
    vi.spyOn(userChromeBridge, 'getMode').mockReturnValue('USER_CHROME')
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(false)
  })
  afterEach(() => vi.restoreAllMocks())

  it('does not invent a loaded page while disconnected', async () => {
    await expect(browserActionEngine.getState(true)).rejects.toThrow('BROWSER_NOT_CONNECTED')
  })

  it('does not treat browser launch acceptance as navigation verification', async () => {
    vi.spyOn(launcher, 'openInDefaultChrome').mockResolvedValue(true)
    const result = await browserActionEngine.navigate('https://example.com')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    await expect(browserActionEngine.getState(true)).rejects.toThrow('BROWSER_NOT_CONNECTED')
  })

  it('does not invent media playback without a connected provider', async () => {
    const result = await browserActionEngine.playMedia()
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.failureReason).toBe('BROWSER_NOT_CONNECTED')
  })
})
