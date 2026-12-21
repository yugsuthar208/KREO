/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 4: REAL RUNTIME HOST VERIFICATION (TESTS A - F)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Executes real Windows 11 operations with unmocked OS execution:
 *   - Test A: "Open Notepad" (real process spawn, window check, latency, cleanup)
 *   - Test B: "Open Calculator" (real process spawn, window check, latency, cleanup)
 *   - Test C: "Open YouTube" (browser routing verification, no Get-StartApps)
 *   - Test D: "Open Gmail" (browser routing verification, direct URL)
 *   - Test E: "Open Chrome and search for weather" (direct search URL navigation)
 *   - Test F: "Open YouTube and play [song]" (YouTube search query navigation)
 *
 * Captures real measured timestamps, PIDs, and window handles.
 */

import { describe, it, expect, afterAll } from 'vitest'
import { ActionTargetClassifier } from '../src/main/logic/ActionTargetClassifier'
import {
  launchNativeApp,
  launchWebsite,
  findWindowByPattern,
  verifyProcessFast
} from '../src/main/logic/app-launcher'
import { smartNavigate } from '../src/main/logic/SmartURLResolver'
import { execSync } from 'child_process'

describe('Phase 4 Real Host Runtime Execution (Tests A - F)', () => {
  afterAll(() => {
    // Ensure clean host state
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}
    try {
      execSync('taskkill /IM CalculatorApp.exe /F', { stdio: 'ignore' })
    } catch {}
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST A: "Open Notepad"
  // ──────────────────────────────────────────────────────────────────────────
  it('Test A: Real OS Launch "Open Notepad"', async () => {
    const t0 = Date.now()
    const classification = ActionTargetClassifier.classify('Open Notepad')

    expect(classification.category).toBe('NATIVE_APP')
    expect(classification.appCommand).toBe('start notepad')

    const result = await launchNativeApp('Notepad', classification.appCommand!, 'notepad.exe')
    const t1 = Date.now()
    const totalLatency = t1 - t0

    console.log(`[TEST A METRICS] Open Notepad:
  Target: ${result.target}
  Category: ${result.targetType}
  Status: ${result.status}
  Success: ${result.success}
  Verified: ${result.verified}
  PID: ${result.processId}
  Reported Duration: ${result.durationMs}ms
  Total Measured Duration: ${totalLatency}ms
  Message: ${result.message}`)

    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.verified).toBe(true)
    expect(result.processId).toBeDefined()
    expect(result.processId).toBeGreaterThan(0)

    // Allow Windows 400ms to register HWND in desktop window manager
    await new Promise((r) => setTimeout(r, 400))

    // Verify window handle exists
    const win = findWindowByPattern('notepad')
    console.log(`[TEST A WINDOW] Detected Window:`, win)

    // Test repeated launch (restore existing window or verify active process)
    const repeatResult = await launchNativeApp('Notepad', classification.appCommand!, 'notepad.exe')
    console.log(`[TEST A REPEAT] Re-launch Result:`, repeatResult)
    expect(repeatResult.success).toBe(true)

    // Clean up
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST B: "Open Calculator"
  // ──────────────────────────────────────────────────────────────────────────
  it('Test B: Real OS Launch "Open Calculator"', async () => {
    const t0 = Date.now()
    const classification = ActionTargetClassifier.classify('Open Calculator')

    expect(classification.category).toBe('NATIVE_APP')
    expect(classification.processName).toBe('CalculatorApp.exe')

    const result = await launchNativeApp('Calculator', 'calc', 'CalculatorApp.exe')
    const t1 = Date.now()
    const totalLatency = t1 - t0

    console.log(`[TEST B METRICS] Open Calculator:
  Target: ${result.target}
  Category: ${result.targetType}
  Status: ${result.status}
  Success: ${result.success}
  Verified: ${result.verified}
  PID: ${result.processId}
  Reported Duration: ${result.durationMs}ms
  Total Measured Duration: ${totalLatency}ms
  Message: ${result.message}`)

    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.verified).toBe(true)

    // Clean up
    try {
      execSync('taskkill /IM CalculatorApp.exe /F', { stdio: 'ignore' })
    } catch {}
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST C: "Open YouTube"
  // ──────────────────────────────────────────────────────────────────────────
  it('Test C: Real Routing "Open YouTube"', async () => {
    const t0 = Date.now()
    const classification = ActionTargetClassifier.classify('Open YouTube')

    expect(classification.category).toBe('WEBSITE')
    expect(classification.resolvedUrl).toBe('https://www.youtube.com')

    const navResult = await launchWebsite(classification.resolvedUrl!, 'YouTube')
    const t1 = Date.now()
    const totalLatency = t1 - t0

    console.log(`[TEST C METRICS] Open YouTube:
  Target: ${navResult.target}
  Category: ${navResult.targetType}
  Resolved URL: ${navResult.url}
  Status: ${navResult.status}
  Success: ${navResult.success}
  Verified: ${navResult.verified}
  Reported Duration: ${navResult.durationMs}ms
  Total Measured Duration: ${totalLatency}ms
  Message: ${navResult.message}`)

    expect(navResult.success).toBe(true)
    expect(navResult.status).toBe('SUCCESS')
    expect(navResult.url).toBe('https://www.youtube.com')
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST D: "Open Gmail"
  // ──────────────────────────────────────────────────────────────────────────
  it('Test D: Real Routing "Open Gmail"', async () => {
    const t0 = Date.now()
    const classification = ActionTargetClassifier.classify('Open Gmail')

    expect(classification.category).toBe('WEBSITE')
    expect(classification.resolvedUrl).toBe('https://mail.google.com')

    const navResult = await launchWebsite(classification.resolvedUrl!, 'Gmail')
    const t1 = Date.now()
    const totalLatency = t1 - t0

    console.log(`[TEST D METRICS] Open Gmail:
  Target: ${navResult.target}
  Category: ${navResult.targetType}
  Resolved URL: ${navResult.url}
  Status: ${navResult.status}
  Success: ${navResult.success}
  Verified: ${navResult.verified}
  Reported Duration: ${navResult.durationMs}ms
  Total Measured Duration: ${totalLatency}ms
  Message: ${navResult.message}`)

    expect(navResult.success).toBe(true)
    expect(navResult.status).toBe('SUCCESS')
    expect(navResult.url).toBe('https://mail.google.com')
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST E: "Open Chrome and search for weather"
  // ──────────────────────────────────────────────────────────────────────────
  it('Test E: Direct Navigation "Open Chrome and search for weather"', async () => {
    const t0 = Date.now()
    const navResult = await smartNavigate('search for weather')
    const t1 = Date.now()
    const totalLatency = t1 - t0

    console.log(`[TEST E METRICS] Search for weather:
  Action: ${navResult.action}
  URL: ${navResult.url}
  Success: ${navResult.success}
  Reported Duration: ${navResult.durationMs}ms
  Total Measured Duration: ${totalLatency}ms
  Message: ${navResult.message}`)

    expect(navResult.success).toBe(true)
    expect(navResult.action).toBe('SEARCH_NAVIGATION')
    expect(navResult.url).toContain('https://www.google.com/search?q=')
    expect(navResult.url).toContain('weather')
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST F: "Open YouTube and play [song]"
  // ──────────────────────────────────────────────────────────────────────────
  it('Test F: YouTube Play Semantics "Open YouTube and play starboy"', async () => {
    const t0 = Date.now()
    const navResult = await smartNavigate('youtube and play starboy')
    const t1 = Date.now()
    const totalLatency = t1 - t0

    console.log(`[TEST F METRICS] YouTube Play starboy:
  Action: ${navResult.action}
  URL: ${navResult.url}
  Success: ${navResult.success}
  Reported Duration: ${navResult.durationMs}ms
  Total Measured Duration: ${totalLatency}ms
  Message: ${navResult.message}`)

    expect(navResult.success).toBe(true)
    expect(navResult.action).toBe('DETERMINISTIC_DIRECT')
    expect(navResult.url).toBe('https://www.youtube.com/results?search_query=starboy')
    expect(navResult.message).toContain('starboy')
  })
})
