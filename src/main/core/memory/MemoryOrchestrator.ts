/**
 * ═══════════════════════════════════════════════════════════════
 *  KREO MEMORY ENGINE — Memory Orchestrator
 *  Central coordinator that initializes all memory sub-systems
 *  and registers IPC handlers for renderer ↔ main communication.
 *
 *  Usage in index.ts:
 *    import { registerMemoryEngine } from './core/memory/MemoryOrchestrator'
 *    registerMemoryEngine()
 * ═══════════════════════════════════════════════════════════════
 */

import { app, ipcMain } from 'electron'
import fs from 'fs'
import path from 'path'

// Sub-engines
import { memoryEmbeddingStore } from './MemoryEmbeddingStore'
import { conversationMemory } from './ConversationMemory'
import { episodicMemory } from './EpisodicMemory'
import { semanticMemory } from './SemanticMemory'
import { taskMemory } from './TaskMemory'
import { memoryRetrievalEngine } from './MemoryRetrievalEngine'

// Type re-exports for consumer convenience
export type { ConversationTurn } from './ConversationMemory'
export type { EpisodicEvent, EpisodicEventType } from './EpisodicMemory'
export type { SemanticFact, UserProfile } from './SemanticMemory'
export type { TaskRecord, TaskPriority, TaskStatus } from './TaskMemory'
export type { MemoryContext, RetrievalOptions } from './MemoryRetrievalEngine'
export type { MemoryRecord, MemoryType } from './MemoryScoringEngine'
export type { VectorEntry, VectorSearchResult } from './MemoryEmbeddingStore'

// ─── MemoryOrchestrator ──────────────────────────────────────

class MemoryOrchestrator {
  private booted = false

  /**
   * Boot all memory sub-systems.
   * Ensures the KreoMemory directory exists and initializes each engine.
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  async initialize(): Promise<void> {
    if (this.booted) return

    console.log('[KREO-MEM] ═══════════════════════════════════════════')
    console.log('[KREO-MEM]  MEMORY ENGINE BOOT SEQUENCE INITIATED')
    console.log('[KREO-MEM] ═══════════════════════════════════════════')

    // Ensure base directory
    const memoryDir = path.join(app.getPath('userData'), 'KreoMemory')
    if (!fs.existsSync(memoryDir)) {
      fs.mkdirSync(memoryDir, { recursive: true })
    }

    const startTime = Date.now()

    try {
      // Initialize embedding store first (others depend on it)
      await memoryEmbeddingStore.initialize()

      // Initialize remaining engines in parallel
      await Promise.all([
        conversationMemory.initialize(),
        episodicMemory.initialize(),
        semanticMemory.initialize(),
        taskMemory.initialize()
      ])

      const elapsed = Date.now() - startTime
      this.booted = true

      console.log(`[KREO-MEM] All memory sub-systems ONLINE (${elapsed}ms)`)
      console.log('[KREO-MEM] ═══════════════════════════════════════════')

      // Record boot event
      await episodicMemory.recordEvent({
        type: 'custom',
        description: `Memory Engine initialized in ${elapsed}ms`,
        metadata: {
          vectors: memoryEmbeddingStore.count,
          conversations: conversationMemory.count,
          episodes: episodicMemory.count,
          facts: semanticMemory.factCount,
          tasks: taskMemory.count
        }
      })
    } catch (err) {
      console.error('[KREO-MEM] BOOT FAILURE:', err)
      // Partial init is acceptable — individual engines handle their own state
      this.booted = true
    }
  }

  /**
   * Register all IPC handlers for the memory engine.
   * Must be called after `app.whenReady()`.
   */
  registerIPCHandlers(): void {
    // ── Conversation Memory ──────────────────────────────

    ipcMain.handle(
      'memory-add-conversation',
      async (_, { role, content, sessionId }: {
        role: 'user' | 'kreo'
        content: string
        sessionId?: string
      }) => {
        try {
          const turn = await conversationMemory.addTurn(role, content, sessionId)
          return { success: true, turn }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-add-conversation error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    // ── Unified Context Retrieval ────────────────────────

    ipcMain.handle(
      'memory-get-context',
      async (_, { query, options }: {
        query: string
        options?: { maxConversations?: number; maxFacts?: number; maxEvents?: number; maxTasks?: number }
      }) => {
        try {
          const context = await memoryRetrievalEngine.retrieveContext(query, options)
          return { success: true, context }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-get-context error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    // ── Semantic Facts ───────────────────────────────────

    ipcMain.handle(
      'memory-store-fact',
      async (_, { fact, category, importance }: {
        fact: string
        category: string
        importance?: number
      }) => {
        try {
          const stored = await semanticMemory.storeFact(fact, category, importance)
          return { success: true, fact: stored }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-store-fact error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    ipcMain.handle(
      'memory-recall-facts',
      async (_, { query, topK }: { query: string; topK?: number }) => {
        try {
          const facts = await semanticMemory.recallFacts(query, topK)
          return { success: true, facts }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-recall-facts error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    // ── Episodic Events ──────────────────────────────────

    ipcMain.handle(
      'memory-record-event',
      async (_, { type, description, metadata }: {
        type: string
        description: string
        metadata?: Record<string, unknown>
      }) => {
        try {
          const event = await episodicMemory.recordEvent({
            type: type as any,
            description,
            metadata
          })
          return { success: true, event }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-record-event error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    // ── Task Lifecycle ───────────────────────────────────

    ipcMain.handle(
      'memory-create-task',
      async (_, { description, priority }: {
        description: string
        priority?: 'critical' | 'high' | 'medium' | 'low'
      }) => {
        try {
          const task = await taskMemory.createTask(description, priority)
          return { success: true, task }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-create-task error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    ipcMain.handle(
      'memory-update-task',
      async (_, { taskId, updates }: {
        taskId: string
        updates: Record<string, unknown>
      }) => {
        try {
          const task = await taskMemory.updateTask(taskId, updates)
          if (!task) return { success: false, error: 'Task not found' }
          return { success: true, task }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-update-task error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    ipcMain.handle(
      'memory-complete-task',
      async (_, { taskId, result }: { taskId: string; result: string }) => {
        try {
          const task = await taskMemory.completeTask(taskId, result)
          if (!task) return { success: false, error: 'Task not found' }

          // Record completion as an episodic event
          await episodicMemory.recordEvent({
            type: 'task_complete',
            description: `Task completed: ${task.description}`,
            metadata: { taskId, result }
          })

          return { success: true, task }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-complete-task error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    ipcMain.handle('memory-get-active-tasks', async () => {
      try {
        const tasks = await taskMemory.getActiveTasks()
        return { success: true, tasks }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown error'
        console.error('[KREO-MEM] IPC memory-get-active-tasks error:', msg)
        return { success: false, error: msg }
      }
    })

    ipcMain.handle('memory-get-interrupted-tasks', async () => {
      try {
        const tasks = await taskMemory.getInterruptedTasks()
        return { success: true, tasks }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown error'
        console.error('[KREO-MEM] IPC memory-get-interrupted-tasks error:', msg)
        return { success: false, error: msg }
      }
    })

    // ── Timeline ─────────────────────────────────────────

    ipcMain.handle(
      'memory-get-timeline',
      async (_, { startTime, endTime }: { startTime: number; endTime: number }) => {
        try {
          const events = await episodicMemory.getTimeline(startTime, endTime)
          return { success: true, events }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-get-timeline error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    // ── User Profile ─────────────────────────────────────

    ipcMain.handle('memory-get-user-profile', async () => {
      try {
        const profile = await semanticMemory.getUserProfile()
        return { success: true, profile }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown error'
        console.error('[KREO-MEM] IPC memory-get-user-profile error:', msg)
        return { success: false, error: msg }
      }
    })

    ipcMain.handle(
      'memory-update-user-profile',
      async (_, updates: Record<string, unknown>) => {
        try {
          const profile = await semanticMemory.updateUserProfile(updates as any)
          return { success: true, profile }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error('[KREO-MEM] IPC memory-update-user-profile error:', msg)
          return { success: false, error: msg }
        }
      }
    )

    console.log('[KREO-MEM] All IPC handlers registered ✓')
  }

  /**
   * Flush all in-memory state to disk synchronously.
   * Call this before app quit to prevent data loss.
   */
  flushAll(): void {
    memoryEmbeddingStore.flushSync()
    conversationMemory.flushSync()
    episodicMemory.flushSync()
    semanticMemory.flushSync()
    taskMemory.flushSync()
    console.log('[KREO-MEM] All memory stores flushed to disk ✓')
  }

  // ── Direct access to sub-engines (for internal use) ───

  get embedding() { return memoryEmbeddingStore }
  get conversations() { return conversationMemory }
  get episodes() { return episodicMemory }
  get semantic() { return semanticMemory }
  get tasks() { return taskMemory }
  get retrieval() { return memoryRetrievalEngine }
}

// ─── Singleton ───────────────────────────────────────────────

export const memoryOrchestrator = new MemoryOrchestrator()

// ─── Registration Function ──────────────────────────────────

/**
 * Register the KREO Memory Engine.
 * Initializes all sub-systems and registers IPC handlers.
 *
 * Call this from `index.ts` inside `app.whenReady()`:
 * ```ts
 * import { registerMemoryEngine } from './core/memory/MemoryOrchestrator'
 * registerMemoryEngine()
 * ```
 */
export function registerMemoryEngine(): void {
  // Register IPC handlers immediately (they're async-safe)
  memoryOrchestrator.registerIPCHandlers()

  // Boot sub-systems asynchronously (non-blocking)
  memoryOrchestrator.initialize().catch((err) => {
    console.error('[KREO-MEM] Failed to initialize memory engine:', err)
  })

  // Flush all stores before app quit
  app.on('before-quit', () => {
    memoryOrchestrator.flushAll()
  })
}

export default memoryOrchestrator
