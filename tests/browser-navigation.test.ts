import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizeWebUrl, resolveNavigationUrl } from '../src/main/core/browser/BrowserNavigation'
import { browserActionEngine } from '../src/main/core/browser/BrowserActionEngine'
import { userChromeBridge } from '../src/main/core/browser/UserChromeBridge'
import { browserTaskEngine } from '../src/main/core/browser/BrowserTaskEngine'
import { googleAdapter } from '../src/main/core/browser/adapters/GoogleAdapter'

afterEach(() => vi.restoreAllMocks())
describe('spoken website destinations', () => {
  it.each(['Open Jio Hotstar website', 'open hotstar', 'visit JioHotstar website'])('resolves %s to the official destination', input => {
    expect(resolveNavigationUrl(input)).toBe('https://www.hotstar.com/in')
  })
  it('preserves URL path/query case and supports a bare domain', () => {
    expect(normalizeWebUrl('example.com/Case?q=AbC')).toBe('https://example.com/Case?q=AbC')
    expect(normalizeWebUrl('http://127.0.0.1:1234/')).toBe('http://127.0.0.1:1234/')
    expect(resolveNavigationUrl('Please open http://127.0.0.1:1234/Case')).toBe('http://127.0.0.1:1234/Case')
    expect(resolveNavigationUrl('open example.com/Case?q=AbC')).toBe('https://example.com/Case?q=AbC')
  })
  it.each([['open github website', 'https://github.com/'], ['visit wikipedia website', 'https://wikipedia.org/'], ['open youtube website', 'https://youtube.com/']])('resolves generic known-site commands: %s', (input, url) => {
    expect(resolveNavigationUrl(input)).toBe(url)
  })
  it.each(['Open unknown website', 'chrome-extension://fixture/path', 'file:///fixture', '//example.com', 'javascript:alert(1)', 'https://name:password@example.com'])('rejects %s', input => {
    expect(() => normalizeWebUrl(input)).toThrow()
  })
  it('resolves before extension dispatch and rejects unknown commands without dispatch', async () => {
    vi.spyOn(userChromeBridge, 'getMode').mockReturnValue('USER_CHROME')
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(true)
    const dispatch = vi.spyOn(userChromeBridge, 'navigate').mockResolvedValue({ success: true, verified: false, action: 'navigate', durationMs: 0 })
    await browserActionEngine.navigate('Open Jio Hotstar website')
    expect(dispatch).toHaveBeenCalledWith('https://www.hotstar.com/in')
    dispatch.mockClear()
    const result = await browserActionEngine.navigate('Open unknown website')
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(dispatch).not.toHaveBeenCalled()
  })
  it('uses discovery for an unfamiliar spoken website instead of navigating the utterance', async () => {
    const search = vi.spyOn(googleAdapter, 'execute').mockResolvedValue({ success: false, verified: false, action: 'google_search', durationMs: 0, message: 'Fixture search unavailable' })
    const navigation = vi.spyOn(browserActionEngine, 'navigate')
    const result = await browserTaskEngine.execute('open unfamiliar streaming website')
    expect(search).toHaveBeenCalledWith({ query: 'open unfamiliar streaming website', showOptionsOnly: true })
    expect(navigation).not.toHaveBeenCalled()
    expect(result.verified).toBe(false)
  })
})
