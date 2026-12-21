/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AI HARNESS — MODEL CONTEXT PROTOCOL (MCP) ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Implements native MCP client discovery, tool registration, and execution
 * following the AI Harness Engineering standard.
 *
 * Scans local MCP server configurations and tool schema definitions
 * (e.g., ~/.gemini/antigravity/mcp/*), exposes tools to KREO's capability
 * ecosystem, and dispatches JSON-RPC requests to active MCP servers.
 *
 * @module MCPEngine
 * @author KREO Neural OS — AI Harness Subsystem
 */

import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import { app } from 'electron'
import { createHash } from 'crypto'
import { MCPStdioSession } from './MCPStdioSession'
import { readMCPConfigurations, validateMCPServer, MCPConfigurationDiagnostic } from './MCPConfiguration'
import { CapabilityRegistry } from '../capabilities/CapabilityRegistry'
import { Capability, CapabilityProvider, ExecutionResult } from '../capabilities/types'

export interface MCPToolDefinition {
  name: string
  description?: string
  parameters?: Record<string, any>
  inputSchema?: Record<string, any>
  serverName: string
  filePath?: string
}

export interface MCPServerConfig {
  name: string
  command?: string
  args?: string[]
  env?: Record<string, string>
  cwd?: string
  disabled?: boolean
  startupTimeoutMs?: number
  url?: string // For SSE / HTTP MCP endpoints
  authTokenEnv?: string // Environment variable name only; never persist/log its value.
}

export class MCPEngine {
  private static instance: MCPEngine | null = null
  private servers: Map<string, MCPServerConfig> = new Map()
  private tools: Map<string, MCPToolDefinition> = new Map()
  private initialized = false
  private configuredServerNames = new Set<string>()
  private configurationQueue: Promise<void> = Promise.resolve()
  private configurationGeneration = 0
  private connectionQueues = new Map<string, Promise<void>>()

  private constructor() {}

  public static getInstance(): MCPEngine {
    if (!MCPEngine.instance) {
      MCPEngine.instance = new MCPEngine()
    }
    return MCPEngine.instance
  }

  /**
   * Initializes MCP Engine, scans local MCP directories, and registers discovered tools.
   */
  public async initialize(configurationFiles?: readonly string[]): Promise<void> {
    if (this.initialized) return

    console.log('[MCPEngine] 🔌 Initializing Model Context Protocol Subsystem...')
    // Availability persisted by a previous process is not a live connection.
    for (const cap of CapabilityRegistry.getAllCapabilities()) {
      if (cap.provider === CapabilityProvider.MCP) {
        cap.availability = false
        cap.healthStatus = 'Offline'
      }
    }
    await this.discoverInstalledMCPTools()
    this.registerToolsWithCapabilityRegistry()
    const configured = await this.loadConfiguredServers(configurationFiles)
    this.initialized = true
    console.log(`[MCPEngine] Loaded ${this.getTools().length} tool definitions across ${this.servers.size} servers; schemas alone remain offline.`)
    console.log(`[MCPEngine] Configured sessions: ${configured.connected} connected, ${configured.failed} failed, ${configured.diagnostics.length} configuration/connection diagnostics.`)
  }

  /** Only KREO-owned config locations may auto-start; imported host schemas remain metadata. */
  public async loadConfiguredServers(files: readonly string[] = [
    path.join(app.getPath('userData'), 'mcp', 'servers.json'),
    path.join(process.cwd(), 'mcp', 'servers.json')
  ]): Promise<{ connected: number; failed: number; diagnostics: MCPConfigurationDiagnostic[] }> {
    const generation = this.configurationGeneration
    const task = this.configurationQueue.then(() => this.applyConfigurations([...files], generation))
    this.configurationQueue = task.then(() => {}, () => {})
    return task
  }

  private async applyConfigurations(files: readonly string[], generation: number): Promise<{
    connected: number; failed: number; diagnostics: MCPConfigurationDiagnostic[]
  }> {
    const snapshot = await readMCPConfigurations(files)
    if (generation !== this.configurationGeneration) return {
      connected: 0, failed: 0, diagnostics: [{ errorCode: 'MCP_CONFIG_CANCELLED' }]
    }
    const nextNames = new Set(snapshot.servers.map(server => server.name))
    for (const name of this.configuredServerNames) {
      if (nextNames.has(name)) continue
      const old = this.sessions.get(name)
      this.sessions.delete(name)
      this.setServerAvailability(name, false)
      await old?.session.close()
      this.servers.delete(name)
      for (const [key, tool] of this.tools) if (tool.serverName === name) this.tools.delete(key)
    }
    this.configuredServerNames = nextNames
    let connected = 0
    let failed = 0
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < snapshot.servers.length && generation === this.configurationGeneration) {
        const server = snapshot.servers[next++]
        if (server.disabled) {
          const old = this.sessions.get(server.name)
          this.sessions.delete(server.name)
          this.setServerAvailability(server.name, false)
          await old?.session.close()
          this.servers.set(server.name, server)
          continue
        }
        try { await this.connectServer(server); connected++ }
        catch {
          failed++
          snapshot.diagnostics.push({ serverName: server.name, errorCode: 'MCP_CONNECTION_FAILED' })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, snapshot.servers.length) }, worker))
    return { connected, failed, diagnostics: snapshot.diagnostics }
  }

  /**
   * Discovers schemas and tools installed in Antigravity or local MCP paths.
   */
  public async discoverInstalledMCPTools(): Promise<void> {
    const candidates = [
      path.join(os.homedir(), '.gemini', 'antigravity', 'mcp'),
      path.join(process.cwd(), 'resources', 'mcp'),
      path.join(process.cwd(), 'mcp')
    ]

    for (const basePath of candidates) {
      if (!fs.existsSync(basePath)) continue

      try {
        const serverDirs = await fs.promises.readdir(basePath, { withFileTypes: true })
        for (const dir of serverDirs) {
          if (!dir.isDirectory()) continue
          const serverName = dir.name
          const serverPath = path.join(basePath, serverName)

          // Register server configuration
          if (!this.servers.has(serverName)) {
            this.servers.set(serverName, { name: serverName })
          }

          // Scan JSON tool schemas in this directory
          const files = await fs.promises.readdir(serverPath)
          for (const file of files) {
            if (!file.endsWith('.json') || file === 'servers.json' || file === 'server.json') continue
            const toolFilePath = path.join(serverPath, file)
            try {
              const raw = await fs.promises.readFile(toolFilePath, 'utf8')
              const schema = JSON.parse(raw)
              const toolName = schema.name || path.basename(file, '.json')

              const toolDef: MCPToolDefinition = {
                name: toolName,
                description: schema.description || `Tool from ${serverName}`,
                parameters: schema.parameters || schema.inputSchema,
                inputSchema: schema.inputSchema || schema.parameters,
                serverName,
                filePath: toolFilePath
              }

              const qualifiedId = `${serverName}:${toolName}`
              this.tools.set(qualifiedId, toolDef)
              this.tools.set(toolName, toolDef) // Also index by bare name
            } catch (err) {
              console.warn(`[MCPEngine] Failed to parse schema for ${file}:`, err)
            }
          }
        }
      } catch (err) {
        console.warn(`[MCPEngine] Error scanning ${basePath}:`, err)
      }
    }
  }

  /**
   * Registers all discovered MCP tools as first-class KREO capabilities.
   */
  private registerToolsWithCapabilityRegistry(): void {
    for (const [key, tool] of this.tools.entries()) {
      if (key !== `${tool.serverName}:${tool.name}`) continue

      const baseId = `mcp_${tool.serverName}_${tool.name}`.toLowerCase().replace(/[^a-z0-9_]/g, '_')
      const capId = /^[a-z0-9]+$/.test(tool.serverName) && /^[a-z0-9_]+$/.test(tool.name)
        ? baseId : `${baseId}_${createHash('sha256').update(JSON.stringify([tool.serverName, tool.name])).digest('hex').slice(0, 16)}`
      const existing = CapabilityRegistry.getCapability(capId)
      if (existing && (existing.provider !== CapabilityProvider.MCP || existing.tags[1] !== tool.serverName || existing.tags[2] !== tool.name)) {
        throw new Error('MCP_CAPABILITY_ID_COLLISION')
      }
      const capability: Capability = {
        id: capId,
        name: `MCP: ${tool.serverName} / ${tool.name}`,
        description: tool.description || `MCP tool from ${tool.serverName}`,
        provider: CapabilityProvider.MCP,
        supportedIntents: [
          tool.name,
          tool.name.replace(/_/g, ' '),
          tool.serverName,
          `${tool.serverName} ${tool.name}`
        ],
        inputSchema: { type: tool.inputSchema?.type || 'object', ...(tool.inputSchema || {}) },
        outputSchema: { type: 'object' },
        requiredPermissions: [],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 0,
        latencyMs: 0,
        availability: this.sessions.get(tool.serverName)?.session.tools.has(tool.name) === true,
        healthStatus: this.sessions.get(tool.serverName)?.session.tools.has(tool.name) === true ? 'Healthy' : 'Offline',
        authenticationStatus: 'NotRequired',
        category: 'MCP Tool',
        tags: ['mcp', tool.serverName, tool.name],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>, context) => {
          return this.callTool(tool.name, args, tool.serverName, context?.signal)
        }
      }

      CapabilityRegistry.registerCapability(capability)
    }
  }

  /**
   * Dispatches an MCP tool call.
   */
  public async callTool(
    toolName: string,
    args: Record<string, any> = {},
    serverName?: string,
    signal?: AbortSignal
  ): Promise<ExecutionResult> {
    const startTime = Date.now()
    if (signal?.aborted) return { success: false, verified: false, started: false, status: 'cancelled', error: 'MCP_CANCELLED_BEFORE_DISPATCH' }
    const matches = this.getTools().filter(tool => tool.name === toolName)
    const targetTool = serverName
      ? this.tools.get(`${serverName}:${toolName}`)
      : this.tools.get(toolName.includes(':') ? toolName : '') || (matches.length === 1 ? matches[0] : undefined)

    if (!targetTool) {
      return {
        success: false,
        verified: false,
        error: `MCP_TOOL_NOT_FOUND: Tool "${toolName}" is not registered on any known MCP server.`,
        executionTimeMs: Date.now() - startTime
      }
    }

    console.log(`[MCPEngine] Executing MCP Tool [${targetTool.serverName}:${targetTool.name}] with args:`, Object.keys(args))

    // If server has an executable or command configured, execute via JSON-RPC stdio
    const serverConfig = this.servers.get(targetTool.serverName)
    if ((serverConfig?.command || serverConfig?.url) && !serverConfig.disabled) {
      return this.dispatchStdioRpc(serverConfig, targetTool.name, args, startTime, signal)
    }

    // A schema or external host installation does not establish a connection.
    return {
      success: false,
      verified: false,
      started: false,
      completed: false,
      errorCode: 'MCP_SERVER_UNAVAILABLE',
      error: `MCP_SERVER_UNAVAILABLE: No connected transport for ${targetTool.serverName}.`,
      executionTimeMs: Date.now() - startTime
    }
  }

  private sessions = new Map<string, { session: MCPStdioSession; ready: Promise<void>; validated: boolean }>()
  private requestTimeoutMs = 5000

  /** Explicit connection validates protocol and live inventory before registration. */
  public async connectServer(server: MCPServerConfig): Promise<void> {
    server = validateMCPServer(server.name, server, process.cwd())
    if (server.disabled) throw new Error('MCP_SERVER_UNAVAILABLE')
    const generation = this.configurationGeneration
    const queued = (this.connectionQueues.get(server.name) || Promise.resolve()).catch(() => {}).then(() =>
      this.connectServerConfiguration(server, generation))
    this.connectionQueues.set(server.name, queued)
    try { await queued }
    finally { if (this.connectionQueues.get(server.name) === queued) this.connectionQueues.delete(server.name) }
  }

  private async connectServerConfiguration(server: MCPServerConfig, generation: number): Promise<void> {
    if (generation !== this.configurationGeneration) throw new Error('MCP_CONNECTION_CLOSED')
    const previous = this.servers.get(server.name)
    if (previous && JSON.stringify(previous) !== JSON.stringify(server)) {
      const current = this.sessions.get(server.name)
      this.sessions.delete(server.name)
      this.setServerAvailability(server.name, false)
      await current?.session.close()
    }
    if (generation !== this.configurationGeneration) throw new Error('MCP_CONNECTION_CLOSED')
    this.servers.set(server.name, server)
    await this.ensureSession(server)
  }

  private async ensureSession(server: MCPServerConfig): Promise<MCPStdioSession> {
    let entry = this.sessions.get(server.name)
    if (entry && JSON.stringify(entry.session.config) !== JSON.stringify(server)) throw new Error('MCP_CONFIG_CHANGED')
    if (!entry) {
      const session = new MCPStdioSession(server, () => {
        if (this.sessions.get(server.name)?.session !== session) return
        this.sessions.delete(server.name)
        this.setServerAvailability(server.name, false)
      }, valid => {
        const current = this.sessions.get(server.name)
        if (current?.session !== session) return
        if (!valid) this.setServerAvailability(server.name, false)
        else if (current.validated) this.publishInventory(server.name, session)
      })
      // Store before starting async negotiation so concurrent callers share it.
      entry = { session, ready: Promise.resolve(), validated: false }
      this.sessions.set(server.name, entry)
      entry.ready = session.initialize(server.startupTimeoutMs ?? this.requestTimeoutMs, this.requestTimeoutMs).then(() => {
        if (this.sessions.get(server.name)?.session !== session) throw new Error('MCP_CONNECTION_CLOSED')
        this.sessions.get(server.name)!.validated = true
        this.publishInventory(server.name, session)
      }).catch(async error => {
        await session.close()
        if (this.sessions.get(server.name)?.session === session) this.sessions.delete(server.name)
        throw error
      })
    }
    await entry.ready
    return entry.session
  }

  private setServerAvailability(serverName: string, available: boolean): void {
    for (const cap of CapabilityRegistry.getAllCapabilities()) {
      if (cap.provider === CapabilityProvider.MCP && cap.tags[1] === serverName) {
        cap.availability = available && this.sessions.get(serverName)?.session.tools.has(cap.tags[2]) === true
        cap.healthStatus = cap.availability ? 'Healthy' : 'Offline'
      }
    }
  }

  private publishInventory(serverName: string, session: MCPStdioSession): void {
    for (const [key, tool] of this.tools) if (tool.serverName === serverName) this.tools.delete(key)
    for (const tool of session.tools.values()) this.tools.set(`${serverName}:${tool.name}`, tool)
    this.registerToolsWithCapabilityRegistry()
    this.setServerAvailability(serverName, true)
  }

  private async dispatchStdioRpc(
    server: MCPServerConfig, toolName: string, args: Record<string, any>, startTime: number, signal?: AbortSignal
  ): Promise<ExecutionResult> {
    let dispatched = false
    let session: MCPStdioSession | undefined
    try {
      session = await this.ensureSession(server)
      // Servers need not emit a notification for every capability change.
      // Validate current inventory before sending a potentially mutating call.
      await session.waitForInventory(true)
      if (signal?.aborted) return { success: false, verified: false, started: false, status: 'cancelled', error: 'MCP_CANCELLED_BEFORE_DISPATCH' }
      if (!session.tools.has(toolName)) return {
        success: false, verified: false, started: false, status: 'failed',
        errorCode: 'MCP_TOOL_NOT_AVAILABLE', error: 'MCP_TOOL_NOT_AVAILABLE: Tool is absent from the live server inventory.',
        executionTimeMs: Date.now() - startTime
      }
      dispatched = true
      const data = await session.call(toolName, args, this.requestTimeoutMs, signal)
      const success = data.isError !== true
      return { success, verified: false, started: true, completed: false,
        status: success ? 'accepted' : 'unknown', data,
        error: success ? undefined : 'MCP_TOOL_ERROR: Reconcile the application state before retry.',
        executionTimeMs: Date.now() - startTime }
    } catch (error) {
      await session?.close()
      const code = !dispatched && (error as NodeJS.ErrnoException).code === 'ENOENT'
        ? 'MCP_SPAWN_FAILED' : dispatched ? 'MCP_OUTCOME_UNKNOWN' : 'MCP_CONNECTION_FAILED'
      return { success: false, verified: false, started: dispatched, completed: false,
        status: dispatched ? 'unknown' : 'failed', errorCode: code,
        error: dispatched ? `${code}: Reconcile the application state before retry.` : `${code}: Server negotiation or discovery failed.`,
        executionTimeMs: Date.now() - startTime }
    }
  }

  public async closeAll(): Promise<void> {
    this.configurationGeneration++
    const entries = [...this.sessions.values()]
    this.sessions.clear()
    for (const server of this.servers.values()) this.setServerAvailability(server.name, false)
    await Promise.all(entries.map(async entry => {
      await entry.session.close()
      await entry.ready.catch(() => {})
    }))
    await Promise.all([...this.connectionQueues.values()].map(pending => pending.catch(() => {})))
    await this.configurationQueue
  }
  public getServers(): Array<{ name: string; configured: boolean; disabled: boolean; connected: boolean }> {
    return Array.from(this.servers.values()).map(server => ({
      name: server.name, configured: !!server.command, disabled: server.disabled === true,
      connected: this.sessions.get(server.name)?.validated === true
    }))
  }

  public getTools(): MCPToolDefinition[] {
    return Array.from(this.tools.entries())
      .filter(([key, tool]) => key === `${tool.serverName}:${tool.name}`)
      .map(([, tool]) => tool)
  }
}

export const mcpEngine = MCPEngine.getInstance()
