/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Embedding Vector Store
 *  Local-first semantic embeddings via @xenova/transformers
 *  Model: Xenova/all-MiniLM-L6-v2 (384-dim)
 * ═══════════════════════════════════════════════════════════════
 */

import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

// ─── Types ───────────────────────────────────────────────────

/** A single vector entry persisted to disk */
export interface VectorEntry {
  /** Unique identifier */
  id: string
  /** Original text that was embedded */
  text: string
  /** 384-dimensional embedding vector */
  embedding: number[]
  /** Arbitrary metadata attached to this entry */
  metadata: Record<string, unknown>
  /** Unix epoch ms when this entry was created */
  createdAt: number
}

/** Search result with similarity score */
export interface VectorSearchResult {
  id: string
  text: string
  score: number
  metadata: Record<string, unknown>
}

// ─── Pipeline Cache (lazy singleton) ─────────────────────────

type PipelineFunction = (text: string) => Promise<{ data: Float32Array | number[] }>

let _pipeline: PipelineFunction | null = null
let _pipelineInitPromise: Promise<PipelineFunction> | null = null

// ─── Utility: Cosine Similarity ──────────────────────────────

/**
 * Computes cosine similarity between two vectors.
 * Returns a value in [-1, 1] where 1 = identical direction.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0

  let dotProduct = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB)
  if (denominator === 0) return 0

  return dotProduct / denominator
}

// ─── MemoryEmbeddingStore ────────────────────────────────────

class MemoryEmbeddingStore {
  private vectors: VectorEntry[] = []
  private vectorsPath: string = ''
  private initialized = false
  private dirty = false
  private flushTimer: ReturnType<typeof setTimeout> | null = null

  /** Debounce interval for disk writes (ms) */
  private static readonly FLUSH_INTERVAL_MS = 2000

  /**
   * Lazy-load the @xenova/transformers pipeline and hydrate
   * the in-memory vector store from disk.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    const memoryDir = path.join(app.getPath('userData'), 'KreoMemory')
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true })
    }
    this.vectorsPath = path.join(memoryDir, 'vectors.json')

    // Hydrate from disk
    this.vectors = this.loadFromDisk()

    // Warm up embedding pipeline (non-blocking — errors caught at embed-time)
    this.getOrCreatePipeline().catch(() => {
      /* pipeline will retry on next embed() call */
    })

    this.initialized = true
    console.log(`[KREO-MEM] EmbeddingStore initialized — ${this.vectors.length} vectors loaded`)
  }

  // ─── Embedding ──────────────────────────────────────────

  /**
   * Generate a 384-dimensional embedding vector for the given text.
   * @param text — Input text to embed
   * @returns Normalized embedding vector
   */
  async embed(text: string): Promise<number[]> {
    const pipeline = await this.getOrCreatePipeline()
    const output = await pipeline(text)
    return Array.from(output.data)
  }

  // ─── CRUD ───────────────────────────────────────────────

  /**
   * Embed text and persist it as a vector entry.
   * @param id — Unique identifier for this entry
   * @param text — Text content to embed and store
   * @param metadata — Arbitrary metadata to attach
   */
  async store(id: string, text: string, metadata: Record<string, unknown> = {}): Promise<void> {
    await this.ensureInitialized()

    const embedding = await this.embed(text)
    const existingIdx = this.vectors.findIndex((v) => v.id === id)

    const entry: VectorEntry = {
      id,
      text,
      embedding,
      metadata,
      createdAt: Date.now()
    }

    if (existingIdx >= 0) {
      this.vectors[existingIdx] = entry
    } else {
      this.vectors.push(entry)
    }

    this.scheduleDiskFlush()
  }

  /**
   * Semantic search: find the top-K most similar entries to a query.
   * @param query — Natural language query
   * @param topK — Maximum number of results (default 5)
   * @returns Ranked results with cosine similarity scores
   */
  async search(
    query: string,
    topK: number = 5
  ): Promise<VectorSearchResult[]> {
    await this.ensureInitialized()

    if (this.vectors.length === 0) return []

    const queryEmbedding = await this.embed(query)

    const scored = this.vectors.map((entry) => ({
      id: entry.id,
      text: entry.text,
      score: cosineSimilarity(queryEmbedding, entry.embedding),
      metadata: entry.metadata
    }))

    // Sort descending by score, take topK
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, topK)
  }

  /**
   * Search using a pre-computed embedding vector (avoids redundant embed calls).
   * @param queryEmbedding — Pre-computed query embedding
   * @param topK — Maximum number of results
   */
  searchByEmbedding(queryEmbedding: number[], topK: number = 5): VectorSearchResult[] {
    if (this.vectors.length === 0) return []

    const scored = this.vectors.map((entry) => ({
      id: entry.id,
      text: entry.text,
      score: cosineSimilarity(queryEmbedding, entry.embedding),
      metadata: entry.metadata
    }))

    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, topK)
  }

  /**
   * Remove a vector entry by ID.
   * @param id — The entry ID to delete
   */
  async delete(id: string): Promise<boolean> {
    await this.ensureInitialized()

    const idx = this.vectors.findIndex((v) => v.id === id)
    if (idx < 0) return false

    this.vectors.splice(idx, 1)
    this.scheduleDiskFlush()
    return true
  }

  /**
   * Retrieve a vector entry by ID (without search scoring).
   */
  getById(id: string): VectorEntry | undefined {
    return this.vectors.find((v) => v.id === id)
  }

  /**
   * Total number of stored vectors.
   */
  get count(): number {
    return this.vectors.length
  }

  // ─── Pipeline Management ────────────────────────────────

  /**
   * Returns the singleton transformer pipeline, creating it on first call.
   * Uses a deduplication promise to prevent concurrent init races.
   */
  private async getOrCreatePipeline(): Promise<PipelineFunction> {
    if (_pipeline) return _pipeline

    if (_pipelineInitPromise) return _pipelineInitPromise

    _pipelineInitPromise = (async () => {
      try {
        console.log('[KREO-MEM] Loading Xenova/all-MiniLM-L6-v2 pipeline…')
        const { pipeline } = await import('@xenova/transformers')
        const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')

        // Wrap in a typed function
        const pipelineFn: PipelineFunction = async (text: string) => {
          const result = await extractor(text, { pooling: 'mean', normalize: true })
          return { data: result.data as Float32Array }
        }

        _pipeline = pipelineFn
        console.log('[KREO-MEM] Embedding pipeline ready ✓')
        return pipelineFn
      } catch (err) {
        _pipelineInitPromise = null // Allow retry
        throw err
      }
    })()

    return _pipelineInitPromise
  }

  // ─── Disk Persistence ───────────────────────────────────

  private loadFromDisk(): VectorEntry[] {
    try {
      if (!fs.existsSync(this.vectorsPath)) return []
      const raw = fs.readFileSync(this.vectorsPath, 'utf-8')
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed as VectorEntry[]
    } catch (err) {
      console.error('[KREO-MEM] Failed to load vectors from disk:', err)
      return []
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.vectorsPath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(this.vectorsPath, JSON.stringify(this.vectors), 'utf-8')
      this.dirty = false
    } catch (err) {
      console.error('[KREO-MEM] Failed to persist vectors:', err)
    }
  }

  /**
   * Debounced disk flush — coalesces rapid writes into a single I/O op.
   */
  private scheduleDiskFlush(): void {
    this.dirty = true
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => {
      if (this.dirty) this.saveToDisk()
    }, MemoryEmbeddingStore.FLUSH_INTERVAL_MS)
  }

  /**
   * Force an immediate disk write (e.g. before app quit).
   */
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

  /**
   * Generate a unique ID using Node's crypto module.
   */
  static generateId(): string {
    return crypto.randomUUID()
  }
}

// ─── Singleton Export ────────────────────────────────────────

export const memoryEmbeddingStore = new MemoryEmbeddingStore()
export default MemoryEmbeddingStore
