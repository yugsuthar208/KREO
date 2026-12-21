import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mcpEngine, MCPServerConfig, MCPToolDefinition } from '../src/main/core/harness/MCPEngine'

// Seed discovery metadata only; no real server or tool execution is simulated as success.
const state = mcpEngine as unknown as { servers: Map<string, MCPServerConfig>; tools: Map<string, MCPToolDefinition> }

describe('MCP outcome truth', () => {
  beforeEach(() => { state.servers.clear(); state.tools.clear() })
  afterEach(async () => {
    await mcpEngine.closeAll()
    ;(mcpEngine as unknown as { requestTimeoutMs: number }).requestTimeoutMs = 5000
  })

  it('fails honestly when a tool schema has no connected execution route', async () => {
    const tool = { name: 'send', serverName: 'offline' }
    state.tools.set('offline:send', tool)
    state.tools.set('send', tool)
    state.servers.set('offline', { name: 'offline' })
    const result = await mcpEngine.callTool('send', {}, 'offline')
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.errorCode).toBe('MCP_SERVER_UNAVAILABLE')
  })

  it('does not route a server-qualified tool to another server with the same name', async () => {
    state.tools.set('send', { name: 'send', serverName: 'wrong' })
    const result = await mcpEngine.callTool('send', {}, 'missing')
    expect(result.success).toBe(false)
    expect(result.error).toContain('MCP_TOOL_NOT_FOUND')
  })

  it('lists same-named tools from different servers independently', () => {
    state.tools.set('a:send', { name: 'send', serverName: 'a' })
    state.tools.set('b:send', { name: 'send', serverName: 'b' })
    expect(mcpEngine.getTools().map(tool => tool.serverName).sort()).toEqual(['a', 'b'])
  })

  it('rejects an ambiguous unqualified tool name', async () => {
    state.tools.set('a:send', { name: 'send', serverName: 'a' })
    state.tools.set('b:send', { name: 'send', serverName: 'b' })
    state.tools.set('send', { name: 'send', serverName: 'b' })
    expect((await mcpEngine.callTool('send')).success).toBe(false)
  })

  it('rejects real child-process output that is not a tool response', async () => {
    // The SDK ignores non-JSON log lines; the bounded handshake must still fail.
    ;(mcpEngine as unknown as { requestTimeoutMs: number }).requestTimeoutMs = 300
    state.tools.set('real:inspect', { name: 'inspect', serverName: 'real' })
    state.servers.set('real', { name: 'real', command: process.execPath, args: ['-e', 'process.stdin.on("data", () => console.log("not-json"))'] })
    const result = await mcpEngine.callTool('inspect', {}, 'real')
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.errorCode).toBe('MCP_CONNECTION_FAILED')
    expect(result.started).toBe(false)
  })

  it('handles a missing executable without unhandled errors or success', async () => {
    state.tools.set('real:inspect', { name: 'inspect', serverName: 'real' })
    state.servers.set('real', { name: 'real', command: 'kreo_nonexistent_server_9b7f.exe' })
    const result = await mcpEngine.callTool('inspect', {}, 'real')
    expect(result.success).toBe(false)
    expect(result.errorCode).toBe('MCP_SPAWN_FAILED')
  })
})
