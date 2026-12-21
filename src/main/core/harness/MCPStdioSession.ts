import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/client/stdio'
import type { MCPServerConfig, MCPToolDefinition } from './MCPEngine'

/** One negotiated stdio or HTTP session; never retries an uncertain tool mutation. */
export class MCPStdioSession {
  readonly client = new Client({ name: 'kreo', version: '2.0.0' }, { capabilities: {} })
  readonly transport: StdioClientTransport | StreamableHTTPClientTransport
  readonly tools = new Map<string, MCPToolDefinition>()
  private closed = false
  private controller = new AbortController()
  private transportError?: Error
  private closing?: Promise<void>
  private timeoutMs = 5000
  private negotiated = false
  private inventoryDirty = true
  private inventoryGeneration = 0
  private refreshing?: Promise<void>

  constructor(readonly config: MCPServerConfig, private disconnected: () => void,
    private inventoryChanged: (valid: boolean) => void = () => {}) {
    const token = async () => {
      const value = config.authTokenEnv ? process.env[config.authTokenEnv] : undefined
      if (config.authTokenEnv && (!value || value.length > 65536 || /[\r\n\0]/.test(value))) throw new Error('MCP_AUTH_TOKEN_UNAVAILABLE')
      return value
    }
    this.transport = config.url ? new StreamableHTTPClientTransport(new URL(config.url), {
      ...(config.authTokenEnv ? { authProvider: { token } } : {}),
      requestInit: { redirect: 'error' },
      onInsufficientScope: 'throw', maxStepUpRetries: 0,
      fetch: async (input, init) => {
        const response = await fetch(input, init)
        if (!response.body) return response
        const limit = 1024 * 1024
        const declared = Number(response.headers.get('content-length'))
        if (declared > limit) {
          await response.body.cancel()
          throw new Error('MCP_HTTP_RESPONSE_LIMIT')
        }
        let received = 0
        const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            received += chunk.byteLength
            if (received > limit) controller.error(new Error('MCP_HTTP_RESPONSE_LIMIT'))
            else controller.enqueue(chunk)
          }
        }))
        // Budget each response/continuous stream; reaching it retires the session.
        return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
      },
      reconnectionOptions: { initialReconnectionDelay: 100, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1.5, maxRetries: 0 }
    }) : new StdioClientTransport({
      command: config.command!, args: config.args,
      cwd: config.cwd,
      env: { ...getDefaultEnvironment(), ...config.env },
      stderr: 'pipe', maxBufferSize: 1024 * 1024
    })
    if (this.transport instanceof StdioClientTransport) this.transport.stderr?.on('data', () => {}) // Drain; do not log secrets.
    this.client.onclose = () => {
      this.closed = true
      this.controller.abort()
      this.disconnected()
    }
    this.client.onerror = error => {
      this.transportError ||= error
      this.controller.abort()
      void this.close()
    }
    this.client.setNotificationHandler('notifications/tools/list_changed', () => {
      if (this.closed) return
      this.inventoryGeneration++
      if (!this.inventoryDirty) {
        this.inventoryDirty = true
        this.tools.clear()
        this.inventoryChanged(false)
      }
      if (this.negotiated) void this.waitForInventory().catch(() => {})
    })
  }

  async initialize(timeout: number, requestTimeout = timeout): Promise<void> {
    this.timeoutMs = requestTimeout
    const timer = setTimeout(() => this.controller.abort(), timeout)
    try {
      await this.client.connect(this.transport, { timeout, signal: this.controller.signal })
      this.negotiated = true
      await this.waitForInventory()
      if (this.closed || this.controller.signal.aborted) throw new Error('MCP_CONNECTION_CLOSED')
    } catch (error) {
      await this.close()
      throw this.transportError || error
    } finally { clearTimeout(timer) }
  }

  async waitForInventory(forceRefresh = false): Promise<void> {
    if (forceRefresh && !this.inventoryDirty && !this.refreshing) {
      this.inventoryGeneration++
      this.inventoryDirty = true
      this.tools.clear()
      this.inventoryChanged(false)
    }
    if (!this.inventoryDirty) return
    if (!this.refreshing) {
      const task = this.readInventory().catch(async error => { await this.close(); throw error })
      this.refreshing = task
      void task.finally(() => { if (this.refreshing === task) this.refreshing = undefined }).catch(() => {})
    }
    await this.refreshing
  }

  private async readInventory(): Promise<void> {
    const timer = setTimeout(() => this.controller.abort(), this.timeoutMs)
    try {
      for (let attempt = 0; attempt < 8; attempt++) {
        const generation = this.inventoryGeneration
        const fresh = new Map<string, MCPToolDefinition>()
        let cursor: string | undefined
        const cursors = new Set<string>()
        do {
          const page = await this.client.listTools(cursor ? { cursor } : undefined, {
            timeout: this.timeoutMs, signal: this.controller.signal, cacheMode: 'refresh'
          })
          for (const tool of page.tools) {
            if (fresh.has(tool.name)) throw new Error('MCP_DUPLICATE_TOOL')
            fresh.set(tool.name, { name: tool.name, description: tool.description,
              inputSchema: tool.inputSchema, serverName: this.config.name })
          }
          cursor = page.nextCursor
          if (fresh.size > 1000 || (cursor && cursors.has(cursor)) || cursors.size >= 100) {
            throw new Error('MCP_DISCOVERY_LIMIT')
          }
          if (cursor) cursors.add(cursor)
        } while (cursor)
        if (this.closed || this.controller.signal.aborted) throw new Error('MCP_CONNECTION_CLOSED')
        if (generation !== this.inventoryGeneration) continue
        this.tools.clear()
        for (const [name, tool] of fresh) this.tools.set(name, tool)
        this.inventoryDirty = false
        this.inventoryChanged(true)
        return
      }
      throw new Error('MCP_INVENTORY_UNSTABLE')
    } finally { clearTimeout(timer) }
  }

  async call(name: string, args: Record<string, unknown>, timeout: number, signal?: AbortSignal) {
    if (this.inventoryDirty || !this.tools.has(name)) throw new Error('MCP_STALE_INVENTORY')
    return this.client.callTool({ name, arguments: args }, {
      timeout, maxTotalTimeout: timeout, resetTimeoutOnProgress: false,
      signal: signal ? AbortSignal.any([this.controller.signal, signal]) : this.controller.signal
    })
  }

  async close(): Promise<void> {
    this.controller.abort()
    // close() also reaps a process that failed before Client.connect completed.
    this.closing ||= this.transport.close().catch(() => {}).then(() => {
      if (!this.closed) {
        this.closed = true
        this.disconnected()
      }
    })
    await this.closing
  }
}
