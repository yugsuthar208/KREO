/**
 * ═══════════════════════════════════════════════════════════
 *  KREO Context Engine — Browser Context Tracker
 *  Lightweight observer that infers browser activity from
 *  window titles. No browser injection — purely OS-level.
 *  Depends on ActiveWindowTracker for focus events.
 * ═══════════════════════════════════════════════════════════
 */

import { activeWindowTracker, ActiveWindowInfo } from './ActiveWindowTracker'

// ── Types ──────────────────────────────────────────────────

/** Current browser state (point-in-time) */
export interface BrowserContext {
  /** Browser name (e.g. "Chrome", "Firefox") */
  browser: string
  /** Inferred page title (stripped of browser suffix) */
  pageTitle: string
  /** When this observation was captured (Unix ms) */
  timestamp: number
}

/** A time-range session for a single browser tab */
export interface BrowserActivity {
  /** Browser name */
  browser: string
  /** Page title during this session */
  pageTitle: string
  /** Session start (Unix ms) */
  startTime: number
  /** Session end (Unix ms) — equals startTime if still active */
  endTime: number
}

// ── Browser Detection ──────────────────────────────────────

interface BrowserSignature {
  /** Substring to match in the process name (case-insensitive) */
  processHint: string
  /** Human-readable browser name */
  name: string
  /** Suffix the browser appends to window titles (stripped during extraction) */
  titleSuffix: string
}

const KNOWN_BROWSERS: BrowserSignature[] = [
  { processHint: 'chrome', name: 'Chrome', titleSuffix: ' - Google Chrome' },
  { processHint: 'msedge', name: 'Edge', titleSuffix: ' - Microsoft Edge' },
  { processHint: 'firefox', name: 'Firefox', titleSuffix: ' — Mozilla Firefox' },
  { processHint: 'firefox', name: 'Firefox', titleSuffix: ' - Mozilla Firefox' },
  { processHint: 'brave', name: 'Brave', titleSuffix: ' - Brave' },
  { processHint: 'opera', name: 'Opera', titleSuffix: ' - Opera' },
  { processHint: 'vivaldi', name: 'Vivaldi', titleSuffix: ' - Vivaldi' },
  { processHint: 'arc', name: 'Arc', titleSuffix: '' }
]

// ── Constants ──────────────────────────────────────────────

const MAX_ACTIVITY_HISTORY = 100

// ── Tracker Implementation ─────────────────────────────────

export class BrowserContextTracker {
  /** Chronological list of browser activity sessions */
  private _activityLog: BrowserActivity[] = []
  /** The currently active browser session (if any) */
  private _currentSession: BrowserActivity | null = null
  /** Whether we're subscribed to window-changed events */
  private _listening = false

  constructor() {
    this._onWindowChanged = this._onWindowChanged.bind(this)
  }

  // ── Public API ─────────────────────────────────────────

  /**
   * Start listening for browser focus events from the
   * ActiveWindowTracker. Safe to call multiple times.
   */
  startListening(): void {
    if (this._listening) return
    activeWindowTracker.on('window-changed', this._onWindowChanged)
    this._listening = true
  }

  /** Stop listening for window events. */
  stopListening(): void {
    activeWindowTracker.off('window-changed', this._onWindowChanged)
    this._listening = false
  }

  /**
   * Get the current browser context, if a browser is focused.
   * Falls back to the most recent observation.
   */
  async getActiveBrowserContext(): Promise<BrowserContext | null> {
    const win = activeWindowTracker.getActiveWindow()
    if (win) {
      const parsed = this._parseBrowserWindow(win)
      if (parsed) return parsed
    }
    // Return most recent browser observation
    if (this._currentSession) {
      return {
        browser: this._currentSession.browser,
        pageTitle: this._currentSession.pageTitle,
        timestamp: this._currentSession.endTime
      }
    }
    return null
  }

  /**
   * Return the N most-recent browser activity sessions,
   * ordered newest-first.
   * @param limit  Max entries to return
   */
  getRecentBrowserActivity(limit: number = 10): BrowserActivity[] {
    const result = [...this._activityLog]
    // Include the current in-progress session at the front
    if (this._currentSession) {
      result.unshift({
        ...this._currentSession,
        endTime: Date.now()
      })
    }
    return result.slice(0, Math.min(limit, result.length))
  }

  // ── Internals ──────────────────────────────────────────

  /** Called whenever the active window changes */
  private _onWindowChanged(info: ActiveWindowInfo): void {
    try {
      const ctx = this._parseBrowserWindow(info)

      if (ctx) {
        // A browser is now focused
        const isSameSession =
          this._currentSession &&
          this._currentSession.browser === ctx.browser &&
          this._currentSession.pageTitle === ctx.pageTitle

        if (isSameSession) {
          // Extend the existing session
          this._currentSession!.endTime = ctx.timestamp
        } else {
          // Close previous session (if any)
          this._closeCurrentSession(ctx.timestamp)
          // Open a new session
          this._currentSession = {
            browser: ctx.browser,
            pageTitle: ctx.pageTitle,
            startTime: ctx.timestamp,
            endTime: ctx.timestamp
          }
        }
      } else {
        // A non-browser window is now focused — close session
        this._closeCurrentSession(info.timestamp)
      }
    } catch (err) {
      console.error('[BrowserContextTracker] event handler error:', err)
    }
  }

  /** Attempt to parse an ActiveWindowInfo as a browser window */
  private _parseBrowserWindow(info: ActiveWindowInfo): BrowserContext | null {
    const processLower = info.processName.toLowerCase()

    for (const sig of KNOWN_BROWSERS) {
      if (processLower.includes(sig.processHint)) {
        let pageTitle = info.title

        // Strip the browser suffix from the title
        if (sig.titleSuffix && pageTitle.endsWith(sig.titleSuffix)) {
          pageTitle = pageTitle.slice(0, -sig.titleSuffix.length)
        }

        return {
          browser: sig.name,
          pageTitle: pageTitle.trim(),
          timestamp: info.timestamp
        }
      }
    }

    return null
  }

  /** Finalize the current session and push to the activity log */
  private _closeCurrentSession(endTimestamp: number): void {
    if (!this._currentSession) return

    this._currentSession.endTime = endTimestamp
    this._activityLog.unshift({ ...this._currentSession })

    // Trim to capacity
    if (this._activityLog.length > MAX_ACTIVITY_HISTORY) {
      this._activityLog.length = MAX_ACTIVITY_HISTORY
    }

    this._currentSession = null
  }
}

// ── Singleton Export ────────────────────────────────────────

export const browserContextTracker = new BrowserContextTracker()
