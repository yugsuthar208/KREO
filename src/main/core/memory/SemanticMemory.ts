/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Semantic Memory
 *  Manages conceptual knowledge: facts, categories, and
 *  an aggregated user profile. Uses MemoryEmbeddingStore for
 *  vector operations.
 * ═══════════════════════════════════════════════════════════════
 */

import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { memoryEmbeddingStore } from './MemoryEmbeddingStore'

// ─── Types ───────────────────────────────────────────────────

/** A stored semantic fact with embedding */
export interface SemanticFact {
  /** Unique fact identifier */
  id: string
  /** The fact content */
  fact: string
  /** Classification category (e.g., 'preference', 'knowledge', 'skill') */
  category: string
  /** Importance weight (0.0 – 1.0) */
  importance: number
  /** Pre-computed embedding vector */
  embedding: number[]
  /** Unix epoch ms when stored */
  timestamp: number
}

/** Aggregated user profile built from semantic facts */
export interface UserProfile {
  /** User's display name */
  name: string
  /** Key-value preference map */
  preferences: Record<string, string>
  /** Known skills and competencies */
  skills: string[]
  /** Active projects */
  projects: string[]
}

// ─── Default Profile ─────────────────────────────────────────

const DEFAULT_PROFILE: UserProfile = {
  name: '',
  preferences: {},
  skills: [],
  projects: []
}

// ─── SemanticMemory ──────────────────────────────────────────

class SemanticMemory {
  private facts: SemanticFact[] = []
  private profile: UserProfile = { ...DEFAULT_PROFILE }
  private factsPath: string = ''
  private profilePath: string = ''
  private initialized = false
  private dirtyFacts = false
  private dirtyProfile = false
  private flushTimer: ReturnType<typeof setTimeout> | null = null

  private static readonly FLUSH_INTERVAL_MS = 2000

  /**
   * Initialize semantic memory.
   * Loads facts and user profile from disk.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    const memoryDir = path.join(app.getPath('userData'), 'KreoMemory')
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true })
    }

    this.factsPath = path.join(memoryDir, 'semantic.json')
    this.profilePath = path.join(memoryDir, 'profile.json')

    this.facts = this.loadJson<SemanticFact[]>(this.factsPath, [])
    this.profile = this.loadJson<UserProfile>(this.profilePath, { ...DEFAULT_PROFILE })

    // Ensure the embedding store is ready
    await memoryEmbeddingStore.initialize()

    this.initialized = true
    console.log(
      `[KREO-MEM] SemanticMemory initialized — ${this.facts.length} facts, ` +
      `profile: "${this.profile.name || 'unnamed'}"`
    )
  }

  // ─── Fact Operations ────────────────────────────────────

  /**
   * Store a new semantic fact with auto-generated embedding.
   *
   * @param fact — The fact content
   * @param category — Classification category
   * @param importance — Importance weight (0.0 – 1.0)
   * @returns The stored SemanticFact
   */
  async storeFact(
    fact: string,
    category: string,
    importance: number = 0.5
  ): Promise<SemanticFact> {
    await this.ensureInitialized()

    const embedding = await memoryEmbeddingStore.embed(fact)

    const entry: SemanticFact = {
      id: crypto.randomUUID(),
      fact,
      category,
      importance: Math.max(0, Math.min(1, importance)),
      embedding,
      timestamp: Date.now()
    }

    this.facts.push(entry)

    // Also store in the global embedding store for cross-module search
    await memoryEmbeddingStore.store(
      `fact-${entry.id}`,
      fact,
      { type: 'fact', category, importance: entry.importance }
    )

    this.dirtyFacts = true
    this.scheduleDiskFlush()
    return entry
  }

  /**
   * Semantic search over stored facts.
   *
   * @param query — Natural language query
   * @param topK — Maximum results (default 5)
   * @returns Ranked facts with similarity scores
   */
  async recallFacts(
    query: string,
    topK: number = 5
  ): Promise<Array<SemanticFact & { score: number }>> {
    await this.ensureInitialized()

    if (this.facts.length === 0) return []

    const queryEmbedding = await memoryEmbeddingStore.embed(query)

    const scored = this.facts.map((fact) => {
      let score = 0
      if (fact.embedding?.length && queryEmbedding.length) {
        // Inline cosine similarity for performance
        let dot = 0, normA = 0, normB = 0
        for (let i = 0; i < queryEmbedding.length; i++) {
          dot += queryEmbedding[i] * (fact.embedding[i] || 0)
          normA += queryEmbedding[i] * queryEmbedding[i]
          normB += (fact.embedding[i] || 0) * (fact.embedding[i] || 0)
        }
        const denom = Math.sqrt(normA) * Math.sqrt(normB)
        score = denom > 0 ? dot / denom : 0
      }
      return { ...fact, score }
    })

    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, topK)
  }

  /**
   * Get all facts in a specific category.
   */
  async getFactsByCategory(category: string): Promise<SemanticFact[]> {
    await this.ensureInitialized()
    return this.facts.filter((f) => f.category === category)
  }

  /**
   * Delete a fact by ID.
   */
  async deleteFact(factId: string): Promise<boolean> {
    await this.ensureInitialized()

    const idx = this.facts.findIndex((f) => f.id === factId)
    if (idx < 0) return false

    this.facts.splice(idx, 1)
    await memoryEmbeddingStore.delete(`fact-${factId}`)

    this.dirtyFacts = true
    this.scheduleDiskFlush()
    return true
  }

  // ─── User Profile ───────────────────────────────────────

  /**
   * Get the aggregated user profile.
   */
  async getUserProfile(): Promise<UserProfile> {
    await this.ensureInitialized()
    return { ...this.profile }
  }

  /**
   * Merge partial updates into the user profile.
   *
   * @param updates — Partial profile fields to merge
   */
  async updateUserProfile(updates: Partial<UserProfile>): Promise<UserProfile> {
    await this.ensureInitialized()

    if (updates.name !== undefined) {
      this.profile.name = updates.name
    }

    if (updates.preferences) {
      this.profile.preferences = {
        ...this.profile.preferences,
        ...updates.preferences
      }
    }

    if (updates.skills) {
      // Deduplicate skills
      const skillSet = new Set([...this.profile.skills, ...updates.skills])
      this.profile.skills = Array.from(skillSet)
    }

    if (updates.projects) {
      // Deduplicate projects
      const projectSet = new Set([...this.profile.projects, ...updates.projects])
      this.profile.projects = Array.from(projectSet)
    }

    this.dirtyProfile = true
    this.scheduleDiskFlush()
    return { ...this.profile }
  }

  /**
   * Total number of stored facts.
   */
  get factCount(): number {
    return this.facts.length
  }

  // ─── Disk Persistence ───────────────────────────────────

  private loadJson<T>(filePath: string, fallback: T): T {
    try {
      if (!fs.existsSync(filePath)) return fallback
      const raw = fs.readFileSync(filePath, 'utf-8')
      return JSON.parse(raw) as T
    } catch (err) {
      console.error(`[KREO-MEM] Failed to load ${path.basename(filePath)}:`, err)
      return fallback
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.factsPath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

      if (this.dirtyFacts) {
        fs.writeFileSync(this.factsPath, JSON.stringify(this.facts), 'utf-8')
        this.dirtyFacts = false
      }

      if (this.dirtyProfile) {
        fs.writeFileSync(this.profilePath, JSON.stringify(this.profile, null, 2), 'utf-8')
        this.dirtyProfile = false
      }
    } catch (err) {
      console.error('[KREO-MEM] Failed to persist semantic memory:', err)
    }
  }

  private scheduleDiskFlush(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => {
      this.saveToDisk()
    }, SemanticMemory.FLUSH_INTERVAL_MS)
  }

  /** Force-flush to disk. */
  flushSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.saveToDisk()
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) await this.initialize()
  }
}

// ─── Singleton Export ────────────────────────────────────────

export const semanticMemory = new SemanticMemory()
export default SemanticMemory
