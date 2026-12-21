/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — SCREEN CONTROL FOUNDATION: TYPE DEFINITIONS
 * ═══════════════════════════════════════════════════════════════════════════════
 * Canonical type definitions for the entire Phase 7 perception layer.
 * One authoritative schema used by all providers, verifiers, correlators.
 *
 * @module ScreenTypes
 * @author KREO Neural OS — Phase 7
 */

// ─── Screen Source Enum ──────────────────────────────────────────────────────

export type ScreenSource =
  | 'WINDOWS_UIA'       // Windows UI Automation (highest fidelity)
  | 'BROWSER_CDP'       // Chrome DevTools Protocol / accessibility tree
  | 'SCREENSHOT_OCR'    // Screenshot + Tesseract.js OCR
  | 'VISION'            // Gemini Vision (last resort)
  | 'NODE_WINDOW_MGR'   // node-window-manager (fast active-window only)

// ─── Screen Element ───────────────────────────────────────────────────────────

export interface ScreenElement {
  id: string
  role: string
  name?: string
  value?: string
  automationId?: string
  className?: string
  enabled?: boolean
  visible?: boolean
  focused?: boolean
  bounds?: { x: number; y: number; width: number; height: number }
  parentId?: string
  capabilities?: string[] // e.g. ['clickable', 'typeable', 'scrollable']
}

// ─── Active Window Info ───────────────────────────────────────────────────────

export interface ActiveWindowInfo {
  hwnd?: number           // Windows Handle (HWND) if available
  pid?: number            // Process ID
  processName?: string    // e.g. 'notepad.exe'
  executablePath?: string // Full path to executable
  title?: string          // Window title
  className?: string      // Win32 class name
  bounds?: { x: number; y: number; width: number; height: number }
  timestamp?: number      // When detected
  source?: ScreenSource   // Detection source
  latencyMs?: number      // Detection latency
}

// ─── Screen State ────────────────────────────────────────────────────────────

export type ScreenFreshnessStatus = 'FRESH' | 'STALE' | 'REFRESH_REQUIRED' | 'UNAVAILABLE'

export interface ScreenState {
  timestamp: number
  generation: number
  activeWindow: ActiveWindowInfo | null
  focusedElement?: ScreenElement | null
  elements: ScreenElement[]
  sources: ScreenSource[]
  confidence: number          // 0.0–1.0
  observationLatencyMs: number
  isElevated?: boolean        // true if target app is admin-elevated (UIA blocked)
  freshnessMs?: number        // Age of this observation in ms
  status?: ScreenFreshnessStatus
}

// ─── Screen Inspection Result ────────────────────────────────────────────────

export type ScreenInspectionStatus =
  | 'SUCCESS_STRUCTURED'
  | 'SUCCESS_VISION_FALLBACK'
  | 'SCREEN_UNAVAILABLE'
  | 'UIA_ACCESS_DENIED'
  | 'BROWSER_CDP_UNAVAILABLE'
  | 'VISION_UNAVAILABLE'
  | 'STALE_SCREEN_STATE'

export interface ScreenInspectionResult {
  status: ScreenInspectionStatus
  activeWindow: ActiveWindowInfo | null
  summary: string
  focusedElement?: ScreenElement | null
  elements: ScreenElement[]
  ocrText?: string
  confidence: number
  sources: ScreenSource[]
  generation: number
  freshnessMs: number
  latencyMs: number
  query?: string
  error?: string
}

// ─── Verification Result Types ────────────────────────────────────────────────

export type VerificationResultType =
  | 'VERIFIED_SUCCESS'
  | 'VERIFIED_FAILURE'
  | 'TARGET_MISMATCH'
  | 'FOCUS_LOST'
  | 'ELEMENT_NOT_FOUND'
  | 'STATE_NOT_CHANGED'
  | 'VERIFICATION_UNAVAILABLE'
  | 'TIMED_OUT'
  | 'CANCELLED'

export interface VerificationResult {
  result: VerificationResultType
  confidence: number
  message?: string
  beforeState?: ScreenState
  afterState?: ScreenState
  latencyMs?: number
}

// ─── Screen Failure Semantics ─────────────────────────────────────────────────

export type ScreenFailureReason =
  | 'UIA_UNAVAILABLE'
  | 'ELEMENT_NOT_FOUND'
  | 'TARGET_MISMATCH'
  | 'FOCUS_LOST'
  | 'TARGET_MOVED'
  | 'SCREEN_STATE_STALE'
  | 'VERIFICATION_FAILED'
  | 'VERIFICATION_UNAVAILABLE'
  | 'BROWSER_DISCONNECTED'
  | 'ELEVATION_BLOCKED'
  | 'VISION_REQUIRED'

// ─── Correlation ──────────────────────────────────────────────────────────────

export interface TaskScreenCorrelation {
  taskId: string
  expectedProcessName?: string
  expectedWindowTitleFragment?: string
  expectedUrl?: string
  lastCorrelatedAt: number
  correlationConfidence: number
  mismatchReason?: ScreenFailureReason
}

// ─── UIA Element (raw from PowerShell) ───────────────────────────────────────

export interface UIAElement {
  /** Present only on fresh native worker observations; legacy inspection cannot authorize mutations. */
  identity?: string
  automationId: string
  name: string
  controlType: string
  className: string
  isEnabled: boolean
  isOffscreen: boolean
  hasFocus: boolean
  boundingRect: { Left: number; Top: number; Width: number; Height: number }
  value?: string
}

export interface UIAWindowInfo {
  hwnd?: number
  pid: number
  processName: string
  executablePath: string
  title: string
  className: string
  bounds: { x: number; y: number; width: number; height: number }
  isElevated?: boolean
  elements: UIAElement[]
}
