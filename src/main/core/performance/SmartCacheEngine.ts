/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SMART CACHE ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * LRU/TTL Cache for OCR results, embeddings, and context fragments.
 * Prevents redundant vision scans for unchanged screen regions and avoids
 * re-computing known embeddings.
 *
 * @module SmartCacheEngine
 * @author KREO Neural OS
 */

interface CacheEntry<T> {
  value: T
  expiresAt: number
  lastAccessed: number
}

class SmartCacheEngine {
  private static instance: SmartCacheEngine | null = null

  // Namespaces for different cache domains
  private caches: Map<string, Map<string, CacheEntry<any>>> = new Map()

  // Default max items per namespace (LRU bound)
  private readonly MAX_ITEMS = 1000

  private constructor() {
    this.createNamespace('ocr')
    this.createNamespace('embeddings')
    this.createNamespace('context')

    // Start cleanup interval (every minute)
    setInterval(() => this.cleanup(), 60000).unref()
  }

  public static getInstance(): SmartCacheEngine {
    if (!SmartCacheEngine.instance) {
      SmartCacheEngine.instance = new SmartCacheEngine()
    }
    return SmartCacheEngine.instance
  }

  private createNamespace(namespace: string) {
    if (!this.caches.has(namespace)) {
      this.caches.set(namespace, new Map())
    }
  }

  /**
   * Sets a value in the cache with a Time-To-Live.
   * @param namespace Cache domain (e.g. 'ocr')
   * @param key Unique identifier
   * @param value The data to cache
   * @param ttlMs Time to live in milliseconds (default 5 minutes)
   */
  public set<T>(namespace: string, key: string, value: T, ttlMs: number = 300000): void {
    if (!this.caches.has(namespace)) this.createNamespace(namespace)
    
    const nsCache = this.caches.get(namespace)!
    
    // LRU Eviction if max capacity reached
    if (nsCache.size >= this.MAX_ITEMS) {
      this.evictLRU(namespace)
    }

    nsCache.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
      lastAccessed: Date.now()
    })
  }

  /**
   * Gets a value from the cache. Returns null if expired or not found.
   */
  public get<T>(namespace: string, key: string): T | null {
    const nsCache = this.caches.get(namespace)
    if (!nsCache) return null

    const entry = nsCache.get(key)
    if (!entry) return null

    if (Date.now() > entry.expiresAt) {
      nsCache.delete(key) // Lazy cleanup
      return null
    }

    // Update LRU access time
    entry.lastAccessed = Date.now()
    return entry.value as T
  }

  /**
   * Clears a specific key or an entire namespace.
   */
  public invalidate(namespace: string, key?: string): void {
    if (key) {
      this.caches.get(namespace)?.delete(key)
    } else {
      this.caches.get(namespace)?.clear()
    }
  }

  /**
   * Evicts the Least Recently Used item in a namespace.
   */
  private evictLRU(namespace: string): void {
    const nsCache = this.caches.get(namespace)
    if (!nsCache || nsCache.size === 0) return

    let oldestKey: string | null = null
    let oldestTime = Infinity

    for (const [key, entry] of nsCache.entries()) {
      if (entry.lastAccessed < oldestTime) {
        oldestTime = entry.lastAccessed
        oldestKey = key
      }
    }

    if (oldestKey) {
      nsCache.delete(oldestKey)
    }
  }

  /**
   * Periodic sweep to clear expired items across all caches.
   */
  private cleanup(): void {
    const now = Date.now()
    for (const nsCache of this.caches.values()) {
      for (const [key, entry] of nsCache.entries()) {
        if (now > entry.expiresAt) {
          nsCache.delete(key)
        }
      }
    }
  }
}

export const smartCacheEngine = SmartCacheEngine.getInstance()
export default smartCacheEngine
