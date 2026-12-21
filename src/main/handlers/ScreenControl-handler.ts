/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — SCREEN CONTROL IPC HANDLER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Exposes Phase 7 screen perception APIs to the Electron renderer via IPC.
 * Never imports screen APIs directly in renderer — always via this bridge.
 *
 * IPC Channels:
 *   screen-get-state           → returns ScreenState (or null)
 *   screen-observe-now         → forces fresh observation, returns ScreenState
 *   screen-get-active-window   → returns ActiveWindowInfo (fast, ≤5ms)
 *   screen-invalidate          → invalidates cache (call after user action)
 *   screen-verify-focus        → verifyFocus(processName, titleFragment)
 *   screen-verify-launch       → verifyAppLaunch(opts) — async, polls
 *   screen-correlate-task      → registers task ↔ screen expectation
 *   screen-decorrelate-task    → removes task correlation
 *   screen-take-screenshot     → returns base64 PNG (via VisionFallbackProvider)
 *
 * @module ScreenControlHandler
 * @author KREO Neural OS — Phase 7
 */

import { ipcMain } from 'electron'
import { screenControlEngine } from '../core/screen/ScreenControlEngine'
import { screenVerifier } from '../core/screen/ScreenVerifier'
import { taskScreenCorrelator } from '../core/screen/TaskScreenCorrelator'
import { visionFallbackProvider } from '../core/screen/VisionFallbackProvider'
import { windowsUIAProvider } from '../core/screen/WindowsUIAProvider'
import { officeAutomationProvider } from '../core/screen/OfficeAutomationProvider'
import { permissionManager } from '../core/security/PermissionManager'

export function registerScreenControlHandler(): void {
  ipcMain.handle('screen-native-action', async (_event, payload: {
    action: 'focus' | 'select' | 'expand' | 'collapse' | 'toggle' | 'setValue' | 'invoke'
    target: { hwnd: number; pid: number; automationId: string; identity: string }
    value?: string; expectedToggle?: 'On' | 'Off'
  }) => {
    const target = payload?.target
    if (!target || !Number.isSafeInteger(target.hwnd) || !Number.isSafeInteger(target.pid)
      || target.hwnd <= 0 || target.pid <= 0 || typeof target.automationId !== 'string'
      || target.automationId.length > 1024 || typeof target.identity !== 'string' || !/^[a-f0-9]{64}$/i.test(target.identity)
      || !['focus', 'select', 'expand', 'collapse', 'toggle', 'setValue', 'invoke'].includes(payload.action))
      return { success: false, verified: false, error: 'INVALID_NATIVE_TARGET' }
    const active = windowsUIAProvider.getActiveWindow(true)
    if (active?.pid !== target.pid || active.hwnd !== target.hwnd) return { success: false, verified: false, error: 'FOCUS_LOST' }
    if (payload.action === 'setValue') {
      if (typeof payload.value !== 'string' || payload.value.length > 16384) return { success: false, verified: false, error: 'INVALID_VALUE' }
      return windowsUIAProvider.setElementValue(target, payload.value)
    }
    if (payload.action === 'invoke') return windowsUIAProvider.invokeElement(target)
    return windowsUIAProvider.performSemanticAction(target, payload.action, payload.expectedToggle)
  })
  ipcMain.handle('office-native-health', () => officeAutomationProvider.health())
  ipcMain.handle('office-native-create-workbook', async (_event, payload: { filename: string; value: string }) => {
    if (!payload || typeof payload.filename !== 'string' || !/^[a-zA-Z0-9_-]{1,64}\.xlsx$/.test(payload.filename)
      || typeof payload.value !== 'string' || payload.value.length > 16384) return { success: false, verified: false, error: 'INVALID_OFFICE_INPUT' }
    if (!await permissionManager.checkPermission('file_write', `office-owned/${payload.filename}`))
      return { success: false, verified: false, error: 'PERMISSION_DENIED' }
    return officeAutomationProvider.createVerifiedWorkbook(payload.filename, payload.value)
  })
  // ── Get current ScreenState (from cache or fresh observation) ──────────
  ipcMain.handle('screen-get-state', async () => {
    try {
      return await screenControlEngine.getScreenState()
    } catch (err: any) {
      console.error('[SCREEN] IPC screen-get-state error:', err?.message)
      return null
    }
  })

  // ── Force fresh observation ────────────────────────────────────────────
  ipcMain.handle('screen-observe-now', async () => {
    try {
      return await screenControlEngine.observeNow()
    } catch (err: any) {
      console.error('[SCREEN] IPC screen-observe-now error:', err?.message)
      return null
    }
  })

  // ── Full screen inspection with natural perception ─────────────────────
  ipcMain.handle('screen-inspect-screen', async (_event, query?: string) => {
    try {
      return await screenControlEngine.inspectScreen(query)
    } catch (err: any) {
      console.error('[SCREEN] IPC screen-inspect-screen error:', err?.message)
      return {
        status: 'SCREEN_UNAVAILABLE',
        activeWindow: null,
        summary: 'Screen inspection error: ' + (err?.message || 'unknown error'),
        elements: [],
        confidence: 0,
        sources: [],
        generation: 0,
        freshnessMs: 0,
        latencyMs: 0,
        error: err?.message || 'SCREEN_UNAVAILABLE'
      }
    }
  })

  // ── Fast active window (≤5ms, no UIA) ────────────────────────────────
  ipcMain.handle('screen-get-active-window', () => {
    try {
      return windowsUIAProvider.getActiveWindow()
    } catch {
      return null
    }
  })

  // ── Invalidate screen cache after an action ──────────────────────────
  ipcMain.handle('screen-invalidate', (_event, reason?: string) => {
    try {
      screenControlEngine.invalidateAfterAction(reason || 'manual invalidation')
      return true
    } catch {
      return false
    }
  })

  // ── Verify focus (synchronous, ≤5ms) ─────────────────────────────────
  ipcMain.handle(
    'screen-verify-focus',
    (_event, processName: string, titleFragment?: string) => {
      try {
        return screenVerifier.verifyFocus({ expectedProcessName: processName, expectedTitleFragment: titleFragment })
      } catch (err: any) {
        return { result: 'VERIFICATION_UNAVAILABLE', confidence: 0, message: err?.message }
      }
    }
  )

  // ── Verify app launch (async, polls up to timeoutMs) ─────────────────
  ipcMain.handle('screen-verify-launch', async (_event, opts: any) => {
    try {
      return await screenVerifier.verifyAppLaunch({
        expectedProcessName: opts.expectedProcessName || '',
        expectedTitleFragment: opts.expectedTitleFragment,
        timeoutMs: opts.timeoutMs ?? 5000,
        pollIntervalMs: opts.pollIntervalMs ?? 200
      })
    } catch (err: any) {
      return { result: 'VERIFICATION_UNAVAILABLE', confidence: 0, message: err?.message }
    }
  })

  // ── Register task ↔ screen expectation ───────────────────────────────
  ipcMain.handle(
    'screen-correlate-task',
    (_event, taskId: string, expected: { processName?: string; windowTitleFragment?: string; url?: string }) => {
      try {
        taskScreenCorrelator.registerTaskExpectation(taskId, expected)
        return true
      } catch {
        return false
      }
    }
  )

  // ── Remove task correlation ────────────────────────────────────────────
  ipcMain.handle('screen-decorrelate-task', (_event, taskId: string) => {
    try {
      taskScreenCorrelator.deregisterTask(taskId)
      return true
    } catch {
      return false
    }
  })

  // ── Take screenshot (returns base64 PNG) ─────────────────────────────
  ipcMain.handle('screen-take-screenshot', async () => {
    try {
      const result = await visionFallbackProvider.captureScreenshot()
      return result?.imageBase64 ?? null
    } catch {
      return null
    }
  })

  // ── Check focus correctness (boolean fast check) ──────────────────────
  ipcMain.handle(
    'screen-is-focus-correct',
    (_event, processName: string, titleFragment?: string) => {
      try {
        return screenControlEngine.isFocusCorrect(processName, titleFragment)
      } catch {
        return false
      }
    }
  )

  console.log('[SCREEN] Phase 7 Screen Control IPC handlers registered.')
}
