/**
 * ═══════════════════════════════════════════════════════════
 *  KREO Context Engine — Realtime Context Graph
 *  In-memory directed graph of contextual entities.
 *  Supports typed nodes, labeled edges, BFS neighbor
 *  traversal, and serialization for LLM prompt injection.
 * ═══════════════════════════════════════════════════════════
 */

// ── Types ──────────────────────────────────────────────────

/** Valid node categories in the context graph */
export type ContextNodeType =
  | 'app'
  | 'file'
  | 'project'
  | 'browser_tab'
  | 'task'
  | 'person'
  | 'concept'

/** A directed, labeled edge */
export interface ContextEdge {
  /** Target node ID */
  target: string
  /** Relationship label (e.g. "uses", "part_of", "authored_by") */
  relation: string
}

/** A node in the context graph */
export interface ContextNode {
  /** Unique identifier */
  id: string
  /** Node category */
  type: ContextNodeType
  /** Arbitrary metadata */
  data: Record<string, unknown>
  /** Outgoing edges */
  edges: ContextEdge[]
  /** Last time this node was touched (Unix ms) */
  lastUpdated: number
}

// ── Serialization Shape ────────────────────────────────────

interface SerializedGraph {
  nodes: ContextNode[]
  version: number
  exportedAt: number
}

// ── Graph Implementation ───────────────────────────────────

export class RealtimeContextGraph {
  /** Primary node store: id → ContextNode */
  private _nodes: Map<string, ContextNode> = new Map()

  // ── Node Operations ────────────────────────────────────

  /**
   * Insert or update a node. If the node already exists,
   * its data is shallow-merged and timestamp refreshed.
   * @param id    Unique node identifier
   * @param type  Node category
   * @param data  Arbitrary metadata
   */
  addNode(id: string, type: ContextNodeType, data: Record<string, unknown> = {}): void {
    const existing = this._nodes.get(id)
    if (existing) {
      existing.data = { ...existing.data, ...data }
      existing.type = type
      existing.lastUpdated = Date.now()
    } else {
      this._nodes.set(id, {
        id,
        type,
        data,
        edges: [],
        lastUpdated: Date.now()
      })
    }
  }

  /**
   * Create a directed edge between two nodes.
   * If either node doesn't exist, this is a no-op.
   * Duplicate edges (same target + relation) are prevented.
   * @param fromId    Source node
   * @param toId      Target node
   * @param relation  Edge label
   */
  addEdge(fromId: string, toId: string, relation: string): void {
    const source = this._nodes.get(fromId)
    const target = this._nodes.get(toId)
    if (!source || !target) return

    // Prevent duplicates
    const exists = source.edges.some(
      (e) => e.target === toId && e.relation === relation
    )
    if (!exists) {
      source.edges.push({ target: toId, relation })
      source.lastUpdated = Date.now()
    }
  }

  /**
   * Remove a node and all edges referencing it.
   * @param id  Node to remove
   */
  removeNode(id: string): void {
    this._nodes.delete(id)

    // Clean up dangling edges in all remaining nodes
    for (const node of this._nodes.values()) {
      node.edges = node.edges.filter((e) => e.target !== id)
    }
  }

  // ── Query Operations ───────────────────────────────────

  /**
   * BFS traversal from a starting node, returning all
   * reachable nodes within `depth` hops.
   * @param id     Starting node
   * @param depth  Maximum hop count (default 1)
   */
  getNeighbors(id: string, depth: number = 1): ContextNode[] {
    const visited = new Set<string>()
    const result: ContextNode[] = []
    const queue: Array<{ nodeId: string; currentDepth: number }> = []

    visited.add(id) // exclude the starting node itself
    const start = this._nodes.get(id)
    if (!start) return result

    // Seed with direct neighbors
    for (const edge of start.edges) {
      if (!visited.has(edge.target)) {
        queue.push({ nodeId: edge.target, currentDepth: 1 })
        visited.add(edge.target)
      }
    }

    while (queue.length > 0) {
      const { nodeId, currentDepth } = queue.shift()!
      const node = this._nodes.get(nodeId)
      if (!node) continue

      result.push(node)

      if (currentDepth < depth) {
        for (const edge of node.edges) {
          if (!visited.has(edge.target)) {
            queue.push({ nodeId: edge.target, currentDepth: currentDepth + 1 })
            visited.add(edge.target)
          }
        }
      }
    }

    return result
  }

  /**
   * Return all nodes of a given type.
   * @param type  Node category to filter by
   */
  query(type: ContextNodeType): ContextNode[] {
    const result: ContextNode[] = []
    for (const node of this._nodes.values()) {
      if (node.type === type) result.push(node)
    }
    return result
  }

  /**
   * Retrieve a single node by ID.
   * @param id  Node identifier
   */
  getNode(id: string): ContextNode | undefined {
    return this._nodes.get(id)
  }

  /** Total number of nodes in the graph */
  get nodeCount(): number {
    return this._nodes.size
  }

  /** Total number of edges across all nodes */
  get edgeCount(): number {
    let count = 0
    for (const node of this._nodes.values()) {
      count += node.edges.length
    }
    return count
  }

  // ── Serialization ──────────────────────────────────────

  /**
   * Serialize the full graph to a JSON string.
   * Suitable for persistence or transfer.
   */
  serialize(): string {
    const payload: SerializedGraph = {
      nodes: Array.from(this._nodes.values()),
      version: 1,
      exportedAt: Date.now()
    }
    return JSON.stringify(payload)
  }

  /**
   * Restore graph state from a serialized JSON string.
   * Clears any existing nodes before import.
   * @param json  Output from `serialize()`
   */
  deserialize(json: string): void {
    try {
      const payload: SerializedGraph = JSON.parse(json)
      this._nodes.clear()
      for (const node of payload.nodes) {
        this._nodes.set(node.id, node)
      }
    } catch (err) {
      console.error('[RealtimeContextGraph] deserialize error:', err)
    }
  }

  /** Wipe the entire graph */
  clear(): void {
    this._nodes.clear()
  }

  // ── Human-Readable Summary ─────────────────────────────

  /**
   * Generate a concise, human-readable summary of the current
   * context graph — suitable for LLM system-prompt injection.
   */
  getContextSummary(): string {
    if (this._nodes.size === 0) return 'CONTEXT GRAPH: [EMPTY — NO ENTITIES TRACKED]'

    const lines: string[] = []
    lines.push(`═══ CONTEXT GRAPH ═══  (${this._nodes.size} nodes, ${this.edgeCount} edges)`)

    // Group nodes by type for a clean summary
    const grouped = new Map<ContextNodeType, ContextNode[]>()
    for (const node of this._nodes.values()) {
      const list = grouped.get(node.type) || []
      list.push(node)
      grouped.set(node.type, list)
    }

    const typeLabels: Record<ContextNodeType, string> = {
      app: '▸ APPLICATIONS',
      file: '▸ FILES',
      project: '▸ PROJECTS',
      browser_tab: '▸ BROWSER TABS',
      task: '▸ TASKS',
      person: '▸ PEOPLE',
      concept: '▸ CONCEPTS'
    }

    for (const [type, label] of Object.entries(typeLabels) as Array<[ContextNodeType, string]>) {
      const nodes = grouped.get(type)
      if (!nodes || nodes.length === 0) continue

      lines.push(label)
      for (const node of nodes.slice(0, 10)) {
        const dataPreview = this._summarizeNodeData(node)
        const edgeCount = node.edges.length
        const edgeSuffix = edgeCount > 0 ? ` [${edgeCount} connections]` : ''
        lines.push(`  • ${node.id}: ${dataPreview}${edgeSuffix}`)
      }
      if (nodes.length > 10) {
        lines.push(`  … and ${nodes.length - 10} more`)
      }
    }

    return lines.join('\n')
  }

  /** Create a brief string preview of a node's data */
  private _summarizeNodeData(node: ContextNode): string {
    const parts: string[] = []
    const d = node.data

    if (d.name && typeof d.name === 'string') parts.push(d.name)
    if (d.title && typeof d.title === 'string') parts.push(`"${d.title}"`)
    if (d.path && typeof d.path === 'string') parts.push(d.path as string)
    if (d.language && typeof d.language === 'string') parts.push(`[${d.language}]`)
    if (d.framework && typeof d.framework === 'string') parts.push(`(${d.framework})`)

    return parts.length > 0 ? parts.join(' ') : JSON.stringify(d).slice(0, 80)
  }
}

// ── Singleton Export ────────────────────────────────────────

export const realtimeContextGraph = new RealtimeContextGraph()
