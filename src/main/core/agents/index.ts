/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO MULTI-AGENT FRAMEWORK — Barrel Export
 * ═══════════════════════════════════════════════════════════════════════════════
 * Single entry point for the entire agent framework.
 *
 * @example
 * ```ts
 * import { registerAgentFramework } from './core/agents'
 * ```
 */

export { AgentCommunicationBus, agentBus } from './AgentCommunicationBus'
export type { AgentMessage, AgentMessageType } from './AgentCommunicationBus'

export { AgentRegistry, agentRegistry } from './AgentRegistry'
export type { AgentDefinition, AgentStatus } from './AgentRegistry'

export { AgentOrchestrator, agentOrchestrator, registerAgentFramework } from './AgentOrchestrator'
export type {
  AgentTask,
  AgentTaskResult,
  AgentTelemetry,
  TaskPriority,
  TaskResultStatus
} from './AgentOrchestrator'
