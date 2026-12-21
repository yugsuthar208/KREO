/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Memory Retrieval Engine
 *  Builds a unified, scored context block from all memory
 *  sub-systems. The output is optimized for injection into
 *  an LLM system prompt.
 * ═══════════════════════════════════════════════════════════════
 */

import { conversationMemory, type ConversationTurn } from './ConversationMemory'
import { semanticMemory, type SemanticFact } from './SemanticMemory'
import { taskMemory, type TaskRecord } from './TaskMemory'
import { episodicMemory, type EpisodicEvent } from './EpisodicMemory'
import { memoryEmbeddingStore } from './MemoryEmbeddingStore'
import { memoryScoringEngine, type MemoryRecord } from './MemoryScoringEngine'

// ─── Types ───────────────────────────────────────────────────

/** Options for tuning context retrieval */
export interface RetrievalOptions {
  /** Max conversation turns to include (default 10) */
  maxConversations?: number
  /** Max semantic facts to include (default 5) */
  maxFacts?: number
  /** Max episodic events to include (default 10) */
  maxEvents?: number
  /** Max active tasks to include (default 10) */
  maxTasks?: number
}

/** The unified memory context returned to callers */
export interface MemoryContext {
  /** Recent conversation turns */
  conversations: ConversationTurn[]
  /** Semantically relevant facts */
  facts: Array<SemanticFact & { score: number }>
  /** Active and pending tasks */
  activeTasks: TaskRecord[]
  /** Recent OS events */
  recentEvents: EpisodicEvent[]
  /**
   * A single concatenated text block suitable for injecting
   * into an LLM system prompt.
   */
  summary: string
}

// ─── Default Options ─────────────────────────────────────────

const DEFAULT_OPTIONS: Required<RetrievalOptions> = {
  maxConversations: 10,
  maxFacts: 5,
  maxEvents: 10,
  maxTasks: 10
}

// ─── MemoryRetrievalEngine ───────────────────────────────────

class MemoryRetrievalEngine {
  /**
   * Retrieve a unified memory context for a given query.
   *
   * Pipeline:
   * 1. Get recent conversation turns
   * 2. Semantic search over facts
   * 3. Get active/pending tasks
   * 4. Get recent episodic events
   * 5. Score & rank all memory entries
   * 6. Build a structured MemoryContext with injectable summary
   *
   * @param query — The user's query / current intent
   * @param options — Tuning knobs for context window sizes
   * @returns A complete MemoryContext
   */
  async retrieveContext(
    query: string,
    options?: RetrievalOptions
  ): Promise<MemoryContext> {
    const opts: Required<RetrievalOptions> = {
      ...DEFAULT_OPTIONS,
      ...options
    }

    // ── 1. Parallel data fetching ────────────────────────

    const [conversations, rawFacts, activeTasks, recentEvents] = await Promise.all([
      conversationMemory.getRecentTurns(opts.maxConversations),
      semanticMemory.recallFacts(query, opts.maxFacts),
      taskMemory.getActiveTasks(),
      episodicMemory.getRecentEvents(opts.maxEvents)
    ])

    // ── 2. Score facts using the scoring engine ──────────

    let scoredFacts = rawFacts
    try {
      const queryEmbedding = await memoryEmbeddingStore.embed(query)

      // Convert facts to MemoryRecords for scoring
      const memoryRecords: MemoryRecord[] = rawFacts.map((f) => ({
        id: f.id,
        text: f.fact,
        embedding: f.embedding,
        type: 'fact' as const,
        importance: f.importance,
        timestamp: f.timestamp,
        metadata: { category: f.category }
      }))

      const ranked = memoryScoringEngine.rankMemories(
        memoryRecords,
        query,
        queryEmbedding,
        opts.maxFacts
      )

      // Rebuild scored facts with composite scores
      scoredFacts = ranked.map((r) => {
        const original = rawFacts.find((f) => f.id === r.memory.id)
        return original
          ? { ...original, score: r.score.composite }
          : { ...rawFacts[0], score: r.score.composite }
      }).filter(Boolean)
    } catch {
      // If scoring fails, fall back to raw cosine scores
    }

    // ── 3. Cap tasks to maxTasks ─────────────────────────

    const cappedTasks = activeTasks.slice(0, opts.maxTasks)

    // ── 4. Build injectable summary ──────────────────────

    const summary = this.buildSummary(conversations, scoredFacts, cappedTasks, recentEvents)

    return {
      conversations,
      facts: scoredFacts,
      activeTasks: cappedTasks,
      recentEvents,
      summary
    }
  }

  // ─── Summary Builder ────────────────────────────────────

  /**
   * Builds a single text block from all memory sources.
   * Designed to be prepended to an LLM system prompt.
   */
  private buildSummary(
    conversations: ConversationTurn[],
    facts: Array<SemanticFact & { score: number }>,
    tasks: TaskRecord[],
    events: EpisodicEvent[]
  ): string {
    const sections: string[] = []

    // ── Conversation context ─────────────────────────────

    if (conversations.length > 0) {
      const turnLines = conversations.map((t) => {
        const role = t.role === 'user' ? 'USER' : 'KREO'
        const content = t.content.length > 200
          ? t.content.substring(0, 200) + '…'
          : t.content
        return `  [${role}] ${content}`
      })
      sections.push(`[RECENT CONVERSATION]\n${turnLines.join('\n')}`)
    }

    // ── Known facts ──────────────────────────────────────

    if (facts.length > 0) {
      const factLines = facts.map((f) =>
        `  • [${f.category}] ${f.fact} (relevance: ${(f.score * 100).toFixed(0)}%)`
      )
      sections.push(`[RELEVANT KNOWLEDGE]\n${factLines.join('\n')}`)
    }

    // ── Active tasks ─────────────────────────────────────

    if (tasks.length > 0) {
      const taskLines = tasks.map((t) =>
        `  • [${t.priority.toUpperCase()}/${t.status.toUpperCase()}] ${t.description}`
      )
      sections.push(`[ACTIVE TASKS]\n${taskLines.join('\n')}`)
    }

    // ── Recent events ────────────────────────────────────

    if (events.length > 0) {
      const eventLines = events.slice(0, 5).map((e) => {
        const ago = this.formatTimeAgo(e.timestamp)
        return `  • [${e.type}] ${e.description} (${ago})`
      })
      sections.push(`[RECENT EVENTS]\n${eventLines.join('\n')}`)
    }

    if (sections.length === 0) {
      return '[MEMORY CONTEXT] No relevant context available.'
    }

    return `[MEMORY CONTEXT — ${new Date().toISOString()}]\n${sections.join('\n\n')}`
  }

  /**
   * Format a timestamp as a human-readable "X ago" string.
   */
  private formatTimeAgo(timestampMs: number): string {
    const elapsed = Date.now() - timestampMs
    const seconds = Math.floor(elapsed / 1000)
    if (seconds < 60) return `${seconds}s ago`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    return `${days}d ago`
  }
}

// ─── Singleton Export ────────────────────────────────────────

export const memoryRetrievalEngine = new MemoryRetrievalEngine()
export default MemoryRetrievalEngine
