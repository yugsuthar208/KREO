/**
 * ═══════════════════════════════════════════════════════════
 *  KREO Context Engine — Barrel Export
 *  Re-exports all context sub-modules from a single entry.
 * ═══════════════════════════════════════════════════════════
 */

export { activeWindowTracker, ActiveWindowTracker } from './ActiveWindowTracker'
export type { ActiveWindowInfo } from './ActiveWindowTracker'

export { fileContextIndexer, FileContextIndexer } from './FileContextIndexer'
export type { RecentFile, ProjectContext } from './FileContextIndexer'

export { browserContextTracker, BrowserContextTracker } from './BrowserContextTracker'
export type { BrowserContext, BrowserActivity } from './BrowserContextTracker'

export { realtimeContextGraph, RealtimeContextGraph } from './RealtimeContextGraph'
export type { ContextNodeType, ContextNode, ContextEdge } from './RealtimeContextGraph'

export { contextOrchestrator, ContextOrchestrator, registerContextEngine } from './ContextOrchestrator'
export type { SystemContext } from './ContextOrchestrator'
