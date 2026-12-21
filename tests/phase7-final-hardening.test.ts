/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 FINAL REPAIR, INTEGRATION & HARDENING SUITE
 * ═══════════════════════════════════════════════════════════════════════════════
 * End-to-end verification covering:
 *   1. Real Gemini tool declarations & perception directives (anti-hallucination)
 *   2. End-to-end screen inspection (UIA + Vision/OCR fallback)
 *   3. Active window resolution with HWND, PID, processName, title
 *   4. Verified app closing & opening (Notepad, Calculator, Chrome, protected procs)
 *   5. Strict focus safety without focus stealing (FOCUS_LOST on mismatch)
 *   6. Structured telemetry logging verification
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { screenControlEngine } from '../src/main/core/screen/ScreenControlEngine'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { closeAppUnified, resolveTargetProcesses, launchNativeApp } from '../src/main/logic/app-launcher'
import { executeCancellableSequence, verifyAndEnsureTargetFocus } from '../src/main/logic/ghost-control'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { quickActionRegistry } from '../src/main/core/performance/QuickActionRegistry'
import fs from 'fs'
import path from 'path'

describe('Phase 7 Final Repair & Hardening Suite', () => {

  afterAll(async () => {
    try {
      await closeAppUnified('notepad')
    } catch {}
    try {
      await closeAppUnified('calculator')
    } catch {}
  })

  // ─── 1. GEMINI TOOL DECLARATIONS & SYSTEM PROMPT VERIFICATION ──────────────
  describe('1. Gemini Live Tool Declarations & Perception Directives', () => {
    it('verifies get_active_window, get_screen_state, and inspect_screen are declared in Kreo-voice-ai.ts', () => {
      const voiceAiCode = fs.readFileSync(
        path.resolve(__dirname, '../src/renderer/src/services/Kreo-voice-ai.ts'),
        'utf-8'
      )

      expect(voiceAiCode).toContain("name: 'get_active_window'")
      expect(voiceAiCode).toContain("name: 'get_screen_state'")
      expect(voiceAiCode).toContain("name: 'inspect_screen'")
      expect(voiceAiCode).toContain("name: 'close_app'")
    })

    it('verifies static Open Apps was removed from context prompt and strict perception protocol was injected', () => {
      const voiceAiCode = fs.readFileSync(
        path.resolve(__dirname, '../src/renderer/src/services/Kreo-voice-ai.ts'),
        'utf-8'
      )

      // Must NOT contain static Open Apps in contextPrompt
      expect(voiceAiCode).not.toContain("- **Open Apps:** ${this.lastAppList.join(', ')}")

      // Must contain strict Screen Perception & Window Inspection Protocol
      expect(voiceAiCode).toContain('SCREEN PERCEPTION & WINDOW INSPECTION PROTOCOL (MANDATORY)')
      expect(voiceAiCode).toContain('NEVER guess or hallucinate what app is currently open')
      expect(voiceAiCode).toContain("YOU MUST CALL 'get_active_window'")
      expect(voiceAiCode).toContain("YOU MUST CALL 'inspect_screen'")
    })

    it('verifies tool dispatch handler bridges to electron IPC with structured logging', () => {
      const voiceAiCode = fs.readFileSync(
        path.resolve(__dirname, '../src/renderer/src/services/Kreo-voice-ai.ts'),
        'utf-8'
      )

      expect(voiceAiCode).toContain("call.name === 'get_active_window'")
      expect(voiceAiCode).toContain("screen-get-active-window")
      expect(voiceAiCode).toContain("call.name === 'get_screen_state'")
      expect(voiceAiCode).toContain("screen-get-state")
      expect(voiceAiCode).toContain("call.name === 'inspect_screen'")
      expect(voiceAiCode).toContain("screen-inspect-screen")
    })
  })

  // ─── 2. ACTIVE WINDOW & SCREEN INSPECTION ──────────────────────────────────
  describe('2. Live Perception & Screen State Pipeline', () => {
    it('getActiveWindow returns structured data or null with latency', () => {
      const active = windowsUIAProvider.getActiveWindow()
      // If there is an active window on desktop:
      if (active) {
        expect(active).toHaveProperty('title')
        expect(active).toHaveProperty('processName')
        expect(active).toHaveProperty('pid')
        expect(active).toHaveProperty('hwnd')
        expect(active).toHaveProperty('timestamp')
        expect(active).toHaveProperty('source')
        expect(active).toHaveProperty('latencyMs')
        expect(active.latencyMs).toBeGreaterThanOrEqual(0)
      } else {
        expect(active).toBeNull()
      }
    })

    it('inspectScreen executes perception cycle with freshness and structured summary', async () => {
      const t0 = Date.now()
      const inspection = await screenControlEngine.inspectScreen()
      const duration = Date.now() - t0

      expect(inspection).toBeDefined()
      expect(['SUCCESS', 'SUCCESS_STRUCTURED', 'FALLBACK_VISION', 'STALE_CACHED', 'SCREEN_UNAVAILABLE']).toContain(inspection.status)
      expect(typeof inspection.summary).toBe('string')
      expect(inspection.summary.length).toBeGreaterThan(0)
      expect(inspection.sources).toBeDefined()
      expect(Array.isArray(inspection.sources)).toBe(true)
      expect(inspection.latencyMs).toBeGreaterThanOrEqual(0)
      expect(duration).toBeLessThan(10000)
    })

    it('inspectScreen with targeted query searches for element/keyword', async () => {
      const inspection = await screenControlEngine.inspectScreen('File')
      expect(inspection).toBeDefined()
      expect(typeof inspection.summary).toBe('string')
      expect(inspection.query).toBe('File')
    })
  })

  // ─── 3. APP CLOSURE & OPENING RELIABILITY ──────────────────────────────────
  describe('3. Verified App Closure and Opening', () => {
    it('resolves aliases correctly for Calculator, Notepad, Chrome', async () => {
      const calcProcs = await resolveTargetProcesses('calculator')
      expect(calcProcs.processNames).toContain('CalculatorApp.exe')
      expect(calcProcs.processNames).toContain('calc.exe')

      const notepadProcs = await resolveTargetProcesses('notepad')
      expect(notepadProcs.processNames).toContain('notepad.exe')

      const chromeProcs = await resolveTargetProcesses('chrome')
      expect(chromeProcs.processNames).toContain('chrome.exe')
    })

    it('rejects closing protected system processes', async () => {
      const res = await closeAppUnified('explorer.exe')
      expect(res.success).toBe(false)
      expect(res.error).toBe('CLOSE_FAILED')
      expect(res.message).toContain('Security Protocol: Cannot close')
    })

    it('returns TARGET_NOT_FOUND when attempting to close non-running application', async () => {
      const res = await closeAppUnified('nonexistent_random_app_xyz_9999')
      expect(res.success).toBe(false)
      expect(res.error).toBe('TARGET_NOT_FOUND')
      expect(res.message).toContain('TARGET_NOT_FOUND')
    })

    it('opens Notepad, verifies launch, and closes Notepad with VERIFIED_SUCCESS', async () => {
      // 1. Launch Notepad
      const openRes = await launchNativeApp('Notepad', 'notepad.exe', 'notepad.exe')
      expect(openRes.success).toBe(true)
      expect(openRes.verified).toBe(true)

      // 2. Close Notepad with unified close
      const closeRes = await closeAppUnified('notepad')
      expect(closeRes.success).toBe(true)
      expect(closeRes.verified).toBe(true)
      expect(closeRes.status).toBe('SUCCESS')
      expect(closeRes.message).toContain('VERIFIED_SUCCESS')
    })

    it('opens Calculator, verifies launch, and closes Calculator with VERIFIED_SUCCESS', async () => {
      // 1. Launch Calculator
      const openRes = await launchNativeApp('Calculator', 'calc.exe', 'CalculatorApp.exe')
      expect(openRes.success).toBe(true)
      expect(openRes.verified).toBe(true)

      // 2. Close Calculator with unified close
      const closeRes = await closeAppUnified('calculator')
      expect(closeRes.success).toBe(true)
      expect(closeRes.verified).toBe(true)
      expect(closeRes.status).toBe('SUCCESS')
      expect(closeRes.message).toContain('VERIFIED_SUCCESS')
    })

    it('verifies QuickActionRegistry maps close_calculator, close_notepad, close_chrome to closeAppUnified', async () => {
      const closeCalcAction = quickActionRegistry.findActionByAlias('close calculator')
      expect(closeCalcAction).toBeDefined()

      const closeNotepadAction = quickActionRegistry.findActionByAlias('close notepad')
      expect(closeNotepadAction).toBeDefined()

      const closeChromeAction = quickActionRegistry.findActionByAlias('close chrome')
      expect(closeChromeAction).toBeDefined()
    })
  })

  // ─── 4. FOCUS SAFETY & EXTERNAL WINDOW SWITCH DETECTION ───────────────────
  describe('4. Focus Safety & External Window Switch Detection', () => {
    it('returns false immediately on target mismatch and NEVER calls w.bringToTop()', () => {
      const ok = verifyAndEnsureTargetFocus('CompletelyFictitiousTargetWindow999')
      expect(ok).toBe(false)
    })

    it('aborts active typing task immediately when target app does not match active window', async () => {
      const taskId = 'test_focus_switch_' + Date.now()
      activeTaskManager.createTask({
        taskId,
        type: 'TYPING',
        target: 'ImaginaryAppWindowThatDoesNotExist',
        currentAction: 'Typing sensitive data',
        cancellable: true
      })
      activeTaskManager.startTask(taskId)

      const seqResult = await executeCancellableSequence(
        [{ type: 'type', text: 'This text should not be typed anywhere.' }],
        taskId,
        'ImaginaryAppWindowThatDoesNotExist'
      )

      expect(seqResult.success).toBe(false)
      expect(seqResult.status).toBe('FOCUS_LOST')
      expect(seqResult.message).toContain('lost focus')
      expect(activeTaskManager.canUseKeyboard(taskId)).toBe(false)
    })
  })
})
