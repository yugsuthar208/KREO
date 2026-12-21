/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — SCREEN VERIFIER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Verifies whether an action (launch, click, navigate, type) produced the expected
 * screen state change. Integrates with ScreenStateCache for before/after comparison.
 *
 * Verification strategy:
 *   1. PRIMARY: Structural (UIA or browser accessibility tree comparison)
 *      - Did the expected process/title appear?
 *      - Did the expected element appear or disappear?
 *   2. SECONDARY: Visual diff (hash-based screenshot comparison)
 *      - Did the screenshot change at all?
 *   3. TERTIARY: Focused element check
 *      - Is focus in the expected element?
 *
 * All result types:
 *   VERIFIED_SUCCESS     — Action confirmed to have worked
 *   VERIFIED_FAILURE     — Action confirmed to have failed
 *   TARGET_MISMATCH      — Wrong window got focus
 *   FOCUS_LOST           — Expected window is no longer focused
 *   ELEMENT_NOT_FOUND    — Expected element did not appear
 *   STATE_NOT_CHANGED    — Screen identical before and after
 *   VERIFICATION_UNAVAILABLE — Cannot determine (no UIA, no OCR)
 *   TIMED_OUT            — Verification deadline exceeded
 *   CANCELLED            — Task was cancelled during verification
 *
 * @module ScreenVerifier
 * @author KREO Neural OS — Phase 7
 */

import { windowsUIAProvider } from './WindowsUIAProvider'
import { screenStateCache } from './ScreenStateCache'
import { screenControlEngine } from './ScreenControlEngine'
import type { VerificationResult, ScreenState, VerificationResultType } from './ScreenTypes'

// ─── Verification Options ─────────────────────────────────────────────────────

export interface VerifyAppLaunchOptions {
  expectedProcessName: string     // e.g. 'notepad.exe'
  expectedTitleFragment?: string  // e.g. 'Notepad'
  timeoutMs?: number              // default 5000ms
  pollIntervalMs?: number         // default 200ms
}

export interface VerifyNavigationOptions {
  expectedUrlFragment?: string    // e.g. 'google.com'
  expectedTitleFragment?: string  // e.g. 'Google'
  timeoutMs?: number
}

export interface VerifyTypingOptions {
  expectedTextFragment?: string   // Check if text appears in focused element
  targetProcessName?: string      // Ensure we're still in correct app
  timeoutMs?: number
}

export interface VerifyFocusOptions {
  expectedProcessName: string
  expectedTitleFragment?: string
}

// ─── ScreenVerifier ───────────────────────────────────────────────────────────

export class ScreenVerifier {
  private static instance: ScreenVerifier | null = null

  private constructor() {}

  public static getInstance(): ScreenVerifier {
    if (!ScreenVerifier.instance) {
      ScreenVerifier.instance = new ScreenVerifier()
    }
    return ScreenVerifier.instance
  }

  // ─── App Launch Verification ──────────────────────────────────────────────

  /**
   * Polls until the expected process appears as the active window.
   * Used after executeLaunch(). Returns VERIFIED_SUCCESS when the window is detected.
   */
  public async verifyAppLaunch(opts: VerifyAppLaunchOptions): Promise<VerificationResult> {
    const start = Date.now()
    const timeout = opts.timeoutMs ?? 5000
    const pollInterval = opts.pollIntervalMs ?? 200
    const beforeState = screenStateCache.get()

    console.log(`[SCREEN_VERIFY] Verifying launch of "${opts.expectedProcessName}"...`)

    while (Date.now() - start < timeout) {
      windowsUIAProvider.invalidate()
      const activeWin = windowsUIAProvider.getActiveWindow()

      if (activeWin) {
        const procMatch = activeWin.processName?.toLowerCase().includes(
          opts.expectedProcessName.toLowerCase().replace('.exe', '')
        )
        const titleMatch = !opts.expectedTitleFragment ||
          activeWin.title?.toLowerCase().includes(opts.expectedTitleFragment.toLowerCase())

        if (procMatch && titleMatch) {
          const afterState = await screenControlEngine.observeNow()
          const latencyMs = Date.now() - start
          console.log(`[SCREEN_VERIFY] ✅ Launch verified: "${activeWin.title}" in ${latencyMs}ms`)
          return {
            result: 'VERIFIED_SUCCESS',
            confidence: 0.95,
            message: `App "${activeWin.title}" is active`,
            beforeState: beforeState ?? undefined,
            afterState: afterState ?? undefined,
            latencyMs
          }
        }
      }

      // Check all windows for target if active window is not yet focused
      const allWins = windowsUIAProvider.getAllWindows()
      const targetWin = allWins.find((w) => {
        const procMatches = w.processName?.toLowerCase().includes(opts.expectedProcessName.toLowerCase().replace('.exe', ''))
        const titleMatches = !opts.expectedTitleFragment || w.title?.toLowerCase().includes(opts.expectedTitleFragment.toLowerCase())
        return procMatches && titleMatches
      })

      if (targetWin) {
        const afterState = await screenControlEngine.observeNow()
        const latencyMs = Date.now() - start
        console.log(`[SCREEN_VERIFY] ✅ Launch verified (window found): "${targetWin.title}" in ${latencyMs}ms`)
        return {
          result: 'VERIFIED_SUCCESS',
          confidence: 0.9,
          message: `App "${targetWin.title}" is open`,
          beforeState: beforeState ?? undefined,
          afterState: afterState ?? undefined,
          latencyMs
        }
      }

      await sleep(pollInterval)
    }

    const latencyMs = Date.now() - start
    console.warn(`[SCREEN_VERIFY] ⏱️ Launch verification timed out after ${latencyMs}ms for "${opts.expectedProcessName}"`)
    return {
      result: 'TIMED_OUT',
      confidence: 0.0,
      message: `App "${opts.expectedProcessName}" did not appear within ${timeout}ms`,
      latencyMs
    }
  }

  // ─── Focus Verification (fast) ────────────────────────────────────────────

  /**
   * Synchronous active-window check. Used before typing to ensure correct focus.
   * Returns TARGET_MISMATCH immediately if wrong window is focused.
   * Target latency: ≤5ms (pure node-window-manager).
   */
  public verifyFocus(opts: VerifyFocusOptions): VerificationResult {
    const start = Date.now()
    const activeWin = windowsUIAProvider.getActiveWindow()

    if (!activeWin) {
      return {
        result: 'VERIFICATION_UNAVAILABLE',
        confidence: 0.0,
        message: 'Could not determine active window',
        latencyMs: Date.now() - start
      }
    }

    const procNormalized = opts.expectedProcessName.toLowerCase().replace('.exe', '')
    const procMatch = activeWin.processName?.toLowerCase().includes(procNormalized)
    const titleMatch = !opts.expectedTitleFragment ||
      activeWin.title?.toLowerCase().includes(opts.expectedTitleFragment.toLowerCase())

    if (procMatch && titleMatch) {
      return {
        result: 'VERIFIED_SUCCESS',
        confidence: 0.95,
        message: `Focus verified: "${activeWin.title}"`,
        latencyMs: Date.now() - start
      }
    }

    console.warn(
      `[SCREEN_VERIFY] Focus mismatch: expected "${opts.expectedProcessName}", ` +
      `got "${activeWin.processName}" ("${activeWin.title}")`
    )
    return {
      result: 'TARGET_MISMATCH',
      confidence: 0.9,
      message: `Wrong window active. Expected "${opts.expectedProcessName}", got "${activeWin.processName}"`,
      latencyMs: Date.now() - start
    }
  }

  // ─── Window Still Active Check ────────────────────────────────────────────

  /**
   * Verifies that the target window still has focus during an ongoing operation.
   * Lighter than verifyFocus — returns boolean for fast in-loop checking.
   */
  public isTargetWindowActive(processName: string, titleFragment?: string): boolean {
    const activeWin = windowsUIAProvider.getActiveWindow()
    if (!activeWin) return false

    const procNormalized = processName.toLowerCase().replace('.exe', '')
    const procMatch = activeWin.processName?.toLowerCase().includes(procNormalized)
    if (!procMatch) return false
    if (titleFragment) {
      return !!activeWin.title?.toLowerCase().includes(titleFragment.toLowerCase())
    }
    return true
  }

  // ─── Screen Changed Verification ────────────────────────────────────────

  /**
   * Checks if the screen state changed since the beforeState was captured.
   * Used after actions to detect whether anything happened at all.
   */
  public async verifyScreenChanged(
    beforeState: ScreenState,
    timeoutMs = 1000,
    pollIntervalMs = 100
  ): Promise<VerificationResult> {
    const start = Date.now()

    while (Date.now() - start < timeoutMs) {
      await sleep(pollIntervalMs)

      const afterState = await screenControlEngine.observeNow()
      if (!afterState) continue

      const windowChanged = afterState.activeWindow?.title !== beforeState.activeWindow?.title
      const elementsChanged = afterState.elements.length !== beforeState.elements.length

      if (windowChanged || elementsChanged) {
        return {
          result: 'VERIFIED_SUCCESS',
          confidence: 0.8,
          message: 'Screen state changed after action',
          beforeState,
          afterState,
          latencyMs: Date.now() - start
        }
      }
    }

    return {
      result: 'STATE_NOT_CHANGED',
      confidence: 0.7,
      message: 'Screen did not change after action',
      latencyMs: Date.now() - start
    }
  }

  // ─── Element Presence Verification ───────────────────────────────────────

  /**
   * Waits for an element matching nameFragment to appear in the UIA tree.
   * Used to verify a dialog opened, a button appeared, etc.
   */
  public async verifyElementAppears(
    nameFragment: string,
    timeoutMs = 3000
  ): Promise<VerificationResult> {
    const start = Date.now()

    while (Date.now() - start < timeoutMs) {
      const uiaTree = await windowsUIAProvider.getUIATree()
      if (uiaTree) {
        const found = uiaTree.elements.some(
          (el) => el.name?.toLowerCase().includes(nameFragment.toLowerCase())
        )
        if (found) {
          return {
            result: 'VERIFIED_SUCCESS',
            confidence: 0.9,
            message: `Element "${nameFragment}" found`,
            latencyMs: Date.now() - start
          }
        }
      }
      await sleep(200)
    }

    return {
      result: 'ELEMENT_NOT_FOUND',
      confidence: 0.85,
      message: `Element "${nameFragment}" did not appear within ${timeoutMs}ms`,
      latencyMs: Date.now() - start
    }
  }

  /**
   * Waits for an element to DISAPPEAR from the UIA tree.
   * Used to verify a dialog closed, a loading indicator vanished, etc.
   */
  public async verifyElementDisappears(
    nameFragment: string,
    timeoutMs = 3000
  ): Promise<VerificationResult> {
    const start = Date.now()

    while (Date.now() - start < timeoutMs) {
      const uiaTree = await windowsUIAProvider.getUIATree()
      if (uiaTree) {
        const stillExists = uiaTree.elements.some(
          (el) => el.name?.toLowerCase().includes(nameFragment.toLowerCase())
        )
        if (!stillExists) {
          return {
            result: 'VERIFIED_SUCCESS',
            confidence: 0.9,
            message: `Element "${nameFragment}" disappeared (action confirmed)`,
            latencyMs: Date.now() - start
          }
        }
      }
      await sleep(200)
    }

    return {
      result: 'VERIFIED_FAILURE',
      confidence: 0.7,
      message: `Element "${nameFragment}" still present after ${timeoutMs}ms`,
      latencyMs: Date.now() - start
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export const screenVerifier = ScreenVerifier.getInstance()
