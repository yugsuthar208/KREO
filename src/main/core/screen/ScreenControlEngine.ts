/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — SCREEN CONTROL ENGINE (ORCHESTRATOR)
 * ═══════════════════════════════════════════════════════════════════════════════
 * The authoritative orchestrator for all Phase 7 screen perception.
 * Implements the perception layer priority order:
 *
 *   PRIORITY 1: node-window-manager (Windows foreground/active window) — ≤5ms
 *   PRIORITY 2: Windows UI Automation via PowerShell COM — 50-130ms, cached 800ms
 *   PRIORITY 3: Browser accessibility tree via Puppeteer CDP — 100ms, cached 1s
 *   PRIORITY 4: Screenshot + Tesseract.js OCR — 800-2000ms, cached 2s
 *   PRIORITY 5: Gemini Vision (not auto-called, only on explicit request)
 *
 * Event-Driven Invalidation:
 *   - No polling loop running in idle state.
 *   - Invalidate is called by action executors (app-launcher, ghost-control,
 *     web-agent) after they dispatch an action.
 *   - After invalidation, a single deferred re-observation fires 200ms later
 *     to refresh the ScreenState post-action.
 *
 * This engine is NOT a polling loop. It is event-driven:
 *   action executes → invalidate() → deferred observe → update cache → audit tasks
 *
 * @module ScreenControlEngine
 * @author KREO Neural OS — Phase 7
 */

import { windowsUIAProvider } from './WindowsUIAProvider'
import { browserStateProvider } from './BrowserStateProvider'
import { visionFallbackProvider } from './VisionFallbackProvider'
import { screenStateCache } from './ScreenStateCache'
import { taskScreenCorrelator } from './TaskScreenCorrelator'
import type { ScreenState, ScreenSource, ActiveWindowInfo, ScreenElement, ScreenInspectionResult } from './ScreenTypes'

// ─── Constants ────────────────────────────────────────────────────────────────

const POST_ACTION_OBSERVE_DELAY_MS = 200   // Wait for app to respond to action
const OBSERVATION_TIMEOUT_MS = 3000        // Hard cap on a single observation cycle
const BROWSER_PROCESS_NAMES = new Set([
  'chrome.exe', 'msedge.exe', 'brave.exe', 'chromium.exe', 'opera.exe'
])

// ─── ScreenControlEngine ─────────────────────────────────────────────────────

export class ScreenControlEngine {
  private static instance: ScreenControlEngine | null = null

  private deferredObserveTimer: NodeJS.Timeout | null = null
  private observeInFlight = false

  private constructor() {}

  public static getInstance(): ScreenControlEngine {
    if (!ScreenControlEngine.instance) {
      ScreenControlEngine.instance = new ScreenControlEngine()
    }
    return ScreenControlEngine.instance
  }

  // ─── Primary Interface: Observe Now ───────────────────────────────────────

  /**
   * Returns the current ScreenState. Uses cached value if fresh.
   * If cache is stale, performs a full observation cycle synchronously.
   */
  public async getScreenState(): Promise<ScreenState | null> {
    const cached = screenStateCache.get()
    if (cached) {
      const freshnessMs = Date.now() - cached.timestamp
      const status = freshnessMs < 2000 ? 'FRESH' : 'STALE'
      if (status === 'STALE') {
        console.log(`[SCREEN] SCREEN_STATE_STALE: Cached state age is ${freshnessMs}ms (>2000ms threshold)`)
      }
      return { ...cached, freshnessMs, status }
    }
    const fresh = await this.observeNow()
    if (fresh) {
      return { ...fresh, freshnessMs: 0, status: 'FRESH' }
    }
    return null
  }

  /**
   * Forces a fresh observation, bypassing cache.
   * Called by ScreenVerifier for post-action verification.
   */
  public async observeNow(): Promise<ScreenState | null> {
    if (this.observeInFlight) {
      // Don't stack observations — wait for the current one
      await new Promise<void>((r) => setTimeout(r, 50))
      return screenStateCache.get()
    }

    return this.runObservationCycle()
  }

  /**
   * Authoritative screen inspection for natural language queries (inspect_screen).
   * Attempts structured perception first; falls back to local vision/OCR if needed.
   * Never answers from stale conversation or hallucinated memory.
   */
  public async inspectScreen(query?: string): Promise<ScreenInspectionResult> {
    const start = Date.now()
    console.log(`[SCREEN] SCREEN_OBSERVE_START: inspect_screen${query ? ` query="${query}"` : ''}`)

    // Force fresh observation
    const state = await this.observeNow()
    const latencyMs = Date.now() - start

    if (!state || !state.activeWindow) {
      console.warn('[SCREEN] SCREEN_STATE_UNAVAILABLE: No active window or screen state available')
      return {
        status: 'SCREEN_UNAVAILABLE',
        activeWindow: null,
        summary: 'No active application or desktop window was detected on the current screen.',
        elements: [],
        confidence: 0,
        sources: [],
        generation: 0,
        freshnessMs: 0,
        latencyMs,
        query,
        error: 'SCREEN_UNAVAILABLE'
      }
    }

    const winTitle = state.activeWindow.title || 'Untitled'
    const procName = state.activeWindow.processName || 'unknown'
    const pid = state.activeWindow.pid || 0

    // 1. Structured Perception (if Windows UIA or Browser CDP provided elements)
    if (state.elements.length > 0) {
      let filteredElements = state.elements
      if (query && query.trim()) {
        const lowerQ = query.toLowerCase().trim()
        const matched = state.elements.filter((e) =>
          (e.name && e.name.toLowerCase().includes(lowerQ)) ||
          (e.value && e.value.toLowerCase().includes(lowerQ)) ||
          (e.role && e.role.toLowerCase().includes(lowerQ))
        )
        if (matched.length > 0) {
          filteredElements = matched
        }
      }

      const topElements = filteredElements.slice(0, 30)
      const elementSummary = topElements
        .filter((e) => e.name || e.value)
        .slice(0, 15)
        .map((e) => `${e.role}: "${e.name || e.value}"`)
        .join(', ')

      const queryPrefix = query ? `Matching query "${query}": ` : ''
      const summary = `Currently active window is "${winTitle}" (${procName}, PID ${pid}). ` +
        `${queryPrefix}Observed ${filteredElements.length} structured UI element(s). ` +
        (elementSummary ? `Key controls: ${elementSummary}.` : 'No text labels extracted from controls.')

      console.log(`[SCREEN] SCREEN_STATE_READY: Structured inspection complete (${state.elements.length} elements, ${latencyMs}ms)`)

      return {
        status: 'SUCCESS_STRUCTURED',
        activeWindow: state.activeWindow,
        summary,
        focusedElement: state.focusedElement,
        elements: topElements,
        confidence: state.confidence,
        sources: state.sources,
        generation: state.generation,
        freshnessMs: state.freshnessMs || 0,
        latencyMs,
        query
      }
    }

    // 2. Vision / OCR Fallback if structured tree is empty (e.g. custom canvas, games, legacy non-UIA)
    console.log('[SCREEN] SCREEN_VISION_FALLBACK: Structured elements unavailable, executing local OCR')
    try {
      const ocrResult = await visionFallbackProvider.runOCR()
      const totalLatency = Date.now() - start

      if (ocrResult && ocrResult.ocrText && ocrResult.ocrText.trim()) {
        const textSample = ocrResult.ocrText.trim().replace(/\s+/g, ' ').slice(0, 300)
        const summary = `Currently active window is "${winTitle}" (${procName}, PID ${pid}). ` +
          `Structured UI tree unavailable, but optical text scan extracted: "${textSample}".`

        console.log(`[SCREEN] SCREEN_STATE_READY: Vision OCR fallback complete (${ocrResult.elements.length} elements, ${totalLatency}ms)`)

        return {
          status: 'SUCCESS_VISION_FALLBACK',
          activeWindow: state.activeWindow,
          summary,
          elements: ocrResult.elements.slice(0, 30),
          ocrText: ocrResult.ocrText,
          confidence: 0.70,
          sources: [...state.sources, 'SCREENSHOT_OCR'],
          generation: state.generation,
          freshnessMs: 0,
          latencyMs: totalLatency,
          query
        }
      }
    } catch (e: any) {
      console.warn('[SCREEN] Vision OCR fallback failed:', e?.message)
    }

    // 3. Fallback when both structured and OCR text are sparse
    const summary = `Currently active window is "${winTitle}" (${procName}, PID ${pid}). ` +
      `No interactive elements or text could be detected through UI Automation or visual scanning.`

    return {
      status: state.isElevated ? 'UIA_ACCESS_DENIED' : 'SUCCESS_STRUCTURED',
      activeWindow: state.activeWindow,
      summary,
      elements: [],
      confidence: state.confidence,
      sources: state.sources,
      generation: state.generation,
      freshnessMs: state.freshnessMs || 0,
      latencyMs: Date.now() - start,
      query,
      error: state.isElevated ? 'UIA_ACCESS_DENIED: Application is running with elevated administrator privileges' : undefined
    }
  }

  // ─── Event-Driven Invalidation ────────────────────────────────────────────

  /**
   * Invalidates screen state after an action.
   * Schedules a deferred re-observation (default 200ms) to capture post-action state.
   *
   * Call this from action executors:
   *   app-launcher: after launch/switch
   *   ghost-control: after typing sequence completes
   *   web-agent: after navigation
   */
  public invalidateAfterAction(reason: string, delayMs = POST_ACTION_OBSERVE_DELAY_MS): void {
    screenStateCache.invalidate(reason)
    windowsUIAProvider.invalidate()
    browserStateProvider.invalidate()
    visionFallbackProvider.invalidate()

    // Debounce: cancel any pending deferred observe, reschedule
    if (this.deferredObserveTimer) {
      clearTimeout(this.deferredObserveTimer)
    }

    this.deferredObserveTimer = setTimeout(async () => {
      this.deferredObserveTimer = null
      const state = await this.runObservationCycle()
      if (state) {
        console.log(
          `[SCREEN] Post-action state: window="${state.activeWindow?.title ?? 'none'}", ` +
          `source=[${state.sources.join(',')}], elements=${state.elements.length}`
        )
      }
    }, delayMs)
  }

  // ─── Core Observation Cycle ───────────────────────────────────────────────

  private async runObservationCycle(): Promise<ScreenState | null> {
    this.observeInFlight = true
    const cycleStart = Date.now()
    const deadline = cycleStart + OBSERVATION_TIMEOUT_MS
    console.log('[SCREEN] SCREEN_OBSERVE_START')

    try {
      const sources: ScreenSource[] = []
      let elements: ScreenElement[] = []
      let confidence = 0
      let isElevated = false

      // ── STEP 1: Fast active window (always — ≤5ms) ─────────────────────
      const activeWindow: ActiveWindowInfo | null = windowsUIAProvider.getActiveWindow()
      sources.push('NODE_WINDOW_MGR')

      if (!activeWindow) {
        console.warn('[SCREEN] No active window detected')
      }

      // ── STEP 2: Route to appropriate provider ──────────────────────────

      const isBrowser = activeWindow?.processName
        ? BROWSER_PROCESS_NAMES.has(activeWindow.processName.toLowerCase())
        : false

      if (isBrowser) {
        // ── BROWSER PATH: CDP / Accessibility Tree ─────────────────────
        console.log('[SCREEN] SCREEN_PROVIDER_SELECTED: BROWSER_CDP')
        console.log('[SCREEN] SCREEN_BROWSER_CDP_START')
        if (Date.now() < deadline) {
          const browserState = await raceWithTimeout(
            browserStateProvider.getBrowserState(),
            Math.min(1500, deadline - Date.now())
          )

          if (browserState) {
            elements = browserState.elements
            sources.push('BROWSER_CDP')
            confidence = 0.88
            console.log(`[SCREEN] SCREEN_BROWSER_CDP_DONE: elements=${elements.length}, url="${browserState.url}", latency=${Date.now() - cycleStart}ms`)
          } else {
            console.log('[SCREEN] SCREEN_BROWSER_CDP_DONE: 0 elements (CDP unavailable)')
          }
        }
      } else {
        // ── DESKTOP PATH: Windows UIA ──────────────────────────────────
        console.log('[SCREEN] SCREEN_PROVIDER_SELECTED: WINDOWS_UIA')
        console.log('[SCREEN] SCREEN_UIA_START')
        if (Date.now() < deadline) {
          const uiaTree = await raceWithTimeout(
            windowsUIAProvider.getUIATree(),
            Math.min(2000, deadline - Date.now())
          )

          if (uiaTree) {
            if (uiaTree.isElevated) {
              isElevated = true
              confidence = 0.5
              console.warn(
                `[UIA] Elevation-blocked app detected: "${uiaTree.processName}". ` +
                'UIA cannot penetrate admin-elevated windows. Consider falling back to Vision.'
              )
            } else {
              elements = windowsUIAProvider.normalizeElements(uiaTree.elements)
              sources.push('WINDOWS_UIA')
              confidence = 0.92
              console.log(`[SCREEN] SCREEN_UIA_DONE: elements=${elements.length}, window="${uiaTree.title}", latency=${Date.now() - cycleStart}ms`)
            }
          } else {
            console.log('[SCREEN] SCREEN_UIA_DONE: 0 elements')
          }
        }
      }

      // ── STEP 3: Vision fallback if no elements and not browser ─────────
      if (elements.length === 0 && !isBrowser && Date.now() < deadline) {
        console.log('[SCREEN] SCREEN_VISION_FALLBACK: Capturing screenshot fallback')
        const screenshotResult = await visionFallbackProvider.captureScreenshot()
        if (screenshotResult) {
          sources.push('SCREENSHOT_OCR')
          confidence = 0.35  // Low confidence: raw screenshot, no structured elements
          console.log('[SCREEN] Vision fallback: screenshot captured (no UIA elements available)')
        }
      }

      const observationLatencyMs = Date.now() - cycleStart

      const state: ScreenState = {
        timestamp: Date.now(),
        generation: screenStateCache.getGeneration(),
        activeWindow: activeWindow
          ? {
              hwnd: activeWindow.hwnd,
              pid: activeWindow.pid,
              processName: activeWindow.processName,
              executablePath: activeWindow.executablePath,
              title: activeWindow.title,
              className: activeWindow.className,
              bounds: activeWindow.bounds,
              timestamp: activeWindow.timestamp,
              source: activeWindow.source,
              latencyMs: activeWindow.latencyMs
            }
          : null,
        elements,
        sources,
        confidence,
        observationLatencyMs,
        isElevated,
        freshnessMs: 0,
        status: 'FRESH'
      }

      screenStateCache.set(state)
      console.log(`[SCREEN] SCREEN_STATE_READY: generation=${state.generation}, elements=${elements.length}, window="${state.activeWindow?.title ?? 'none'}" (${observationLatencyMs}ms)`)

      // ── STEP 4: Audit active tasks for focus mismatches ────────────────
      taskScreenCorrelator.auditActiveTasks(state)

      // Performance gate check
      if (observationLatencyMs > 150) {
        console.warn(
          `[SCREEN] ⚠️ Observation latency exceeded 150ms threshold: ${observationLatencyMs}ms ` +
          `(sources: [${sources.join(',')}])`
        )
      } else {
        console.log(`[SCREEN] Observation complete: ${observationLatencyMs}ms`)
      }

      return state
    } catch (err: any) {
      console.error('[SCREEN] SCREEN_STATE_UNAVAILABLE: Observation cycle error:', err?.message)
      return null
    } finally {
      this.observeInFlight = false
    }
  }

  // ─── Focus Safety Integration ─────────────────────────────────────────────

  /**
   * Quick focus safety check. Used by ghost-control as a replacement for
   * the old verifyAndEnsureTargetFocus() when process-level matching is preferred.
   *
   * Returns: true if focus is correct, false if mismatch detected.
   */
  public isFocusCorrect(expectedProcessName: string, expectedTitleFragment?: string): boolean {
    const active = windowsUIAProvider.getActiveWindow()
    if (!active) return false

    const procNorm = expectedProcessName.toLowerCase().replace('.exe', '')
    const procOk = active.processName?.toLowerCase().includes(procNorm) ?? false
    const titleOk = !expectedTitleFragment ||
      (active.title?.toLowerCase().includes(expectedTitleFragment.toLowerCase()) ?? false)

    return procOk && titleOk
  }

  /**
   * Returns the active window title for the current moment.
   * Used for telemetry and logging.
   */
  public getActiveWindowTitle(): string {
    return windowsUIAProvider.getActiveWindow()?.title ?? 'unknown'
  }

  /**
   * Returns the active process name.
   */
  public getActiveProcessName(): string {
    return windowsUIAProvider.getActiveWindow()?.processName ?? 'unknown'
  }
}

// ─── Utility: Race a promise against a timeout ───────────────────────────────

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
  ])
}

export const screenControlEngine = ScreenControlEngine.getInstance()
