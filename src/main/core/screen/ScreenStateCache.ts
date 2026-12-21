/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — SCREEN STATE CACHE (GENERATION SYSTEM)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Manages ScreenState with a generation counter for stale-element rejection.
 *
 * GENERATION SEMANTICS:
 *   - Every action that changes screen state (launch, navigate, type, click)
 *     must call `invalidate()` to bump the generation.
 *   - Any ScreenElement ref acquired at generation N is STALE at generation N+1.
 *   - Code that holds a ScreenElement reference must check `isCurrentGeneration(n)`
 *     before using it. This prevents clicking stale coords after a navigation.
 *
 * @module ScreenStateCache
 * @author KREO Neural OS — Phase 7
 */

import type { ScreenState } from './ScreenTypes'

const CACHE_HARD_TTL_MS = 5000 // Even fresh-looking state expires after 5s
const MAX_HISTORY = 5           // Keep 5 historical states for before/after comparison

export class ScreenStateCache {
  private static instance: ScreenStateCache | null = null

  private generation = 0
  private current: ScreenState | null = null
  private history: ScreenState[] = []
  private invalidatedAt = 0

  private constructor() {}

  public static getInstance(): ScreenStateCache {
    if (!ScreenStateCache.instance) {
      ScreenStateCache.instance = new ScreenStateCache()
    }
    return ScreenStateCache.instance
  }

  // ─── Write ────────────────────────────────────────────────────────────────

  /**
   * Stores a freshly-observed ScreenState. Updates generation-stamped current.
   */
  public set(state: ScreenState): void {
    if (this.current) {
      this.history.push(this.current)
      if (this.history.length > MAX_HISTORY) {
        this.history.shift()
      }
    }
    // Stamp with current generation (caller should pass generation from provider)
    this.current = { ...state, generation: this.generation }
    console.log(
      `[SCREEN] Cache updated. Generation: ${this.generation}, ` +
      `Elements: ${state.elements.length}, Source: [${state.sources.join(',')}], ` +
      `Window: "${state.activeWindow?.title ?? 'none'}", ` +
      `Confidence: ${(state.confidence * 100).toFixed(0)}%`
    )
  }

  // ─── Read ─────────────────────────────────────────────────────────────────

  /**
   * Returns current ScreenState if it is not stale.
   * Returns null if invalidated or older than CACHE_HARD_TTL_MS.
   */
  public get(): ScreenState | null {
    if (!this.current) return null

    const age = Date.now() - this.current.timestamp
    if (age > CACHE_HARD_TTL_MS) {
      console.warn(`[SCREEN] Cached state is too old (${age}ms). Treating as stale.`)
      return null
    }

    // If invalidated after the capture, return null
    if (this.invalidatedAt > this.current.timestamp) {
      return null
    }

    return this.current
  }

  /**
   * Returns the previous ScreenState (useful for before/after comparison in ScreenVerifier).
   */
  public getPrevious(): ScreenState | null {
    if (this.history.length === 0) return null
    return this.history[this.history.length - 1]
  }

  /**
   * Returns the state from `msAgo` milliseconds in the past.
   * Used by ScreenVerifier for time-bounded before/after comparison.
   */
  public getStateAt(msAgo: number): ScreenState | null {
    const targetTime = Date.now() - msAgo
    // Find the most recent history entry older than targetTime
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].timestamp <= targetTime) {
        return this.history[i]
      }
    }
    return null
  }

  // ─── Generation Management ────────────────────────────────────────────────

  /**
   * Bumps the generation counter. All cached elements from previous generation
   * are now stale. Call after any action that changes screen state.
   */
  public invalidate(reason?: string): void {
    this.generation++
    this.invalidatedAt = Date.now()
    console.log(`[SCREEN] State invalidated. New generation: ${this.generation}${reason ? ` (${reason})` : ''}`)
  }

  public getGeneration(): number {
    return this.generation
  }

  /**
   * Returns true if the provided generation number matches current generation.
   * Use before acting on any cached ScreenElement reference.
   */
  public isCurrentGeneration(gen: number): boolean {
    return gen === this.generation
  }

  /**
   * Returns true if there is a valid (non-stale) current state.
   */
  public isFresh(): boolean {
    return this.get() !== null
  }

  // ─── Cleanup ──────────────────────────────────────────────────────────────

  public clear(): void {
    this.current = null
    this.history = []
    this.generation++
    console.log('[SCREEN] Cache cleared.')
  }
}

export const screenStateCache = ScreenStateCache.getInstance()
