/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Conversation Memory
 *  Manages dialogue history with session-based grouping
 *  and extractive auto-summarization.
 * ═══════════════════════════════════════════════════════════════
 */

import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

// ─── Types ───────────────────────────────────────────────────

/** A single conversation turn */
export interface ConversationTurn {
  /** Unique turn identifier */
  id: string
  /** Session group ID (auto-generated from date if not provided) */
  sessionId: string
  /** Who spoke */
  role: 'user' | 'kreo'
  /** Message content */
  content: string
  /** Unix epoch ms */
  timestamp: number
}

// ─── ConversationMemory ──────────────────────────────────────

class ConversationMemory {
  private turns: ConversationTurn[] = []
  private filePath: string = ''
  private initialized = false
  private dirty = false
  private flushTimer: ReturnType<typeof setTimeout> | null = null

  private static readonly FLUSH_INTERVAL_MS = 1500

  /**
   * Initialize the conversation memory store.
   * Loads existing conversation data from disk.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    const memoryDir = path.join(app.getPath('userData'), 'KreoMemory')
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true })
    }

    this.filePath = path.join(memoryDir, 'conversations.json')
    this.turns = this.loadFromDisk()
    this.initialized = true
    console.log(`[KREO-MEM] ConversationMemory initialized — ${this.turns.length} turns loaded`)
  }

  /**
   * Record a new conversation turn.
   *
   * @param role — 'user' or 'kreo'
   * @param content — The message text
   * @param sessionId — Optional session grouping ID. Auto-generated from today's date if omitted.
   * @returns The created ConversationTurn
   */
  async addTurn(
    role: 'user' | 'kreo',
    content: string,
    sessionId?: string
  ): Promise<ConversationTurn> {
    await this.ensureInitialized()

    const turn: ConversationTurn = {
      id: crypto.randomUUID(),
      sessionId: sessionId || this.generateSessionId(),
      role,
      content,
      timestamp: Date.now()
    }

    this.turns.push(turn)
    this.scheduleDiskFlush()
    return turn
  }

  /**
   * Get the most recent conversation turns across all sessions.
   *
   * @param limit — Maximum number of turns to return (default 10)
   * @returns Turns sorted newest-first
   */
  async getRecentTurns(limit: number = 10): Promise<ConversationTurn[]> {
    await this.ensureInitialized()

    // Already stored chronologically; slice from the end
    const startIdx = Math.max(0, this.turns.length - limit)
    return this.turns.slice(startIdx)
  }

  /**
   * Get all turns belonging to a specific session.
   *
   * @param sessionId — The session ID to filter by
   * @returns Turns for that session in chronological order
   */
  async getSessionHistory(sessionId: string): Promise<ConversationTurn[]> {
    await this.ensureInitialized()
    return this.turns.filter((t) => t.sessionId === sessionId)
  }

  /**
   * Generate an extractive summary of a session.
   * Picks the first sentence of each turn to form a condensed overview.
   *
   * @param sessionId — The session to summarize
   * @returns A concatenated summary string
   */
  async summarizeSession(sessionId: string): Promise<string> {
    await this.ensureInitialized()

    const sessionTurns = this.turns.filter((t) => t.sessionId === sessionId)
    if (sessionTurns.length === 0) return 'No conversation data for this session.'

    const keyPoints = sessionTurns.map((turn) => {
      const firstSentence = this.extractFirstSentence(turn.content)
      const roleLabel = turn.role === 'user' ? 'USER' : 'KREO'
      return `[${roleLabel}] ${firstSentence}`
    })

    return keyPoints.join('\n')
  }

  /**
   * Get a list of all unique session IDs, sorted newest-first.
   */
  async getSessionIds(): Promise<string[]> {
    await this.ensureInitialized()

    const sessionMap = new Map<string, number>()
    for (const turn of this.turns) {
      const existing = sessionMap.get(turn.sessionId)
      if (!existing || turn.timestamp > existing) {
        sessionMap.set(turn.sessionId, turn.timestamp)
      }
    }

    return Array.from(sessionMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([sid]) => sid)
  }

  /**
   * Total number of stored turns.
   */
  get count(): number {
    return this.turns.length
  }

  // ─── Internal Helpers ───────────────────────────────────

  /**
   * Auto-generate a session ID from the current date.
   * Format: `session-YYYY-MM-DD`
   */
  private generateSessionId(): string {
    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    const dd = String(now.getDate()).padStart(2, '0')
    return `session-${yyyy}-${mm}-${dd}`
  }

  /**
   * Extract the first sentence from text.
   * Falls back to the first 120 characters if no sentence boundary is found.
   */
  private extractFirstSentence(text: string): string {
    const trimmed = text.trim()
    const sentenceEnd = trimmed.search(/[.!?]\s/)
    if (sentenceEnd > 0 && sentenceEnd < 200) {
      return trimmed.substring(0, sentenceEnd + 1)
    }
    // Fallback: truncate
    if (trimmed.length > 120) {
      return trimmed.substring(0, 120) + '…'
    }
    return trimmed
  }

  // ─── Disk Persistence ───────────────────────────────────

  private loadFromDisk(): ConversationTurn[] {
    try {
      if (!fs.existsSync(this.filePath)) return []
      const raw = fs.readFileSync(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as ConversationTurn[]) : []
    } catch (err) {
      console.error('[KREO-MEM] Failed to load conversations:', err)
      return []
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(this.filePath, JSON.stringify(this.turns), 'utf-8')
      this.dirty = false
    } catch (err) {
      console.error('[KREO-MEM] Failed to persist conversations:', err)
    }
  }

  private scheduleDiskFlush(): void {
    this.dirty = true
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => {
      if (this.dirty) this.saveToDisk()
    }, ConversationMemory.FLUSH_INTERVAL_MS)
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

export const conversationMemory = new ConversationMemory()
export default ConversationMemory
