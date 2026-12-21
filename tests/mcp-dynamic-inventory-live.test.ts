import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { mcpEngine } from '../src/main/core/harness/MCPEngine'
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry'

const root = path.resolve('mock_data/mcp-dynamic')
let control: string
let effect: string
beforeEach(async () => {
  await mcpEngine.closeAll()
  fs.mkdirSync(root, { recursive: true })
  const dir = fs.mkdtempSync(path.join(root, 'case-'))
  control = path.join(dir, 'inventory.json'); effect = path.join(dir, 'counter.txt')
  fs.writeFileSync(control, JSON.stringify({ tools: ['increment'] }))
  await mcpEngine.connectServer({ name: 'dynamic', command: process.execPath,
    args: [path.resolve('tests/fixtures/mcp-dynamic-server.cjs'), effect, control] })
})
afterEach(async () => { await mcpEngine.closeAll() })
function update(value: Record<string, unknown>) {
  // A fixture reader must not encounter a partially rewritten JSON file.
  fs.writeFileSync(control, JSON.stringify(value))
}
function available(name: string) { return CapabilityRegistry.getCapability(`mcp_dynamic_${name}`)?.availability }

describe('real dynamic MCP inventories', () => {
  it('refreshes unannounced inventory before dispatching a cached tool', async () => {
    update({ tools: ['replacement'], silent: true })
    expect(available('increment')).toBe(true)
    const removed = await mcpEngine.callTool('increment', {}, 'dynamic')
    expect(removed.started).toBe(false)
    expect(removed.errorCode).toBe('MCP_TOOL_NOT_AVAILABLE')
    expect(fs.existsSync(effect + '.dispatches')).toBe(false)
    expect(available('replacement')).toBe(true)
  })

  it('invalidates removed tools, publishes new ones and blocks stale dispatch', async () => {
    const started = performance.now()
    update({ tools: ['replacement'], delayMs: 80 })
    await vi.waitFor(() => expect(available('increment')).toBe(false))
    const removed = await mcpEngine.callTool('increment', {}, 'dynamic')
    expect(removed.success).toBe(false)
    expect(removed.started).not.toBe(true)
    await vi.waitFor(() => expect(available('replacement')).toBe(true))
    expect(mcpEngine.getTools().filter(tool => tool.serverName === 'dynamic').map(tool => tool.name)).toEqual(['replacement'])
    expect((await mcpEngine.callTool('replacement', {}, 'dynamic')).success).toBe(true)
    expect(fs.readFileSync(effect, 'utf8')).toBe('1')
    expect(fs.readFileSync(effect + '.dispatches', 'utf8')).toBe('replacement\n')
    fs.writeFileSync(path.join(root, 'baseline.json'), JSON.stringify({ changeThroughVerifiedFileEffectMs: performance.now() - started,
      lists: Number(fs.readFileSync(effect + '.lists', 'utf8')), scope: 'Owned fixture includes watch polling and deliberate 80 ms list delay; not a latency percentile.' }))
  })

  it('coalesces a notification burst without publishing an obsolete response', async () => {
    update({ tools: ['temporary'], delayMs: 180, notifications: 30 })
    await vi.waitFor(() => expect(available('increment')).toBe(false))
    update({ tools: ['final'], delayMs: 20, notifications: 30 })
    await vi.waitFor(() => expect(available('final')).toBe(true), { timeout: 5000 })
    expect(available('temporary')).not.toBe(true)
    expect(Number(fs.readFileSync(effect + '.lists', 'utf8'))).toBeLessThanOrEqual(4)
    expect((await mcpEngine.callTool('final', {}, 'dynamic')).success).toBe(true)
    expect(fs.readFileSync(effect + '.dispatches', 'utf8')).toBe('final\n')
  })

  it('keeps the old inventory unavailable if refresh times out', async () => {
    const internal = mcpEngine as unknown as { sessions: Map<string, { session: { timeoutMs: number } }> }
    internal.sessions.get('dynamic')!.session.timeoutMs = 300
    update({ tools: ['increment'], hang: true })
    await vi.waitFor(() => expect(available('increment')).toBe(false))
    await vi.waitFor(() => expect(mcpEngine.getServers().find(server => server.name === 'dynamic')?.connected).toBe(false), { timeout: 2000 })
    expect(fs.existsSync(effect)).toBe(false)
    expect(fs.existsSync(effect + '.dispatches')).toBe(false)
  })
})
