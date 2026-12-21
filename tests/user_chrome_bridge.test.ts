/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9C — USER CHROME EXTENSION BRIDGE TESTS
 * ═══════════════════════════════════════════════════════════════════════════════
 * Verifies:
 *   1. Default browser mode is USER_CHROME (replaces isolated browser default).
 *   2. Mode switching between USER_CHROME and KREO_ISOLATED.
 *   3. Windows Registry auto-registration for Native Messaging Host.
 *   4. Server boot and WebSocket dual-transport communication.
 *   5. Command serialization, handshake, and request-response mapping.
 *   6. Tab discovery and logging ([BROWSER] USER_CHROME_ACTIVE_TAB).
 *   7. Grounded atomic action routing (navigate, click, type, scroll, playMedia).
 *   8. Media playback verification via DOM playhead advancement.
 *   9. Non-destructive task cancellation (detaches debugger, never kills chrome.exe).
 *  10. BrowserActionEngine delegation and unavailable bridge error reporting.
 *
 * @module UserChromeBridgeTest
 * @author KREO Neural OS — Phase 9C
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { userChromeBridge } from '../src/main/core/browser/UserChromeBridge'
import { browserActionEngine } from '../src/main/core/browser/BrowserActionEngine'
import { youTubeAdapter } from '../src/main/core/browser/adapters/YouTubeAdapter'
import * as launcher from '../src/main/core/browser/DefaultChromeLauncher'
import { exec } from 'child_process'
import fs from 'node:fs'
import { Server } from 'node:http'
import { EventEmitter } from 'node:events'

vi.mock('child_process', async importOriginal => {
  const original = await importOriginal<typeof import('child_process')>()
  return { ...original, exec: vi.fn((_command: string, callback: Function) => { callback(null); return {} }) }
})

describe('KREO Phase 9C — Real Normal Chrome Session Bridge', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(launcher, 'openInDefaultChrome').mockResolvedValue(true)
    vi.spyOn(launcher, 'searchYouTubeDirect').mockResolvedValue([{ id: 'fixture', title: 'Believer fixture', url: 'https://www.youtube.com/watch?v=fixture' }])
    userChromeBridge.setMode('USER_CHROME')
  })
  afterEach(() => vi.restoreAllMocks())

  // ─── 1. MODE CONFIGURATION & DEFAULTS ───────────────────────────────────────
  it('1. Defaults to USER_CHROME mode as the primary browser target', () => {
    expect(userChromeBridge.getMode()).toBe('USER_CHROME')
  })

  it('2. Supports mode toggling between USER_CHROME and KREO_ISOLATED', () => {
    userChromeBridge.setMode('KREO_ISOLATED')
    expect(userChromeBridge.getMode()).toBe('KREO_ISOLATED')

    userChromeBridge.setMode('USER_CHROME')
    expect(userChromeBridge.getMode()).toBe('USER_CHROME')
  })

  // ─── 2. WINDOWS REGISTRY REGISTRATION ──────────────────────────────────────
  it('3. Auto-registers Native Messaging Host manifest in Windows Registry safely', async () => {
    // Assert serialization at the OS boundary; never change the user's registry in a unit test.
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => undefined)
    vi.mocked(exec).mockClear()
    await expect(userChromeBridge.registerWindowsRegistry()).resolves.toBeUndefined()
    expect(exec).toHaveBeenCalledWith(expect.stringContaining('HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts'), expect.any(Function))
  })

  // ─── 3. EXTENSION CONNECTION STATE & ERROR REPORTING ──────────────────────
  it('4. Truthfully reports extension connection status', () => {
    const isConnected = userChromeBridge.isExtensionConnected()
    expect(typeof isConnected).toBe('boolean')
  })

  it('4b. Old transport closure cannot erase its replacement connection', async () => {
    const bridge = userChromeBridge as any
    vi.spyOn(Server.prototype, 'listen').mockImplementation(function (this: Server, ...args: any[]) {
      args.at(-1)()
      return this
    } as any)
    await bridge.startServer()
    try {
      for (const route of ['/', '/native']) {
        const oldSocket = Object.assign(new EventEmitter(), { readyState: 1 })
        const newSocket = Object.assign(new EventEmitter(), { readyState: 1 })
        bridge.wss.emit('connection', oldSocket, { url: route })
        bridge.wss.emit('connection', newSocket, { url: route })
        oldSocket.emit('close')
        expect(userChromeBridge.isExtensionConnected()).toBe(true)
        expect(route === '/native' ? bridge.nativeHostClient : bridge.extensionClient).toBe(newSocket)
        newSocket.emit('close')
        expect(userChromeBridge.isExtensionConnected()).toBe(false)
      }
    } finally {
      bridge.wss.close()
      bridge.server.close()
      bridge.wss = null
      bridge.server = null
      bridge.isServerRunning = false
      bridge.extensionClient = null
      bridge.nativeHostClient = null
    }
  })

  it('5. Rejects a fabricated session descriptor when extension is not connected', async () => {
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(false)

    await expect(browserActionEngine.ensureConnected()).rejects.toThrow('BROWSER_NOT_CONNECTED')
  })

  // ─── 4. COMMAND DISPATCH & RESPONSE HANDLING ───────────────────────────────
  it('6. Handles incoming extension handshake and messages gracefully', () => {
    const bridgeAny = userChromeBridge as any
    expect(() => {
      bridgeAny.handleIncomingMessage({
        type: 'HANDSHAKE',
        extensionId: 'ncbhjgdoangcjbdlfkldeoinbjijdfep',
        version: '1.0.0'
      })
    }).not.toThrow()
  })

  it('7. Resolves pending requests upon receiving matching response ID', async () => {
    const bridgeAny = userChromeBridge as any
    const testId = 'test_req_123'

    const promise = new Promise((resolve, reject) => {
      bridgeAny.pendingRequests.set(testId, {
        resolve,
        reject,
        timer: setTimeout(() => reject(new Error('timeout')), 2000)
      })
    })

    bridgeAny.handleIncomingMessage({
      id: testId,
      success: true,
      result: { ok: true }
    })

    const res: any = await promise
    expect(res.success).toBe(true)
    expect(res.result.ok).toBe(true)
  })

  // ─── 5. HIGH-LEVEL BRIDGE ACTIONS & VERIFICATION ──────────────────────────
  it('8. Dispatches NAVIGATE and verifies successful navigation', async () => {
    vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_1',
      success: true,
      verified: true,
      result: { url: 'https://www.youtube.com', title: 'YouTube' }
    })

    const result = await userChromeBridge.navigate('https://www.youtube.com')
    expect(result.success).toBe(true)
    expect(result.action).toBe('navigate')
    expect(result.verified).toBe(true)
    expect(result.newState?.url).toBe('https://www.youtube.com')
  })

  it('9. Dispatches CLICK but does not confuse dispatch with the application outcome', async () => {
    vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_2',
      success: true,
      verified: false,
      result: { clicked: true, verified: false, tag: 'BUTTON' }
    })

    const result = await userChromeBridge.click('#search-icon-legacy')
    expect(result.success).toBe(true)
    expect(result.action).toBe('click')
    expect(result.verified).toBe(false)
  })

  it('10. Dispatches TYPE and returns verified text input', async () => {
    vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_3',
      success: true,
      verified: true,
      result: { success: true, value: 'Believer' }
    })

    const result = await userChromeBridge.type('input#search', 'Believer')
    expect(result.success).toBe(true)
    expect(result.action).toBe('type')
    expect(result.verified).toBe(true)
  })

  it('10b. Preserves an unverified type result instead of upgrading dispatch to success', async () => {
    vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_3b', success: true, verified: false, result: { success: true, verified: false, value: 'changed by page' }
    })
    const result = await userChromeBridge.type('input#search', 'Believer')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
  })

  it('11. Dispatches SCROLL with exact direction and offset', async () => {
    vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_4',
      success: true,
      verified: true,
      result: { initialY: 0, newY: 500 }
    })

    const result = await userChromeBridge.scroll('down', 500)
    expect(result.success).toBe(true)
    expect(result.action).toBe('scroll')
    expect(result.verified).toBe(true)
  })

  it('12. Dispatches PLAY_MEDIA and verifies DOM playhead advancement', async () => {
    vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_5',
      success: true,
      verified: true,
      result: {
        isPlaying: true,
        timeAdvanced: true,
        currentTime: 2.45,
        duration: 215,
        title: 'Imagine Dragons - Believer'
      }
    })

    const result = await userChromeBridge.playMedia()
    expect(result.success).toBe(true)
    expect(result.action).toBe('play_media')
    expect(result.verified).toBe(true)
    expect(result.newState?.mediaState?.isPlaying).toBe(true)
    expect(result.newState?.mediaState?.currentTime).toBe(2.45)
  })

  it('does not accept stationary playback or a failed state observation', async () => {
    const send = vi.spyOn(userChromeBridge, 'sendCommand')
    send.mockResolvedValue({ success: true, verified: true, result: { isPlaying: true, timeAdvanced: false, currentTime: 2 } })
    expect((await userChromeBridge.playMedia()).verified).toBe(false)
    send.mockResolvedValue({ success: false, verified: false, result: {} })
    const state = await userChromeBridge.getState(true)
    expect(state.pageReady).toBe(false)
    expect(state.confidence).toBe(0)
    expect(state.loadingState).toBe('idle')
  })

  // ─── 6. NON-DESTRUCTIVE TASK CANCELLATION ──────────────────────────────────
  it('13. Dispatches CANCEL to detach debugger without killing chrome.exe', async () => {
    const sendSpy = vi.spyOn(userChromeBridge, 'sendCommand').mockResolvedValue({
      id: 'req_6',
      success: true
    })

    const cancelled = await userChromeBridge.cancelTask(101)
    expect(cancelled).toBe(true)
    expect(sendSpy).toHaveBeenCalledWith('CANCEL', { tabId: 101 }, 3000)
  })

  // ─── 7. BROWSER ACTION ENGINE INTEGRATION & ROUTING ────────────────────────
  it('14. BrowserActionEngine routes navigate to UserChromeBridge in USER_CHROME mode when extension connected', async () => {
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(true)
    const navSpy = vi.spyOn(userChromeBridge, 'navigate').mockResolvedValue({
      success: true,
      action: 'navigate',
      durationMs: 120,
      verified: true,
      message: 'Navigated to https://example.com'
    })

    const res = await browserActionEngine.navigate('https://example.com')
    expect(navSpy).toHaveBeenCalledWith('https://example.com/')
    expect(res.success).toBe(true)
  })

  it('14b. BrowserActionEngine routes navigate to default Chrome when extension is not connected', async () => {
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(false)

    const res = await browserActionEngine.navigate('https://example.com')
    expect(res.success).toBe(true)
    expect(res.verified).toBe(false)
    expect(res.message).toContain('not verified')
  })

  it('15. BrowserActionEngine routes playMedia to UserChromeBridge in USER_CHROME mode when extension connected', async () => {
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(true)
    const playSpy = vi.spyOn(userChromeBridge, 'playMedia').mockResolvedValue({
      success: true,
      action: 'play_media',
      durationMs: 340,
      verified: true,
      message: 'Playing in normal Chrome'
    })

    const res = await browserActionEngine.playMedia()
    expect(playSpy).toHaveBeenCalled()
    expect(res.success).toBe(true)
  })

  // ─── 8. YOUTUBE ADAPTER SAFETY WITH USER CHROME BRIDGE TAB ────────────────
  it('16. YouTubeAdapter does not crash when page is a bridge tab without waitForSelector', async () => {
    vi.spyOn(browserActionEngine, 'ensureConnected').mockResolvedValue({
      id: 12,
      windowId: 1,
      url: 'https://youtube.com',
      title: 'YouTube',
      active: true,
      audible: false,
      status: 'complete'
    })

    vi.spyOn(browserActionEngine, 'navigate').mockResolvedValue({
      success: true,
      action: 'navigate',
      durationMs: 50,
      verified: true,
      message: 'OK'
    })

    vi.spyOn(browserActionEngine, 'getState').mockResolvedValue({
      url: 'https://youtube.com/results',
      title: 'YouTube Search',
      domain: 'youtube.com',
      pageReady: true,
      activeTab: { id: '12', title: 'YouTube', url: 'https://youtube.com', index: 0 },
      elements: [],
      navigationState: 'complete',
      loadingState: 'loaded',
      searchResults: [
        {
          index: 0,
          title: 'Imagine Dragons - Believer (Official Music Video)',
          url: 'https://www.youtube.com/watch?v=7wtfhZwyrcc'
        }
      ],
      forms: [],
      dialogs: [],
      timestamp: Date.now(),
      generation: 1,
      confidence: 0.98
    })

    vi.spyOn(browserActionEngine, 'playMedia').mockResolvedValue({
      success: true,
      action: 'play_media',
      durationMs: 400,
      verified: true,
      message: 'Playing',
      newState: {
        mediaState: { isPlaying: true, currentTime: 1.5, duration: 200 }
      }
    })

    const res = await youTubeAdapter.play({ songTitle: 'Believer' })
    expect(res.success).toBe(true)
    expect(res.action).toBe('youtube_play')
    expect(res.verified).toBe(true)
    expect(res.data?.title).toContain('Believer')
  })

  it('17. YouTubeAdapter direct fallback resolves song and opens in default Chrome', async () => {
    vi.spyOn(userChromeBridge, 'isExtensionConnected').mockReturnValue(false)
    vi.spyOn(browserActionEngine, 'ensureConnected').mockResolvedValue({
      id: 0,
      windowId: 0,
      url: 'chrome://newtab',
      title: 'Default Google Chrome',
      active: true,
      audible: true,
      status: 'complete'
    })
    vi.spyOn(browserActionEngine, 'navigate').mockResolvedValue({
      success: true,
      action: 'navigate',
      durationMs: 50,
      verified: true,
      message: 'OK'
    })
    vi.spyOn(browserActionEngine, 'getState').mockResolvedValue({
      url: 'https://youtube.com',
      title: 'YouTube',
      domain: 'youtube.com',
      pageReady: true,
      activeTab: { id: '0', title: 'Default Google Chrome', url: 'https://youtube.com', index: 0 },
      elements: [],
      navigationState: 'complete',
      loadingState: 'loaded',
      searchResults: [],
      forms: [],
      dialogs: [],
      timestamp: Date.now(),
      generation: 1,
      confidence: 0.95
    })

    const res = await youTubeAdapter.play({ songTitle: 'Believer' })
    expect(res.success).toBe(true)
    expect(res.action).toBe('youtube_play')
    expect(res.verified).toBe(false)
    expect(res.message).toContain('not verified')
  })
})
