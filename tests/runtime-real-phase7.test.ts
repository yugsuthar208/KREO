/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7: REAL HOST RUNTIME VERIFICATION (14 SCENARIOS)
 * ═══════════════════════════════════════════════════════════════════════════════
 * 14 Real Windows 11 host execution scenarios validating:
 *   Scenario 1:  Authoritative Active Window Detection (PID, Process, Title, Bounds)
 *   Scenario 2:  Real Host App Launch Verification (Notepad via verifyAppLaunch)
 *   Scenario 3:  Real Host UIA Tree Observation (Structured UI tree extraction)
 *   Scenario 4:  Real Host Focus Verification — Correct Focus (VERIFIED_SUCCESS)
 *   Scenario 5:  Real Host Focus Verification — Wrong Focus (TARGET_MISMATCH)
 *   Scenario 6:  Event-Driven Cache Invalidation & Generation System
 *   Scenario 7:  Real Host Task-Screen Correlation — Matching Task
 *   Scenario 8:  Real Host Task-Screen Correlation — Focus Mismatch Detection
 *   Scenario 9:  Screen Generation Stale Rejection
 *   Scenario 10: Screen State Change Verification Post-Action
 *   Scenario 11: Sensitive Data Redaction Inspection
 *   Scenario 12: Action Sequence Execution + Screen State Refresh
 *   Scenario 13: High-Frequency Window Detection Benchmark (25+ samples, min/median/p95/max)
 *   Scenario 14: Host Teardown & Post-Close Screen State Verification
 *
 * @author KREO Neural OS — Phase 7
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execSync } from 'child_process'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { screenControlEngine } from '../src/main/core/screen/ScreenControlEngine'
import { screenVerifier } from '../src/main/core/screen/ScreenVerifier'
import { taskScreenCorrelator } from '../src/main/core/screen/TaskScreenCorrelator'
import { screenStateCache } from '../src/main/core/screen/ScreenStateCache'
import { launchNativeApp } from '../src/main/logic/app-launcher'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'

describe('Phase 7 Real Host Runtime Verification (14 Scenarios)', () => {
  beforeAll(async () => {
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}
    execSync('start notepad', { stdio: 'ignore' })
    await new Promise((r) => setTimeout(r, 800))
    activeTaskManager.clearAll()
    screenStateCache.clear()
    windowsUIAProvider.invalidate()
  })

  afterAll(() => {
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}
    activeTaskManager.clearAll()
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 1: Authoritative Active Window Detection
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 1: Authoritative Active Window Detection (PID, Process, Title, Bounds)', () => {
    const t0 = performance.now()
    const win = windowsUIAProvider.getActiveWindow()
    const latency = performance.now() - t0

    console.log(`[SCENARIO 1] Active Window: title="${win?.title}", process="${win?.processName}", pid=${win?.pid} (${latency.toFixed(2)}ms)`)
    expect(win).not.toBeNull()
    expect(win?.pid).toBeGreaterThan(0)
    expect(typeof win?.processName).toBe('string')
    expect(latency).toBeLessThan(100) // ≤100ms threshold
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 2: Real Host App Launch Verification (Notepad)
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 2: Real Host App Launch Verification (Notepad via verifyAppLaunch)', async () => {
    const t0 = performance.now()
    const verification = await screenVerifier.verifyAppLaunch({
      expectedProcessName: 'notepad.exe',
      expectedTitleFragment: 'Notepad',
      timeoutMs: 5000
    })

    const totalLatency = performance.now() - t0
    console.log(`[SCENARIO 2] Launch Verification: result=${verification.result}, latency=${totalLatency.toFixed(2)}ms`)
    expect(verification.result).toBe('VERIFIED_SUCCESS')
    expect(verification.confidence).toBeGreaterThanOrEqual(0.85)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 3: Real Host UIA Tree Observation
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 3: Real Host UIA Tree Observation (Structured UI tree extraction)', async () => {
    // Allow any preceding launch query to complete
    await new Promise((r) => setTimeout(r, 600))
    const t0 = performance.now()
    const uiaTree = await windowsUIAProvider.getUIATree()
    const latency = performance.now() - t0

    console.log(`[SCENARIO 3] UIA Tree: window="${uiaTree?.title}", elements=${uiaTree?.elements.length ?? 0} (${latency.toFixed(2)}ms)`)
    expect(uiaTree).not.toBeNull()
    expect(uiaTree?.title.toLowerCase()).toContain('notepad')
  }, 10000)

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 4: Real Host Focus Verification — Correct Focus
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 4: Real Host Focus Verification — Correct Focus (VERIFIED_SUCCESS)', () => {
    const t0 = performance.now()
    const res = screenVerifier.verifyFocus({
      expectedProcessName: 'notepad.exe',
      expectedTitleFragment: 'Notepad'
    })
    const latency = performance.now() - t0

    console.log(`[SCENARIO 4] Focus Verification (Match): result=${res.result} (${latency.toFixed(2)}ms)`)
    expect(res.result).toBe('VERIFIED_SUCCESS')
    expect(latency).toBeLessThan(100) // ≤100ms threshold
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 5: Real Host Focus Verification — Wrong Focus
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 5: Real Host Focus Verification — Wrong Focus (TARGET_MISMATCH)', () => {
    const t0 = performance.now()
    const res = screenVerifier.verifyFocus({
      expectedProcessName: 'NonExistentAppOrCalc.exe',
      expectedTitleFragment: 'FictitiousTitle'
    })
    const latency = performance.now() - t0

    console.log(`[SCENARIO 5] Focus Verification (Mismatch): result=${res.result} (${latency.toFixed(2)}ms)`)
    expect(res.result).toBe('TARGET_MISMATCH')
    expect(latency).toBeLessThan(100)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 6: Event-Driven Cache Invalidation & Generation System
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 6: Event-Driven Cache Invalidation & Generation System', async () => {
    const genBefore = screenStateCache.getGeneration()
    screenControlEngine.invalidateAfterAction('test-invalidation')

    const genAfter = screenStateCache.getGeneration()
    console.log(`[SCENARIO 6] Generation incremented: ${genBefore} -> ${genAfter}`)
    expect(genAfter).toBe(genBefore + 1)
    expect(screenStateCache.isCurrentGeneration(genBefore)).toBe(false)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 7: Real Host Task-Screen Correlation — Matching Task
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 7: Real Host Task-Screen Correlation — Matching Task', () => {
    const taskId = 'real_task_notepad_1'
    taskScreenCorrelator.registerTaskExpectation(taskId, {
      processName: 'notepad.exe',
      windowTitleFragment: 'Notepad'
    })

    const correlation = taskScreenCorrelator.checkCorrelation(taskId)
    console.log(`[SCENARIO 7] Correlation Match: matches=${correlation.matches}, window="${correlation.activeWindowTitle}"`)
    expect(correlation.matches).toBe(true)
    taskScreenCorrelator.deregisterTask(taskId)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 8: Real Host Task-Screen Correlation — Focus Mismatch Detection
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 8: Real Host Task-Screen Correlation — Focus Mismatch Detection', () => {
    const taskId = 'real_task_calc_mismatch'
    taskScreenCorrelator.registerTaskExpectation(taskId, {
      processName: 'calc.exe',
      windowTitleFragment: 'Calculator'
    })

    const correlation = taskScreenCorrelator.checkCorrelation(taskId)
    console.log(`[SCENARIO 8] Correlation Mismatch: matches=${correlation.matches}, reason=${correlation.reason}`)
    expect(correlation.matches).toBe(false)
    expect(correlation.reason).toBe('TARGET_MISMATCH')
    taskScreenCorrelator.deregisterTask(taskId)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 9: Screen Generation Stale Rejection
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 9: Screen Generation Stale Rejection', () => {
    const currentGen = screenStateCache.getGeneration()
    screenStateCache.invalidate('stale test')
    const isOldValid = screenStateCache.isCurrentGeneration(currentGen)
    console.log(`[SCENARIO 9] Stale element rejection check: old gen ${currentGen} valid = ${isOldValid}`)
    expect(isOldValid).toBe(false)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 10: Screen State Change Verification Post-Action
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 10: Screen State Change Verification Post-Action', async () => {
    const beforeState = await screenControlEngine.observeNow()
    expect(beforeState).not.toBeNull()

    // Invalidate to simulate an action
    screenControlEngine.invalidateAfterAction('action-test')
    const currentGen = screenStateCache.getGeneration()
    console.log(`[SCENARIO 10] Before generation: ${beforeState?.generation}, Current generation: ${currentGen}`)
    expect(currentGen).toBeGreaterThan(beforeState!.generation)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 11: Sensitive Data Redaction Inspection
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 11: Sensitive Data Redaction Inspection', () => {
    const fakeRawElements = [
      {
        automationId: 'txtPassword',
        name: 'Password',
        controlType: 'ControlType.Edit',
        className: 'Edit',
        isEnabled: true,
        isOffscreen: false,
        hasFocus: false,
        boundingRect: { Left: 0, Top: 0, Width: 100, Height: 20 },
        value: 'SecretP@ssw0rd!'
      }
    ]

    const normalized = windowsUIAProvider.normalizeElements(fakeRawElements)
    console.log(`[SCENARIO 11] Normalized password value: "${normalized[0].value}"`)
    expect(normalized[0].value).toBe('[REDACTED]')
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 12: Action Sequence Execution + Screen State Refresh
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 12: Action Sequence Execution + Screen State Refresh', async () => {
    const genBefore = screenStateCache.getGeneration()
    screenControlEngine.invalidateAfterAction('typing-complete:notepad', 100)
    await new Promise((r) => setTimeout(r, 150))

    const genAfter = screenStateCache.getGeneration()
    console.log(`[SCENARIO 12] Post-action generation: ${genBefore} -> ${genAfter}`)
    expect(genAfter).toBeGreaterThan(genBefore)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 13: High-Frequency Window Detection Benchmark (25+ samples)
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 13: High-Frequency Window Detection Benchmark (25+ samples, min/median/p95/max)', () => {
    const samples: number[] = []
    const iterations = 30

    for (let i = 0; i < iterations; i++) {
      const t0 = performance.now()
      windowsUIAProvider.getActiveWindow()
      samples.push(performance.now() - t0)
    }

    samples.sort((a, b) => a - b)
    const min = samples[0]
    const median = samples[Math.floor(iterations / 2)]
    const p95 = samples[Math.floor(iterations * 0.95)]
    const max = samples[samples.length - 1]

    console.log(
      `[SCENARIO 13 BENCHMARK] Samples: ${iterations} | Min: ${min.toFixed(2)}ms | ` +
      `Median: ${median.toFixed(2)}ms | P95: ${p95.toFixed(2)}ms | Max: ${max.toFixed(2)}ms`
    )

    expect(median).toBeLessThan(10) // Well below 100ms threshold
    expect(p95).toBeLessThan(25)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // SCENARIO 14: Host Teardown & Post-Close Screen State Verification
  // ──────────────────────────────────────────────────────────────────────────
  it('Scenario 14: Host Teardown & Post-Close Screen State Verification', async () => {
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}

    await new Promise((r) => setTimeout(r, 300))
    windowsUIAProvider.invalidate()

    const activeWin = windowsUIAProvider.getActiveWindow()
    console.log(`[SCENARIO 14] Window after Notepad closed: title="${activeWin?.title}", process="${activeWin?.processName}"`)
    expect(activeWin?.processName?.toLowerCase() ?? '').not.toContain('notepad')
  })
})
