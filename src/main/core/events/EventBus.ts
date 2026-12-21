/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SYSTEM EVENT BUS
 * ═══════════════════════════════════════════════════════════════════════════════
 * Centralized pub/sub message broker for system-wide event propagation.
 * Facilitates low-latency communication across main process modules and
 * bridges main process events to the renderer process (React layers).
 *
 * @module EventBus
 * @author KREO Neural OS
 */

import { EventEmitter } from 'events'
import { ipcMain, BrowserWindow } from 'electron'
import crypto from 'crypto'

export type SystemEventType =
  | 'engine-booted'
  | 'window-changed'
  | 'file-changed'
  | 'agent-status-changed'
  | 'task-completed'
  | 'error-detected'
  | 'telemetry-updated'
  | 'permission-requested'
  | 'permission-resolved'
  | 'kernel-telemetry'
  | 'safety-trigger'
  | 'system-emergency-stop'
  | 'system-automation-paused'
  | 'system-automation-resumed'
  | 'theme-toggle-requested'
  | 'hci-state-changed'
  | 'system-log'
  | 'user-action-captured'

export interface SystemEvent {
  readonly id: string
  readonly type: SystemEventType
  readonly timestamp: number
  readonly payload: unknown
}

class EventBus extends EventEmitter {
  private static instance: EventBus | null = null
  private readonly history: SystemEvent[] = []
  private readonly maxHistory = 100
  private totalEventsEmitted = 0

  private constructor() {
    super()
    this.setMaxListeners(150)
    this.registerIPCHandlers()
  }

  public static getInstance(): EventBus {
    if (!EventBus.instance) {
      EventBus.instance = new EventBus()
    }
    return EventBus.instance
  }

  /**
   * Subscribe to a system-wide event.
   * Returns a cleanup function to unsubscribe.
   */
  public subscribe(type: SystemEventType, callback: (payload: any) => void): () => void {
    this.on(type, callback)
    return () => {
      this.off(type, callback)
    }
  }

  /**
   * Emit a system-wide event.
   * Propagates locally and broadcasts to all active renderer processes.
   */
  public emitEvent(type: SystemEventType, payload: unknown): void {
    const event: SystemEvent = {
      id: crypto.randomUUID(),
      type,
      timestamp: Date.now(),
      payload
    }
    this.totalEventsEmitted++;

    // Add to circular history buffer
    this.history.push(event)
    if (this.history.length > this.maxHistory) {
      this.history.shift()
    }

    // Emit locally in Main Process
    this.emit(type, event.payload)

    // Forward to Renderer Process(es)
    try {
      const windows = BrowserWindow.getAllWindows()
      for (const win of windows) {
        if (!win.isDestroyed()) {
          win.webContents.send('system-event-bus-broadcast', event)
        }
      }
    } catch (err) {
      console.error('[EventBus] Failed to forward event to renderer:', err)
    }
  }

  /**
   * Retrieve historical events.
   */
  public getHistory(limit = 50): SystemEvent[] {
    const clamped = Math.max(1, Math.min(limit, this.maxHistory))
    return this.history.slice(-clamped)
  }

  /**
   * Clear event history.
   */
  public clearHistory(): void {
    this.history.length = 0
  }

  /**
   * Register IPC handlers for renderer-initiated event operations.
   */
  private registerIPCHandlers(): void {
    ipcMain.handle('event-bus-get-history', (_event, limit?: number) => {
      return this.getHistory(limit)
    })

    ipcMain.on('event-bus-emit', (_event, { type, payload }: { type: SystemEventType; payload: unknown }) => {
      console.log('[EVENT_BUS] IPC handlers registered — 3 channels active')
      this.emitEvent(type, payload)
    })
  }

  public getHealth() {
    return {
      status: 'healthy',
      totalEventsEmitted: this.totalEventsEmitted,
      activeListeners: this.eventNames().reduce((sum, name) => sum + this.listenerCount(name), 0),
      uptime: process.uptime()
    }
  }
}

export const eventBus = EventBus.getInstance()
export default eventBus
