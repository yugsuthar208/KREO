/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Episodic Memory
 *  Builds a timeline of OS events: app opens, file edits,
 *  command runs, errors, task completions, and custom events.
 * ═══════════════════════════════════════════════════════════════
 */

import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

// ─── Types ───────────────────────────────────────────────────

/** Supported episodic event types */
export type EpisodicEventType =
  | 'app_open'
  | 'app_close'
  | 'file_edit'
  | 'command_run'
  | 'error'
  | 'task_complete'
  | 'conversation'
  | 'custom'

/** A single episodic event on the OS timeline */
export interface EpisodicEvent {
  /** Unique event identifier */
  id: string
  /** Event classification */
  type: EpisodicEventType
  /** Human-readable description of what happened */
  description: string
  /** Arbitrary metadata (file paths, command output, etc.) */
  metadata: Record<string, unknown>
  /** Unix epoch ms when the event occurred */
  timestamp: number
}

// ─── EpisodicMemory ──────────────────────────────────────────

class EpisodicMemory {
  private events: EpisodicEvent[] = []
  private filePath: string = ''
  private initialized = false
  private dirty = false
  private flushTimer: ReturnType<typeof setTimeout> | null = null

  private static readonly FLUSH_INTERVAL_MS = 2000
  /** Maximum events to retain in-memory (oldest pruned on overflow) */
  private static readonly MAX_EVENTS = 10000

  /**
   * Initialize the episodic memory store.
   * Loads existing events from disk.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    const memoryDir = path.join(app.getPath('userData'), 'KreoMemory')
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true })
    }

    this.filePath = path.join(memoryDir, 'episodes.json')
    this.events = this.loadFromDisk()
    this.initialized = true
    console.log(`[KREO-MEM] EpisodicMemory initialized — ${this.events.length} events loaded`)
  }

  /**
   * Record a new episodic event on the OS timeline.
   * If the event has no ID, one will be auto-generated.
   * If the event has no timestamp, the current time is used.
   *
   * @param event — The event to record
   * @returns The persisted event (with generated ID/timestamp if needed)
   */
  async recordEvent(event: Partial<EpisodicEvent> & { type: EpisodicEventType; description: string }): Promise<EpisodicEvent> {
    await this.ensureInitialized()

    const fullEvent: EpisodicEvent = {
      id: event.id || crypto.randomUUID(),
      type: event.type,
      description: event.description,
      metadata: event.metadata || {},
      timestamp: event.timestamp || Date.now()
    }

    this.events.push(fullEvent)

    // Prune oldest events if we exceed the cap
    if (this.events.length > EpisodicMemory.MAX_EVENTS) {
      const overflow = this.events.length - EpisodicMemory.MAX_EVENTS
      this.events.splice(0, overflow)
    }

    this.scheduleDiskFlush()
    return fullEvent
  }

  /**
   * Query events within a time range.
   *
   * @param startTime — Start of range (Unix epoch ms, inclusive)
   * @param endTime — End of range (Unix epoch ms, inclusive)
   * @returns Events within the range, sorted chronologically
   */
  async getTimeline(startTime: number, endTime: number): Promise<EpisodicEvent[]> {
    await this.ensureInitialized()

    return this.events.filter(
      (e) => e.timestamp >= startTime && e.timestamp <= endTime
    )
  }

  /**
   * Get the most recent events.
   *
   * @param limit — Maximum number of events (default 10)
   * @returns Events sorted newest-first
   */
  async getRecentEvents(limit: number = 10): Promise<EpisodicEvent[]> {
    await this.ensureInitialized()

    const startIdx = Math.max(0, this.events.length - limit)
    // Return in reverse-chronological order (newest first)
    return this.events.slice(startIdx).reverse()
  }

  /**
   * Full-text search over event descriptions.
   * Case-insensitive substring matching.
   *
   * @param query — Search query string
   * @returns Matching events sorted newest-first
   */
  async searchEvents(query: string): Promise<EpisodicEvent[]> {
    await this.ensureInitialized()

    const lowerQuery = query.toLowerCase()
    const matches = this.events.filter((e) =>
      e.description.toLowerCase().includes(lowerQuery)
    )

    // Return newest first
    return matches.reverse()
  }

  /**
   * Get events filtered by type.
   *
   * @param type — Event type to filter
   * @param limit — Max results
   */
  async getEventsByType(type: EpisodicEventType, limit: number = 50): Promise<EpisodicEvent[]> {
    await this.ensureInitialized()

    const matches = this.events.filter((e) => e.type === type)
    const startIdx = Math.max(0, matches.length - limit)
    return matches.slice(startIdx).reverse()
  }

  /**
   * Total number of stored events.
   */
  get count(): number {
    return this.events.length
  }

  // ─── Disk Persistence ───────────────────────────────────

  private loadFromDisk(): EpisodicEvent[] {
    try {
      if (!fs.existsSync(this.filePath)) return []
      const raw = fs.readFileSync(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as EpisodicEvent[]) : []
    } catch (err) {
      console.error('[KREO-MEM] Failed to load episodes:', err)
      return []
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(this.filePath, JSON.stringify(this.events), 'utf-8')
      this.dirty = false
    } catch (err) {
      console.error('[KREO-MEM] Failed to persist episodes:', err)
    }
  }

  private scheduleDiskFlush(): void {
    this.dirty = true
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => {
      if (this.dirty) this.saveToDisk()
    }, EpisodicMemory.FLUSH_INTERVAL_MS)
  }

  /** Force-flush to disk (e.g. before app quit). */
  flushSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    if (this.dirty) this.saveToDisk()
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) await this.initialize()
  }
}

// ─── Singleton Export ────────────────────────────────────────

export const episodicMemory = new EpisodicMemory()
export default EpisodicMemory
