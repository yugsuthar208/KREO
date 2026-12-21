/**
 * ═══════════════════════════════════════════════════════════
 *  KREO Context Engine — Active Window Tracker
 *  Continuously polls the focused OS window via
 *  node-window-manager. Maintains a circular buffer of the
 *  last 50 states and emits 'window-changed' events.
 * ═══════════════════════════════════════════════════════════
 */

import { EventEmitter } from 'events'

// ── Types ──────────────────────────────────────────────────

/** Snapshot of a single focused-window observation */
export interface ActiveWindowInfo {
  /** Executable / process name (e.g. "Code.exe") */
  processName: string
  /** Window title bar text */
  title: string
  /** Full path to the process binary */
  path: string
  /** Unix-epoch ms when this observation was captured */
  timestamp: number
}

// ── Native binding (CommonJS require — no ESM export) ──────

interface NativeWindowHandle {
  getTitle(): string
  path: string
  processId: number
}

interface WindowManagerBinding {
  getActiveWindow(): NativeWindowHandle | null
}

let windowManager: WindowManagerBinding | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const nwm = require('node-window-manager')
  windowManager = nwm.windowManager as WindowManagerBinding
} catch {
  // node-window-manager not available — tracker will return nulls
  console.warn('[ActiveWindowTracker] node-window-manager unavailable — window tracking disabled')
}

// ── Constants ──────────────────────────────────────────────

const BUFFER_CAPACITY = 50

// ── Tracker Implementation ─────────────────────────────────

export class ActiveWindowTracker extends EventEmitter {
  /** Circular buffer storing the last N window observations */
  private _buffer: ActiveWindowInfo[] = []
  /** Pointer to the next write slot in the circular buffer */
  private _writeIndex = 0
  /** Total number of items written (may exceed capacity) */
  private _totalWrites = 0
  /** Handle returned by setInterval */
  private _intervalHandle: ReturnType<typeof setInterval> | null = null
  /** The most recently observed window (deduplication) */
  private _currentWindow: ActiveWindowInfo | null = null

  constructor() {
    super()
    this._buffer = new Array<ActiveWindowInfo>(BUFFER_CAPACITY)
  }

  // ── Public API ─────────────────────────────────────────

  /**
   * Begin polling the active window at the given interval.
   * @param intervalMs  Polling period in milliseconds (default 2 000 ms)
   */
  startTracking(intervalMs: number = 2000): void {
    if (this._intervalHandle) return // already tracking

    // Immediate first poll, then periodic
    this._poll()
    this._intervalHandle = setInterval(() => this._poll(), intervalMs)
  }

  /** Stop the polling interval. */
  stopTracking(): void {
    if (this._intervalHandle) {
      clearInterval(this._intervalHandle)
      this._intervalHandle = null
    }
  }

  /**
   * Snapshot the currently focused window.
   * Returns `null` if tracking has not yet captured a state or
   * the native module is unavailable.
   */
  getActiveWindow(): ActiveWindowInfo | null {
    return this._currentWindow
  }

  /**
   * Retrieve the N most-recent window observations,
   * ordered newest-first.
   * @param limit  Maximum entries to return (clamped to buffer size)
   */
  getWindowHistory(limit: number = 10): ActiveWindowInfo[] {
    const count = Math.min(limit, this._totalWrites, BUFFER_CAPACITY)
    const result: ActiveWindowInfo[] = []

    for (let i = 0; i < count; i++) {
      // Walk backwards from the most recent write
      let idx = this._writeIndex - 1 - i
      if (idx < 0) idx += BUFFER_CAPACITY
      const entry = this._buffer[idx]
      if (entry) result.push(entry)
    }

    return result
  }

  /** Whether the tracker is currently polling */
  get isTracking(): boolean {
    return this._intervalHandle !== null
  }

  // ── Internals ──────────────────────────────────────────

  /** Single poll cycle — read native window, push into buffer, emit if changed */
  private _poll(): void {
    try {
      const info = this._readNativeWindow()
      if (!info) return

      // Deduplicate: only record + emit when the window actually changes
      const changed =
        !this._currentWindow ||
        this._currentWindow.processName !== info.processName ||
        this._currentWindow.title !== info.title

      // Always update the timestamp on the current window
      this._currentWindow = info

      if (changed) {
        this._pushToBuffer(info)
        this.emit('window-changed', info)
      }
    } catch (err) {
      // Never crash the main process
      console.error('[ActiveWindowTracker] poll error:', err)
    }
  }

  /** Read the focused window from the native module */
  private _readNativeWindow(): ActiveWindowInfo | null {
    if (!windowManager) return null

    try {
      const win = windowManager.getActiveWindow()
      if (!win) return null

      const title = win.getTitle?.() ?? ''
      const windowPath = win.path ?? ''
      const processName = this._extractProcessName(windowPath)

      return {
        processName,
        title,
        path: windowPath,
        timestamp: Date.now()
      }
    } catch {
      return null
    }
  }

  /** Extract the executable filename from a full binary path */
  private _extractProcessName(fullPath: string): string {
    if (!fullPath) return 'unknown'
    // Works for both Windows backslash and Unix forward-slash paths
    const segments = fullPath.replace(/\\/g, '/').split('/')
    return segments[segments.length - 1] || 'unknown'
  }

  /** Write an entry into the circular buffer */
  private _pushToBuffer(info: ActiveWindowInfo): void {
    this._buffer[this._writeIndex] = info
    this._writeIndex = (this._writeIndex + 1) % BUFFER_CAPACITY
    this._totalWrites++
  }
}

// ── Singleton Export ────────────────────────────────────────

export const activeWindowTracker = new ActiveWindowTracker()
