import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { mcpEngine, MCPServerConfig, MCPToolDefinition } from '../src/main/core/harness/MCPEngine'
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry'

const engine = mcpEngine as unknown as {
  connectServer(config: MCPServerConfig): Promise<void>
  closeAll(): Promise<void>
  requestTimeoutMs: number
  tools: Map<string, MCPToolDefinition>
}
const dir = path.resolve('mock_data/mcp-session')
fs.mkdirSync(dir, { recursive: true })
const fixture = path.resolve('tests/fixtures/mcp-file-server.cjs')
let sequence = 0
function config(mode = '') {
  const file = path.join(dir, `effect-${Date.now()}-${sequence++}.txt`)
  return { file, server: { name: 'live', command: process.execPath, args: [fixture, file, mode] } }
}
afterEach(async () => { await engine.closeAll?.(); engine.requestTimeoutMs = 5000 })

describe('real negotiated MCP stdio sessions', () => {
  it('cancels an in-flight mutation, preserves its real effect as unknown, and retires the process', async () => {
    const { file, server } = config('hang')
    await engine.connectServer(server)
    const controller = new AbortController()
    const start = performance.now()
    const pending = mcpEngine.callTool('increment', {}, 'live', controller.signal)
    const deadline = Date.now() + 3000
    while (!fs.existsSync(file) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10))
    expect(fs.existsSync(file)).toBe(true)
    controller.abort()
    const result = await pending
    expect(result.status).toBe('unknown')
    expect(result.verified).toBe(false)
    expect(fs.readFileSync(file, 'utf8')).toBe('1')
    expect(CapabilityRegistry.getCapability('mcp_live_increment')?.availability).toBe(false)
    fs.writeFileSync(path.join(dir, 'cancellation.json'), JSON.stringify({ durationMs: performance.now() - start, effectCount: 1, status: result.status }))
  })

  it('negotiates, discovers tools and reuses one process for concurrent file operations', async () => {
    const { file, server } = config()
    await Promise.all([engine.connectServer(server), engine.connectServer(server)])
    const started = performance.now()
    const results = await Promise.all(Array.from({ length: 20 }, () => mcpEngine.callTool('increment', {}, 'live')))
    expect(results.every(result => result.success && !result.verified && result.status === 'accepted')).toBe(true)
    const pids = results.map(result => JSON.parse(result.data.content[0].text).pid)
    expect(new Set(pids).size).toBe(1)
    expect(fs.readFileSync(file, 'utf8')).toBe('20') // Independent business-effect readback.
    fs.writeFileSync(path.join(dir, 'baseline.json'), JSON.stringify({ calls: 20, durationMs: performance.now() - started, pids: [...new Set(pids)] }))
  })

  it('rejects stale schema metadata before dispatch', async () => {
    const { file, server } = config()
    await engine.connectServer(server)
    engine.tools.set('live:missing', { name: 'missing', serverName: 'live' })
    const result = await mcpEngine.callTool('missing', {}, 'live')
    expect(result.success).toBe(false)
    expect(result.started).toBe(false)
    expect(result.errorCode).toBe('MCP_TOOL_NOT_AVAILABLE')
    expect(fs.existsSync(file)).toBe(false)
  })

  it('rejects an incompatible protocol before any tool effect', async () => {
    const { file, server } = config('bad-version')
    await expect(engine.connectServer(server)).rejects.toThrow()
    expect(fs.existsSync(file)).toBe(false)
  })

  it('closes the process and starts a fresh negotiated session on a later explicit call', async () => {
    const { file, server } = config()
    await engine.connectServer(server)
    const first = await mcpEngine.callTool('increment', {}, 'live')
    const pid = JSON.parse(first.data.content[0].text).pid
    await engine.closeAll()
    expect(() => process.kill(pid, 0)).toThrow()
    const second = await mcpEngine.callTool('increment', {}, 'live')
    expect(second.success).toBe(true)
    expect(JSON.parse(second.data.content[0].text).pid).not.toBe(pid)
    expect(fs.readFileSync(file, 'utf8')).toBe('2')
  })

  it('keeps independently validated servers available when another connects', async () => {
    const first = config().server
    const second = { ...config().server, name: 'other' }
    await engine.connectServer(first)
    await engine.connectServer(second)
    expect(CapabilityRegistry.getCapability('mcp_live_increment')?.availability).toBe(true)
    expect(CapabilityRegistry.getCapability('mcp_other_increment')?.availability).toBe(true)
    await engine.closeAll()
    expect(CapabilityRegistry.getCapability('mcp_live_increment')?.availability).toBe(false)
    expect(CapabilityRegistry.getCapability('mcp_other_increment')?.availability).toBe(false)
  })

  it('measures sequential warm calls with independent file readback', async () => {
    const { file, server } = config()
    const cold = performance.now()
    await engine.connectServer(server)
    const startupMs = performance.now() - cold
    const samples: number[] = []
    const cpuStart = process.cpuUsage()
    let serverMetrics: { rssBytes: number; cpuMicros: { user: number; system: number } } | undefined
    for (let i = 0; i < 50; i++) {
      const start = performance.now()
      const result = await mcpEngine.callTool('increment', {}, 'live')
      expect(result.success).toBe(true)
      serverMetrics = JSON.parse(result.data.content[0].text)
      samples.push(performance.now() - start)
    }
    expect(fs.readFileSync(file, 'utf8')).toBe('50')
    samples.sort((a, b) => a - b)
    fs.writeFileSync(path.join(dir, 'warm-baseline.json'), JSON.stringify({
      samples: samples.length, startupMs, p50Ms: samples[24], p95Ms: samples[47], p99Ms: samples[49],
      parentRssBytes: process.memoryUsage().rss, parentCpuMicros: process.cpuUsage(cpuStart),
      serverMetrics,
      scope: 'Owned file-server fixture; parent RSS/CPU include Vitest. No external-app verification.'
    }, null, 2))
  })

  it.each(['crash', 'hang'])('reports %s after a real write as unknown without replay', async mode => {
    const { file, server } = config(mode)
    await engine.connectServer(server)
    // Only the faulted mutation uses the short budget; startup is measured separately.
    engine.requestTimeoutMs = 150
    const result = await mcpEngine.callTool('increment', {}, 'live')
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.status).toBe('unknown')
    expect(fs.readFileSync(file, 'utf8')).toBe('1')
  })
})
