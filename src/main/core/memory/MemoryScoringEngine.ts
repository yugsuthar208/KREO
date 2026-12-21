/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Memory Scoring Engine
 *  Multi-factor scoring: recency × relevance × importance
 *  Used by the retrieval engine to rank memories before context
 *  injection into the LLM system prompt.
 * ═══════════════════════════════════════════════════════════════
 */

import { cosineSimilarity } from './MemoryEmbeddingStore'

// ─── Types ───────────────────────────────────────────────────

/** Supported memory classification types */
export type MemoryType = 'task' | 'decision' | 'conversation' | 'event' | 'fact' | 'custom'

/** A scored memory record — the universal memory unit */
export interface MemoryRecord {
  /** Unique identifier */
  id: string
  /** Original text content */
  text: string
  /** Pre-computed embedding vector (384-dim) */
  embedding: number[]
  /** Memory classification type */
  type: MemoryType
  /** Manual importance override (0.0 – 1.0) */
  importance: number
  /** Unix epoch ms when this memory was created */
  timestamp: number
  /** Arbitrary metadata */
  metadata: Record<string, unknown>
}

/** Breakdown of individual score components (useful for debugging) */
export interface ScoreBreakdown {
  /** Final composite score */
  composite: number
  /** Recency sub-score (0 – 1) */
  recency: number
  /** Relevance sub-score (0 – 1) */
  relevance: number
  /** Importance sub-score (0 – 1) */
  importance: number
}

// ─── Constants ───────────────────────────────────────────────

/** Exponential decay half-life in milliseconds (7 days) */
const RECENCY_HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000

/** Weight distribution for composite score (must sum to 1.0) */
const SCORE_WEIGHTS = {
  recency: 0.2,
  relevance: 0.5,
  importance: 0.3
} as const

/** Importance multiplier by memory type */
const TYPE_WEIGHT_MAP: Record<MemoryType, number> = {
  task: 1.0,
  decision: 0.9,
  conversation: 0.7,
  event: 0.5,
  fact: 0.8,
  custom: 0.6
}

// ─── MemoryScoringEngine ─────────────────────────────────────

class MemoryScoringEngine {
  /**
   * Compute a composite score for a memory record against a query.
   *
   * @param memory — The memory record to score
   * @param _query — The raw query text (unused directly; embedding used instead)
   * @param queryEmbedding — Pre-computed embedding of the query
   * @returns Composite score in [0, 1]
   */
  score(memory: MemoryRecord, _query: string, queryEmbedding: number[]): number {
    const breakdown = this.scoreDetailed(memory, _query, queryEmbedding)
    return breakdown.composite
  }

  /**
   * Compute a detailed score breakdown for debugging / telemetry.
   *
   * @param memory — The memory record to score
   * @param _query — The raw query text
   * @param queryEmbedding — Pre-computed embedding of the query
   * @returns Full score breakdown with individual components
   */
  scoreDetailed(
    memory: MemoryRecord,
    _query: string,
    queryEmbedding: number[]
  ): ScoreBreakdown {
    const recency = this.computeRecencyScore(memory.timestamp)
    const relevance = this.computeRelevanceScore(memory.embedding, queryEmbedding)
    const importance = this.computeImportanceScore(memory.type, memory.importance)

    const composite =
      SCORE_WEIGHTS.recency * recency +
      SCORE_WEIGHTS.relevance * relevance +
      SCORE_WEIGHTS.importance * importance

    return {
      composite: Math.max(0, Math.min(1, composite)),
      recency,
      relevance,
      importance
    }
  }

  /**
   * Batch-score and rank multiple memory records.
   * Returns them sorted by composite score (descending).
   *
   * @param memories — Array of memory records
   * @param query — Query text
   * @param queryEmbedding — Pre-computed query embedding
   * @param topK — Maximum results to return
   */
  rankMemories(
    memories: MemoryRecord[],
    query: string,
    queryEmbedding: number[],
    topK: number = 10
  ): Array<{ memory: MemoryRecord; score: ScoreBreakdown }> {
    const scored = memories.map((memory) => ({
      memory,
      score: this.scoreDetailed(memory, query, queryEmbedding)
    }))

    scored.sort((a, b) => b.score.composite - a.score.composite)
    return scored.slice(0, topK)
  }

  // ─── Sub-Scorers ────────────────────────────────────────

  /**
   * Exponential decay based on time elapsed.
   * Score = 0.5^(elapsed / halfLife)
   * At t=0 → 1.0, at t=7days → 0.5, at t=14days → 0.25
   */
  private computeRecencyScore(timestampMs: number): number {
    const elapsed = Date.now() - timestampMs
    if (elapsed <= 0) return 1.0
    return Math.pow(0.5, elapsed / RECENCY_HALF_LIFE_MS)
  }

  /**
   * Cosine similarity between memory and query embeddings.
   * Clamped to [0, 1] (negative similarity treated as 0).
   */
  private computeRelevanceScore(
    memoryEmbedding: number[],
    queryEmbedding: number[]
  ): number {
    if (!memoryEmbedding?.length || !queryEmbedding?.length) return 0
    const similarity = cosineSimilarity(memoryEmbedding, queryEmbedding)
    return Math.max(0, similarity)
  }

  /**
   * Importance score combines the type-based weight with
   * any manual importance override.
   */
  private computeImportanceScore(type: MemoryType, manualImportance: number): number {
    const typeWeight = TYPE_WEIGHT_MAP[type] ?? 0.5
    const clamped = Math.max(0, Math.min(1, manualImportance))
    // Blend: 60% type weight, 40% manual override
    return typeWeight * 0.6 + clamped * 0.4
  }
}

// ─── Singleton Export ────────────────────────────────────────

export const memoryScoringEngine = new MemoryScoringEngine()
export default MemoryScoringEngine
