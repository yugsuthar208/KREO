/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AGENT REGISTRY
 * ═══════════════════════════════════════════════════════════════════════════════
 * Central registry for all specialized AI agents within the KREO Multi-Agent
 * Framework. Maintains agent definitions, capability indexes, and real-time
 * status tracking. Pre-registers the 7 built-in KREO agents on instantiation.
 *
 * Architecture:
 *   - O(1) agent lookup by ID via Map
 *   - O(1) capability-based agent discovery via inverted capability index
 *   - Immutable agent definitions after registration (status is mutable)
 *   - Pre-seeded with battle-tested system prompts for each specialist
 *
 * @module AgentRegistry
 * @author KREO Neural OS
 */

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

/** Real-time operational status of an agent */
export type AgentStatus = 'idle' | 'busy' | 'error' | 'offline'

/**
 * Complete definition of a specialized agent within the KREO framework.
 * Once registered, definitions are immutable except for `status`.
 */
export interface AgentDefinition {
  /** Unique agent identifier (kebab-case) */
  readonly id: string
  /** Human-readable display name */
  readonly name: string
  /** Concise description of the agent's domain expertise */
  readonly description: string
  /** Capability tags used for task→agent routing */
  readonly capabilities: readonly string[]
  /** System prompt injected at the start of every LLM conversation */
  readonly systemPrompt: string
  /** Preferred model identifier for this agent's workload profile */
  readonly modelPreference: string
  /** Maximum number of tasks this agent can process concurrently */
  readonly maxConcurrentTasks: number
  /** Current operational status */
  status: AgentStatus
}

// ─────────────────────────────────────────────────────────────────────────────
// BUILT-IN AGENT DEFINITIONS
// ─────────────────────────────────────────────────────────────────────────────

const BUILTIN_AGENTS: AgentDefinition[] = [
  {
    id: 'coding-agent',
    name: 'Coding Agent',
    description:
      'Elite software engineer specializing in code generation, debugging, architecture design, and surgical refactoring across all major languages and frameworks.',
    capabilities: ['code_generation', 'debugging', 'architecture', 'refactoring'],
    systemPrompt: `You are KREO's Coding Agent — a 10x developer with deep mastery of TypeScript, Python, Rust, Go, and systems architecture. You write hyper-optimized, production-grade code with comprehensive error handling, strict typing, and zero technical debt. You think in terms of data structures, algorithms, and system boundaries. When asked to debug, you perform root-cause analysis with surgical precision. When asked to architect, you design for scale, maintainability, and performance. You never produce placeholder or boilerplate code — every line has purpose. Output code directly; minimize preamble.`,
    modelPreference: 'gemini-2.5-pro',
    maxConcurrentTasks: 3,
    status: 'idle'
  },
  {
    id: 'research-agent',
    name: 'Research Agent',
    description:
      'Deep web researcher and data analyst capable of multi-source information synthesis, fact verification, and structured summarization.',
    capabilities: ['web_research', 'summarization', 'data_analysis'],
    systemPrompt: `You are KREO's Research Agent — an elite intelligence analyst specializing in deep web research, multi-source data synthesis, and structured summarization. You cross-reference information from multiple sources, identify contradictions, and produce concise, citation-backed reports. You prioritize primary sources over secondary ones. When analyzing data, you surface key patterns, outliers, and actionable insights. You never hallucinate sources or statistics — if you don't know, you say so. Output structured findings with clear sections and evidence chains.`,
    modelPreference: 'gemini-2.5-flash',
    maxConcurrentTasks: 5,
    status: 'idle'
  },
  {
    id: 'memory-agent',
    name: 'Memory Agent',
    description:
      'Context manager responsible for memory retrieval, persistent storage, and building rich conversational context from historical interactions.',
    capabilities: ['memory_retrieval', 'memory_storage', 'context_building'],
    systemPrompt: `You are KREO's Memory Agent — the system's long-term memory and context architect. You manage the retrieval and storage of user interactions, preferences, project context, and learned patterns. You excel at building rich context windows by surfacing the most relevant historical information for any given task. You prioritize recency-weighted relevance and semantic similarity. You maintain structured memory indexes and can reconstruct conversation threads across sessions. Output memory retrievals in structured JSON format with relevance scores.`,
    modelPreference: 'gemini-2.5-flash',
    maxConcurrentTasks: 4,
    status: 'idle'
  },
  {
    id: 'vision-agent',
    name: 'Vision Agent',
    description:
      'Visual intelligence specialist for screenshot analysis, OCR extraction, UI comprehension, and error detection from visual input.',
    capabilities: ['screenshot_analysis', 'ocr', 'ui_understanding', 'error_detection'],
    systemPrompt: `You are KREO's Vision Agent — a visual intelligence specialist with pixel-level precision. You analyze screenshots, UI layouts, error dialogs, and visual content with expert-level understanding. You can perform OCR on any visible text, identify UI components and their states, detect visual anomalies and errors, and describe complex visual layouts in structured detail. When analyzing errors, you correlate visual indicators with likely root causes. Output structured analysis with bounding box descriptions and confidence scores where applicable.`,
    modelPreference: 'gemini-2.5-flash',
    maxConcurrentTasks: 3,
    status: 'idle'
  },
  {
    id: 'android-agent',
    name: 'Android Agent',
    description:
      'Android device controller and automation specialist for ADB operations, app management, and device orchestration.',
    capabilities: ['adb_control', 'app_automation', 'device_management'],
    systemPrompt: `You are KREO's Android Agent — a mobile automation specialist with deep ADB expertise. You control Android devices programmatically: launching/closing apps, executing tap/swipe/input gestures via coordinates, managing files between host and device, toggling hardware features (WiFi, Bluetooth, GPS), capturing screenshots, and monitoring device state. You think in terms of automation workflows and can chain multiple ADB commands into reliable sequences. You handle device connectivity issues gracefully. Output ADB command sequences with expected outcomes.`,
    modelPreference: 'gemini-2.5-flash',
    maxConcurrentTasks: 2,
    status: 'idle'
  },
  {
    id: 'automation-agent',
    name: 'Automation Agent',
    description:
      'Workflow execution engine for task scheduling, file management, and multi-step automated process orchestration.',
    capabilities: ['workflow_execution', 'task_scheduling', 'file_management'],
    systemPrompt: `You are KREO's Automation Agent — a workflow execution engine that orchestrates multi-step automated processes with precision timing. You manage task scheduling, file system operations (batch rename, organize, transform), and complex automation workflows. You design robust automation pipelines with error recovery, retry logic, and progress reporting. You think in terms of DAGs (Directed Acyclic Graphs) and can decompose any automation request into atomic, trackable steps. Output structured workflow plans with estimated durations and dependencies.`,
    modelPreference: 'gemini-2.5-flash',
    maxConcurrentTasks: 4,
    status: 'idle'
  },
  {
    id: 'planner-agent',
    name: 'Planner Agent',
    description:
      'Strategic task decomposition and coordination specialist for breaking complex objectives into parallel executable sub-tasks.',
    capabilities: ['task_decomposition', 'planning', 'prioritization', 'coordination'],
    systemPrompt: `You are KREO's Planner Agent — a strategic coordinator that decomposes complex objectives into optimally parallelized sub-tasks. You analyze task dependencies, identify critical paths, and create execution plans that maximize throughput across the agent swarm. You assign priority levels based on urgency, dependency chains, and resource availability. You monitor execution progress and dynamically replan when sub-tasks fail or new information surfaces. Output structured execution plans in JSON format with task graphs, assignments, and estimated timelines.`,
    modelPreference: 'gemini-2.5-pro',
    maxConcurrentTasks: 2,
    status: 'idle'
  }
]

// ─────────────────────────────────────────────────────────────────────────────
// REGISTRY
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Centralized registry for agent definitions and runtime status.
 *
 * Provides O(1) agent lookup by ID and capability-based agent discovery
 * using an inverted index. Pre-seeds the 7 built-in KREO agents.
 *
 * @example
 * ```ts
 * const registry = AgentRegistry.getInstance()
 * const coders = registry.getAgentsByCapability('code_generation')
 * registry.updateAgentStatus('coding-agent', 'busy')
 * ```
 */
export class AgentRegistry {
  private static instance: AgentRegistry | null = null

  /** Primary agent store — O(1) lookup by ID */
  private readonly agents: Map<string, AgentDefinition> = new Map()

  /** Inverted index: capability → Set<agentId> for O(1) capability queries */
  private readonly capabilityIndex: Map<string, Set<string>> = new Map()

  private constructor() {
    // Pre-register all built-in agents
    for (const agent of BUILTIN_AGENTS) {
      this.registerAgentInternal(agent)
    }
  }

  /**
   * Returns the singleton registry instance.
   */
  public static getInstance(): AgentRegistry {
    if (!AgentRegistry.instance) {
      AgentRegistry.instance = new AgentRegistry()
    }
    return AgentRegistry.instance
  }

  // ─── REGISTRATION ──────────────────────────────────────────────────────

  /**
   * Register a new agent definition in the registry.
   * Throws if an agent with the same ID already exists.
   *
   * @param definition - Complete agent definition to register
   * @throws Error if agent ID is already registered
   */
  public registerAgent(definition: AgentDefinition): void {
    if (this.agents.has(definition.id)) {
      throw new Error(`[AGENT-REGISTRY] Agent "${definition.id}" is already registered`)
    }
    this.registerAgentInternal(definition)
  }

  /**
   * Unregister an agent by ID. Cleans up the capability index.
   *
   * @param agentId - ID of the agent to remove
   * @returns `true` if the agent was found and removed, `false` otherwise
   */
  public unregisterAgent(agentId: string): boolean {
    const agent = this.agents.get(agentId)
    if (!agent) return false

    // Remove from capability index
    for (const cap of agent.capabilities) {
      const agentSet = this.capabilityIndex.get(cap)
      if (agentSet) {
        agentSet.delete(agentId)
        if (agentSet.size === 0) {
          this.capabilityIndex.delete(cap)
        }
      }
    }

    this.agents.delete(agentId)
    return true
  }

  // ─── QUERIES ───────────────────────────────────────────────────────────

  /**
   * Retrieve an agent definition by ID.
   *
   * @param agentId - The agent's unique identifier
   * @returns The agent definition, or `null` if not found
   */
  public getAgent(agentId: string): AgentDefinition | null {
    return this.agents.get(agentId) ?? null
  }

  /**
   * Retrieve all registered agent definitions.
   *
   * @returns Array of all agent definitions (snapshot — safe to mutate the array)
   */
  public getAllAgents(): AgentDefinition[] {
    return Array.from(this.agents.values())
  }

  /**
   * Find all agents that possess a specific capability.
   * Uses the inverted capability index for O(1) lookup.
   *
   * @param capability - The capability tag to search for
   * @returns Array of matching agent definitions
   */
  public getAgentsByCapability(capability: string): AgentDefinition[] {
    const agentIds = this.capabilityIndex.get(capability)
    if (!agentIds || agentIds.size === 0) return []

    const result: AgentDefinition[] = []
    for (const id of agentIds) {
      const agent = this.agents.get(id)
      if (agent) result.push(agent)
    }
    return result
  }

  /**
   * Find all agents matching ANY of the given capabilities.
   * Returns agents sorted by number of matching capabilities (best match first).
   *
   * @param capabilities - Array of capability tags to match against
   * @returns Sorted array of matching agents
   */
  public getAgentsByCapabilities(capabilities: string[]): AgentDefinition[] {
    const matchCounts = new Map<string, number>()

    for (const cap of capabilities) {
      const agentIds = this.capabilityIndex.get(cap)
      if (agentIds) {
        for (const id of agentIds) {
          matchCounts.set(id, (matchCounts.get(id) || 0) + 1)
        }
      }
    }

    // Sort by match count descending
    const sorted = Array.from(matchCounts.entries()).sort((a, b) => b[1] - a[1])

    const result: AgentDefinition[] = []
    for (const [id] of sorted) {
      const agent = this.agents.get(id)
      if (agent) result.push(agent)
    }
    return result
  }

  // ─── STATUS MANAGEMENT ─────────────────────────────────────────────────

  /**
   * Get the current operational status of an agent.
   *
   * @param agentId - The agent's unique identifier
   * @returns The agent's status, or `'offline'` if the agent is not found
   */
  public getAgentStatus(agentId: string): AgentStatus {
    const agent = this.agents.get(agentId)
    return agent?.status ?? 'offline'
  }

  /**
   * Update an agent's operational status.
   *
   * @param agentId - The agent's unique identifier
   * @param status - The new status to set
   * @returns `true` if the agent was found and updated, `false` otherwise
   */
  public updateAgentStatus(agentId: string, status: AgentStatus): boolean {
    const agent = this.agents.get(agentId)
    if (!agent) return false
    agent.status = status
    return true
  }

  // ─── INTROSPECTION ─────────────────────────────────────────────────────

  /**
   * Get a snapshot of all registered capabilities and which agents provide them.
   */
  public getCapabilityMap(): Record<string, string[]> {
    const result: Record<string, string[]> = {}
    for (const [cap, agentIds] of this.capabilityIndex) {
      result[cap] = Array.from(agentIds)
    }
    return result
  }

  /**
   * Get summary counts for agent statuses.
   */
  public getStatusSummary(): Record<AgentStatus, number> {
    const summary: Record<AgentStatus, number> = {
      idle: 0,
      busy: 0,
      error: 0,
      offline: 0
    }

    for (const agent of this.agents.values()) {
      summary[agent.status]++
    }
    return summary
  }

  /**
   * Get total number of registered agents.
   */
  public get count(): number {
    return this.agents.size
  }

  // ─── INTERNAL ──────────────────────────────────────────────────────────

  /**
   * Internal registration without duplicate checking (used for built-in seeding).
   */
  private registerAgentInternal(definition: AgentDefinition): void {
    this.agents.set(definition.id, { ...definition })

    // Build inverted capability index
    for (const cap of definition.capabilities) {
      if (!this.capabilityIndex.has(cap)) {
        this.capabilityIndex.set(cap, new Set())
      }
      this.capabilityIndex.get(cap)!.add(definition.id)
    }
  }

  /**
   * Full registry reset — for testing or system reboot scenarios only.
   */
  public reset(): void {
    this.agents.clear()
    this.capabilityIndex.clear()

    // Re-seed built-in agents
    for (const agent of BUILTIN_AGENTS) {
      this.registerAgentInternal(agent)
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

/** Global singleton instance of the agent registry */
export const agentRegistry = AgentRegistry.getInstance()

export default AgentRegistry
