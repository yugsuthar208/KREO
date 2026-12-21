/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO MEMORY ENGINE — Barrel Export
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export { memoryOrchestrator, registerMemoryEngine } from './MemoryOrchestrator'
export type { ConversationTurn } from './ConversationMemory'
export type { EpisodicEvent, EpisodicEventType } from './EpisodicMemory'
export type { SemanticFact, UserProfile } from './SemanticMemory'
export type { TaskRecord, TaskPriority, TaskStatus } from './TaskMemory'
export type { MemoryContext, RetrievalOptions } from './MemoryRetrievalEngine'
export type { MemoryRecord, MemoryType } from './MemoryScoringEngine'
export type { VectorEntry, VectorSearchResult } from './MemoryEmbeddingStore'
