/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 4 TEST SUITE: DESKTOP + BROWSER ACTION RELIABILITY
 * ═══════════════════════════════════════════════════════════════════════════════
 * Verifies the 15 required action reliability scenarios:
 *   1. Notepad classification (NATIVE_APP)
 *   2. Calculator classification (NATIVE_APP)
 *   3. Chrome classification (NATIVE_APP)
 *   4. YouTube classification (WEBSITE)
 *   5. Gmail classification (WEBSITE)
 *   6. Deterministic known URL resolution
 *   7. Unknown site resolution
 *   8. Browser search resolution
 *   9. App launch failure handling
 *  10. Browser navigation failure handling
 *  11. Window activation (focus-window)
 *  12. Repeated launch (window focus/restore)
 *  13. Multi-step browser command (YouTube play)
 *  14. Verification timeout handling
 *  15. Invalid / empty target handling
 *
 * @module Phase4ActionReliabilityTests
 * @author KREO Neural OS - Phase 4
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ActionTargetClassifier } from '../src/main/logic/ActionTargetClassifier'
import {
  findWindowByPattern,
  launchWebsite,
  launchNativeApp,
  setCommandRunnerForTesting
} from '../src/main/logic/app-launcher'
import { smartNavigate } from '../src/main/logic/SmartURLResolver'
import { shell } from 'electron'
import { windowManager } from 'node-window-manager'

describe('Phase 4: Desktop + Browser Action Reliability', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    setCommandRunnerForTesting(null)
  })

  afterEach(() => {
    setCommandRunnerForTesting(null)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 1: Notepad classification (NATIVE_APP)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('1. Correctly classifies "notepad" and "open notepad" as NATIVE_APP', () => {
    const res1 = ActionTargetClassifier.classify('notepad')
    expect(res1.category).toBe('NATIVE_APP')
    expect(res1.normalizedName).toBe('notepad')
    expect(res1.appCommand).toBe('start notepad')
    expect(res1.processName).toBe('notepad.exe')
    expect(res1.confidence).toBeGreaterThan(0.9)

    const res2 = ActionTargetClassifier.classify('open notepad')
    expect(res2.category).toBe('NATIVE_APP')
    expect(res2.normalizedName).toBe('notepad')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 2: Calculator classification (NATIVE_APP)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('2. Correctly classifies "calculator" and "calc" as NATIVE_APP', () => {
    const res1 = ActionTargetClassifier.classify('calculator')
    expect(res1.category).toBe('NATIVE_APP')
    expect(res1.normalizedName).toBe('calculator')
    expect(res1.processName).toBe('CalculatorApp.exe')

    const res2 = ActionTargetClassifier.classify('launch calc')
    expect(res2.category).toBe('NATIVE_APP')
    expect(res2.processName).toBe('CalculatorApp.exe')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 3: Chrome classification (NATIVE_APP)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('3. Correctly classifies "chrome" and "google chrome" as NATIVE_APP', () => {
    const res1 = ActionTargetClassifier.classify('chrome')
    expect(res1.category).toBe('NATIVE_APP')
    expect(res1.processName).toBe('chrome.exe')

    const res2 = ActionTargetClassifier.classify('open google chrome')
    expect(res2.category).toBe('NATIVE_APP')
    expect(res2.processName).toBe('chrome.exe')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 4: YouTube classification (WEBSITE)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('4. Correctly classifies "youtube" as WEBSITE with direct URL (never NATIVE_APP)', () => {
    const res1 = ActionTargetClassifier.classify('youtube')
    expect(res1.category).toBe('WEBSITE')
    expect(res1.resolvedUrl).toBe('https://www.youtube.com')
    expect(res1.confidence).toBe(1.0)

    const res2 = ActionTargetClassifier.classify('open youtube')
    expect(res2.category).toBe('WEBSITE')
    expect(res2.resolvedUrl).toBe('https://www.youtube.com')

    const res3 = ActionTargetClassifier.classify('you tube')
    expect(res3.category).toBe('WEBSITE')
    expect(res3.resolvedUrl).toBe('https://www.youtube.com')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 5: Gmail classification (WEBSITE)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('5. Correctly classifies "gmail" and "google mail" as WEBSITE', () => {
    const res1 = ActionTargetClassifier.classify('gmail')
    expect(res1.category).toBe('WEBSITE')
    expect(res1.resolvedUrl).toBe('https://mail.google.com')

    const res2 = ActionTargetClassifier.classify('launch google mail')
    expect(res2.category).toBe('WEBSITE')
    expect(res2.resolvedUrl).toBe('https://mail.google.com')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 6: Deterministic known URL resolution
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('6. Deterministically resolves top sites and explicit URLs without web scraping', () => {
    const github = ActionTargetClassifier.classify('github')
    expect(github.category).toBe('WEBSITE')
    expect(github.resolvedUrl).toBe('https://github.com')

    const x = ActionTargetClassifier.classify('twitter')
    expect(x.category).toBe('WEBSITE')
    expect(x.resolvedUrl).toBe('https://x.com')

    const explicit = ActionTargetClassifier.classify('https://news.ycombinator.com')
    expect(explicit.category).toBe('WEBSITE')
    expect(explicit.resolvedUrl).toBe('https://news.ycombinator.com')

    const fqdn = ActionTargetClassifier.classify('docs.anthropic.com')
    expect(fqdn.category).toBe('WEBSITE')
    expect(fqdn.resolvedUrl).toBe('https://docs.anthropic.com')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 7: Unknown site resolution
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('7. Handles unknown query without crashing, falling back to UNKNOWN or organic discovery', () => {
    const res = ActionTargetClassifier.classify('arbitrary_unknown_target_xyz_123')
    expect(res.category).toBe('UNKNOWN')
    expect(res.confidence).toBeLessThan(0.5)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 8: Browser search resolution
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('8. Correctly classifies search requests as BROWSER_SEARCH with encoded query URL', () => {
    const res1 = ActionTargetClassifier.classify('search for weather in Tokyo')
    expect(res1.category).toBe('BROWSER_SEARCH')
    expect(res1.searchQuery).toBe('weather in Tokyo')
    expect(res1.resolvedUrl).toContain('q=weather%20in%20Tokyo')

    const res2 = ActionTargetClassifier.classify('google quantum computing')
    expect(res2.category).toBe('BROWSER_SEARCH')
    expect(res2.searchQuery).toBe('quantum computing')
    expect(res2.resolvedUrl).toContain('q=quantum%20computing')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 9: App launch failure handling
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('9. Returns structured failure with FAILED status when app cannot be launched', async () => {
    setCommandRunnerForTesting((_cmd: string, cb?: (err: any, stdout: string, stderr: string) => void) => {
      if (cb) cb(new Error('Command failed: 127'), '', 'Not recognized')
    })

    const res = await launchNativeApp('nonexistent_game_999', 'invalid_cmd_xyz', 'invalid.exe')
    expect(res.success).toBe(false)
    expect(res.status).toBe('FAILED')
    expect(res.targetType).toBe('NATIVE_APP')
    expect(res.verified).toBe(false)
    expect(res.error).toBeDefined()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 10: Browser navigation failure handling
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('10. Returns structured failure with FAILED status when website opening throws', async () => {
    setCommandRunnerForTesting((_cmd: string, cb?: (err: any, stdout: string, stderr: string) => void) => {
      if (cb) cb(null, 'INFO: No tasks running', '')
    })
    vi.mocked(shell.openExternal).mockRejectedValueOnce(new Error('Browser blocked or missing'))

    const res = await launchWebsite('https://malformed-or-blocked.org', 'Blocked Site')
    expect(res.success).toBe(false)
    expect(res.status).toBe('FAILED')
    expect(res.targetType).toBe('WEBSITE')
    expect(res.verified).toBe(false)
    expect(res.error).toContain('Failed to open website')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 11: Window activation (focus-window)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('11. Finds and activates matching window by title or process path pattern', () => {
    const mockWindow = {
      isWindow: () => true,
      isVisible: () => true,
      getTitle: () => 'Untitled - Notepad',
      path: 'C:\\Windows\\notepad.exe',
      processId: 4321,
      restore: vi.fn(),
      bringToTop: vi.fn()
    }

    vi.spyOn(windowManager, 'getWindows').mockReturnValue([mockWindow as any])

    const found = findWindowByPattern('notepad')
    expect(found).not.toBeNull()
    expect(found?.pid).toBe(4321)
    expect(found?.title).toBe('Untitled - Notepad')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 12: Repeated launch (window focus/restore)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('12. Restores and brings active window to top instead of launching second instance', async () => {
    const restoreMock = vi.fn()
    const bringToTopMock = vi.fn()

    const mockWindow = {
      isWindow: () => true,
      isVisible: () => true,
      getTitle: () => 'Calculator',
      path: 'C:\\Program Files\\WindowsApps\\CalculatorApp.exe',
      processId: 7890,
      restore: restoreMock,
      bringToTop: bringToTopMock
    }

    vi.spyOn(windowManager, 'getWindows').mockReturnValue([mockWindow as any])

    let launchedCommand = false
    setCommandRunnerForTesting((cmd: string) => {
      if (cmd === 'calc') launchedCommand = true
    })

    const res = await launchNativeApp('calculator', 'calc', 'CalculatorApp.exe')

    expect(res.success).toBe(true)
    expect(res.status).toBe('SUCCESS')
    expect(res.processId).toBe(7890)
    expect(res.message).toContain('Switched to active calculator window')
    expect(restoreMock).toHaveBeenCalled()
    expect(bringToTopMock).toHaveBeenCalled()
    expect(launchedCommand).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 13: Multi-step browser command (YouTube play)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('13. Correctly handles YouTube play semantics via smartNavigate', async () => {
    setCommandRunnerForTesting((_cmd: string, cb?: (err: any, stdout: string, stderr: string) => void) => {
      if (cb) cb(null, '"chrome.exe","1122","Console","1","50000 K"', '')
    })

    const res = await smartNavigate('youtube and play bohemian rhapsody')
    expect(res.success).toBe(true)
    expect(res.action).toBe('DETERMINISTIC_DIRECT')
    expect(res.url).toContain('https://www.youtube.com/results?search_query=')
    expect(res.url).toContain('bohemian')
    expect(res.message).toContain('bohemian rhapsody')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 14: Verification timeout handling
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('14. Returns TIMEOUT when process is spawned but fails to show window/process in time', async () => {
    // Window manager sees no windows
    vi.spyOn(windowManager, 'getWindows').mockReturnValue([])

    // Command runner succeeds in spawning, but tasklist returns empty (app crashed or hung)
    setCommandRunnerForTesting((cmd: string, cb?: (err: any, stdout: string, stderr: string) => void) => {
      if (cb) {
        if (cmd.startsWith('tasklist')) {
          cb(null, 'INFO: No tasks are running which match the specified criteria.', '')
        } else {
          cb(null, '', '')
        }
      }
    })

    const res = await launchNativeApp('ghost_app', 'ghost_app.exe', 'ghost_app.exe')
    expect(res.success).toBe(false)
    expect(res.status).toBe('TIMEOUT')
    expect(res.verified).toBe(false)
    expect(res.error).toContain('verification timed out')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 15: Invalid / empty target handling
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('15. Handles empty, null, or whitespace target gracefully', () => {
    const res1 = ActionTargetClassifier.classify('')
    expect(res1.category).toBe('UNKNOWN')
    expect(res1.confidence).toBe(0)

    const res2 = ActionTargetClassifier.classify('   ')
    expect(res2.category).toBe('UNKNOWN')

    const res3 = ActionTargetClassifier.classify(null as any)
    expect(res3.category).toBe('UNKNOWN')
  })
})
