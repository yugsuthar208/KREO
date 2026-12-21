/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AGENT COMMUNICATION BUS
 * ═══════════════════════════════════════════════════════════════════════════════
 * High-throughput message broker for inter-agent communication within the
 * KREO Multi-Agent Framework. Built on Node.js EventEmitter for zero-latency
 * in-process message dispatch with topic-based pub/sub and direct routing.
 *
 * Architecture:
 *   - Topic-based publish/subscribe for broadcast communication
 *   - Direct agent-to-agent messaging with envelope routing
 *   - Correlation ID support for request-response pairing
 *   - Circular history buffer (last 200 messages) for audit/replay
 *   - Thread-safe subscription management per agent
 *
 * @module AgentCommunicationBus
 * @author KREO Neural OS
 */

import { EventEmitter } from 'events'
import crypto from 'crypto'

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

/** Classification of inter-agent messages */
export type AgentMessageType =
  | 'task_request'
  | 'task_result'
  | 'status_update'
  | 'error'
  | 'data_share'

/**
 * Core message envelope for all inter-agent communication.
 * Immutable once created — never mutate a message after dispatch.
 */
export interface AgentMessage {
  /** Unique message identifier (UUID v4) */
  readonly id: string
  /** ID of the originating agent */
  readonly fromAgent: string
  /** Optional target agent ID for direct messages */
  readonly toAgent?: string
  /** Topic/channel this message is published to */
  readonly topic: string
  /** Semantic type of this message */
  readonly type: AgentMessageType
  /** Arbitrary payload — typed at the consumer level */
  readonly payload: unknown
  /** Unix epoch timestamp (ms) of message creation */
  readonly timestamp: number
  /** Optional correlation ID linking request → response chains */
  readonly correlationId?: string
}

/** Internal subscription record for cleanup tracking */
interface SubscriptionRecord {
  agentId: string
  topic: string
  handler: (msg: AgentMessage) => void
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

/** Maximum messages retained in the circular history buffer */
const MAX_HISTORY_SIZE = 200

/** Event prefix for topic-based pub/sub to avoid collisions */
const TOPIC_PREFIX = 'topic:'

/** Event prefix for direct agent-to-agent messages */
const DIRECT_PREFIX = 'direct:'

// ─────────────────────────────────────────────────────────────────────────────
// COMMUNICATION BUS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Central message broker for the KREO multi-agent system.
 *
 * Provides topic-based pub/sub, direct messaging, and message history.
 * All agents communicate exclusively through this bus — no direct references
 * between agent instances are allowed.
 *
 * @example
 * ```ts
 * const bus = AgentCommunicationBus.getInstance()
 * bus.subscribe('agent-1', 'task-results', (msg) => console.log(msg.payload))
 * bus.publish('task-results', { ... })
 * bus.sendDirect('orchestrator', 'agent-1', { ... })
 * ```
 */
export class AgentCommunicationBus extends EventEmitter {
  private static instance: AgentCommunicationBus | null = null

  /** Circular history buffer — newest messages at the end */
  private readonly messageHistory: AgentMessage[] = []

  /** Active subscriptions indexed by `agentId::topic` for O(1) lookup/removal */
  private readonly subscriptions: Map<string, SubscriptionRecord> = new Map()

  private constructor() {
    super()
    // Prevent EventEmitter memory leak warnings for high-fanout topics
    this.setMaxListeners(100)
  }

  /**
   * Returns the singleton bus instance.
   * Thread-safe within the Electron main process (single-threaded).
   */
  public static getInstance(): AgentCommunicationBus {
    if (!AgentCommunicationBus.instance) {
      AgentCommunicationBus.instance = new AgentCommunicationBus()
    }
    return AgentCommunicationBus.instance
  }

  // ─── PUBLISH / SUBSCRIBE ────────────────────────────────────────────────

  /**
   * Broadcast a message to all subscribers of a topic.
   *
   * @param topic - The topic channel to publish to
   * @param message - Partial message; `id`, `timestamp`, and `topic` are auto-filled
   */
  public publish(topic: string, message: Omit<AgentMessage, 'id' | 'timestamp' | 'topic'>): void {
    try {
      const fullMessage: AgentMessage = {
        ...message,
        id: crypto.randomUUID(),
        topic,
        timestamp: Date.now()
      }

      this.pushToHistory(fullMessage)
      this.emit(`${TOPIC_PREFIX}${topic}`, fullMessage)
    } catch (error) {
      console.error(`[COMM-BUS] Publish error on topic "${topic}":`, error)
    }
  }

  /**
   * Subscribe an agent to a topic channel.
   * If the agent is already subscribed to this topic, the old handler is replaced.
   *
   * @param agentId - Unique identifier of the subscribing agent
   * @param topic - The topic channel to subscribe to
   * @param handler - Callback invoked for each message on this topic
   */
  public subscribe(
    agentId: string,
    topic: string,
    handler: (msg: AgentMessage) => void
  ): void {
    try {
      const key = `${agentId}::${topic}`

      // Remove existing subscription if present (idempotent re-subscribe)
      if (this.subscriptions.has(key)) {
        this.unsubscribe(agentId, topic)
      }

      const record: SubscriptionRecord = { agentId, topic, handler }
      this.subscriptions.set(key, record)
      this.on(`${TOPIC_PREFIX}${topic}`, handler)
    } catch (error) {
      console.error(`[COMM-BUS] Subscribe error for agent "${agentId}" on topic "${topic}":`, error)
    }
  }

  /**
   * Unsubscribe an agent from a topic channel.
   *
   * @param agentId - Unique identifier of the agent to unsubscribe
   * @param topic - The topic channel to unsubscribe from
   */
  public unsubscribe(agentId: string, topic: string): void {
    try {
      const key = `${agentId}::${topic}`
      const record = this.subscriptions.get(key)

      if (record) {
        this.removeListener(`${TOPIC_PREFIX}${topic}`, record.handler)
        this.subscriptions.delete(key)
      }
    } catch (error) {
      console.error(
        `[COMM-BUS] Unsubscribe error for agent "${agentId}" on topic "${topic}":`,
        error
      )
    }
  }

  /**
   * Remove all subscriptions for a given agent (e.g., on agent shutdown).
   *
   * @param agentId - The agent whose subscriptions should be purged
   */
  public unsubscribeAll(agentId: string): void {
    try {
      const keysToRemove: string[] = []

      for (const [key, record] of this.subscriptions) {
        if (record.agentId === agentId) {
          this.removeListener(`${TOPIC_PREFIX}${record.topic}`, record.handler)
          keysToRemove.push(key)
        }
      }

      for (const key of keysToRemove) {
        this.subscriptions.delete(key)
      }
    } catch (error) {
      console.error(`[COMM-BUS] UnsubscribeAll error for agent "${agentId}":`, error)
    }
  }

  // ─── DIRECT MESSAGING ──────────────────────────────────────────────────

  /**
   * Send a direct message to a specific agent, bypassing topic routing.
   *
   * The target agent must have registered a direct-message listener via
   * `listenDirect()` to receive the message.
   *
   * @param fromAgent - ID of the sending agent
   * @param toAgent - ID of the target agent
   * @param message - Partial message; routing fields are auto-filled
   */
  public sendDirect(
    fromAgent: string,
    toAgent: string,
    message: Omit<AgentMessage, 'id' | 'timestamp' | 'fromAgent' | 'toAgent' | 'topic'>
  ): void {
    try {
      const fullMessage: AgentMessage = {
        ...message,
        id: crypto.randomUUID(),
        fromAgent,
        toAgent,
        topic: `direct:${fromAgent}->${toAgent}`,
        timestamp: Date.now()
      }

      this.pushToHistory(fullMessage)
      this.emit(`${DIRECT_PREFIX}${toAgent}`, fullMessage)
    } catch (error) {
      console.error(`[COMM-BUS] Direct send error ${fromAgent} → ${toAgent}:`, error)
    }
  }

  /**
   * Register a listener for direct messages targeted at a specific agent.
   *
   * @param agentId - The agent ID to listen for direct messages
   * @param handler - Callback invoked for each direct message
   */
  public listenDirect(agentId: string, handler: (msg: AgentMessage) => void): void {
    try {
      this.on(`${DIRECT_PREFIX}${agentId}`, handler)
    } catch (error) {
      console.error(`[COMM-BUS] ListenDirect error for agent "${agentId}":`, error)
    }
  }

  /**
   * Remove the direct-message listener for a specific agent.
   *
   * @param agentId - The agent ID to stop listening
   * @param handler - The original handler reference to remove
   */
  public stopListenDirect(agentId: string, handler: (msg: AgentMessage) => void): void {
    try {
      this.removeListener(`${DIRECT_PREFIX}${agentId}`, handler)
    } catch (error) {
      console.error(`[COMM-BUS] StopListenDirect error for agent "${agentId}":`, error)
    }
  }

  // ─── MESSAGE HISTORY ────────────────────────────────────────────────────

  /**
   * Retrieve message history, optionally filtered by topic.
   *
   * @param topic - Optional topic filter; if omitted, returns all messages
   * @param limit - Maximum number of messages to return (default: 50)
   * @returns Array of messages, newest last
   */
  public getMessageHistory(topic?: string, limit: number = 50): AgentMessage[] {
    try {
      const clampedLimit = Math.max(1, Math.min(limit, MAX_HISTORY_SIZE))

      let filtered: AgentMessage[]
      if (topic) {
        filtered = this.messageHistory.filter((msg) => msg.topic === topic)
      } else {
        filtered = [...this.messageHistory]
      }

      return filtered.slice(-clampedLimit)
    } catch (error) {
      console.error('[COMM-BUS] getMessageHistory error:', error)
      return []
    }
  }

  /**
   * Get the total number of messages currently in the history buffer.
   */
  public getHistorySize(): number {
    return this.messageHistory.length
  }

  /**
   * Clear the entire message history buffer.
   */
  public clearHistory(): void {
    this.messageHistory.length = 0
  }

  // ─── INTROSPECTION ─────────────────────────────────────────────────────

  /**
   * Get a snapshot of all active subscriptions for debugging/telemetry.
   *
   * @returns Array of `{ agentId, topic }` pairs
   */
  public getActiveSubscriptions(): Array<{ agentId: string; topic: string }> {
    const result: Array<{ agentId: string; topic: string }> = []
    for (const record of this.subscriptions.values()) {
      result.push({ agentId: record.agentId, topic: record.topic })
    }
    return result
  }

  /**
   * Get count of active subscriptions per agent.
   */
  public getSubscriptionCounts(): Record<string, number> {
    const counts: Record<string, number> = {}
    for (const record of this.subscriptions.values()) {
      counts[record.agentId] = (counts[record.agentId] || 0) + 1
    }
    return counts
  }

  // ─── INTERNAL ──────────────────────────────────────────────────────────

  /**
   * Push a message onto the circular history buffer.
   * Oldest messages are evicted when buffer exceeds MAX_HISTORY_SIZE.
   */
  private pushToHistory(message: AgentMessage): void {
    this.messageHistory.push(message)
    if (this.messageHistory.length > MAX_HISTORY_SIZE) {
      this.messageHistory.shift()
    }
  }

  /**
   * Full bus reset — for testing or system reboot scenarios only.
   * Removes all listeners, subscriptions, and history.
   */
  public reset(): void {
    this.removeAllListeners()
    this.subscriptions.clear()
    this.messageHistory.length = 0
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

/** Global singleton instance of the communication bus */
export const agentBus = AgentCommunicationBus.getInstance()

export default AgentCommunicationBus
