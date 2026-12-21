import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { mcpEngine, MCPServerConfig, MCPToolDefinition } from '../src/main/core/harness/MCPEngine'
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'

const state = mcpEngine as unknown as {
  servers: Map<string, MCPServerConfig>; tools: Map<string, MCPToolDefinition>; initialized: boolean
}
const root = path.resolve('mock_data/mcp-configuration')
const fixture = path.resolve('tests/fixtures/mcp-file-server.cjs')
let testDir: string
beforeEach(async () => {
  await mcpEngine.closeAll()
  state.servers.clear(); state.tools.clear(); state.initialized = false
  for (const cap of CapabilityRegistry.getAllCapabilities()) {
    if (cap.tags[0] === 'mcp') CapabilityRegistry.unregisterCapability(cap.id)
  }
  fs.mkdirSync(root, { recursive: true })
  testDir = fs.mkdtempSync(path.join(root, 'case-'))
})
afterEach(async () => { await mcpEngine.closeAll() })
function server(name: string, mode = '') {
  return { command: process.execPath, args: [fixture, path.join(testDir, `${name}.txt`), mode] }
}
function config(value: unknown, name = 'servers.json') {
  const file = path.join(testDir, name)
  fs.writeFileSync(file, JSON.stringify(value))
  return file
}

describe('configured MCP routing with real processes', () => {
  it('loads during initialization and routes a discovered capability to its real server', async () => {
    const file = config({ mcpServers: { configured: server('configured') } })
    await mcpEngine.initialize([file])
    expect(CapabilityRegistry.getCapability('mcp_configured_increment')?.availability).toBe(true)
    const result = await CapabilityExecutor.executeIntent('configured increment')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    expect(fs.readFileSync(path.join(testDir, 'configured.txt'), 'utf8')).toBe('1')
    expect(mcpEngine.getTools().some(tool => tool.name === 'servers')).toBe(false)
  })

  it('uses the selected server/tool identity when an execute closure is absent', async () => {
    await mcpEngine.initialize([config({ mcpServers: { alpha: server('alpha'), bravo: server('bravo') } })])
    const cap = CapabilityRegistry.getCapability('mcp_alpha_increment')!
    cap.execute = undefined // The persisted registry intentionally omits closures.
    const result = await CapabilityExecutor.executeIntent('alpha increment', { toolName: 'missing', serverName: 'bravo' })
    expect(result.success).toBe(true)
    expect(fs.readFileSync(path.join(testDir, 'alpha.txt'), 'utf8')).toBe('1')
    expect(fs.existsSync(path.join(testDir, 'bravo.txt'))).toBe(false)
    expect((await mcpEngine.callTool('increment')).success).toBe(false)
  })

  it('keeps disabled entries offline and omits credentials and arguments from server listings', async () => {
    const configured = { ...server('active'), env: { KREO_FIXTURE_MARKER: 'fixture-private-value' } }
    await mcpEngine.initialize([config({ mcpServers: {
      active: configured, disabled: { command: 'must_not_start.exe', disabled: true }
    } })])
    expect(mcpEngine.getServers().find(entry => entry.name === 'disabled')?.connected).toBe(false)
    expect(JSON.stringify(mcpEngine.getServers())).not.toContain('fixture-private-value')
    expect(JSON.stringify(mcpEngine.getServers())).not.toContain(fixture)
    expect((await mcpEngine.callTool('increment', {}, 'disabled')).success).toBe(false)
  })

  it.each([
    { command: process.execPath, args: 'must-be-an-array' },
    { command: process.execPath, args: [false] },
    { command: process.execPath, env: { TOKEN: false } },
    { command: '\u0000' },
    { url: 'http://fixture.invalid/mcp' },
    { command: process.execPath, disabled: 'false' },
    { command: process.execPath, startupTimeoutMs: 30001 },
    { command: process.execPath, startupTimeoutMs: '15000' },
    { command: process.execPath, startupTimeoutMs: 99 }
  ])('rejects invalid configuration without spawning (%j)', async invalid => {
    const result = await mcpEngine.loadConfiguredServers([config({ mcpServers: { invalid } })])
    expect(result.connected).toBe(0)
    expect(result.diagnostics[0].errorCode).toBe('MCP_CONFIG_INVALID')
    expect(mcpEngine.getServers()).toHaveLength(0)
  })

  it('rejects duplicate names across files instead of silently selecting a server', async () => {
    const first = config({ mcpServers: { duplicate: server('first') } }, 'a.json')
    const second = config({ mcpServers: { duplicate: server('second') } }, 'b.json')
    const report = await mcpEngine.loadConfiguredServers([first, second])
    expect(report.connected).toBe(0)
    expect(report.diagnostics.some(item => item.errorCode === 'MCP_CONFIG_DUPLICATE')).toBe(true)
    expect(fs.existsSync(path.join(testDir, 'first.txt'))).toBe(false)
    expect(fs.existsSync(path.join(testDir, 'second.txt'))).toBe(false)
  })

  it('bounds file size and handles malformed JSON without leaking raw content', async () => {
    const malformed = path.join(testDir, 'malformed.json')
    fs.writeFileSync(malformed, '{ "private": "fixture-secret"')
    const oversized = path.join(testDir, 'large.json')
    fs.writeFileSync(oversized, ' '.repeat(1024 * 1024 + 1))
    const report = await mcpEngine.loadConfiguredServers([malformed, oversized])
    expect(report.connected).toBe(0)
    expect(report.diagnostics.map(item => item.errorCode)).toEqual(['MCP_CONFIG_INVALID', 'MCP_CONFIG_LIMIT'])
    expect(JSON.stringify(report)).not.toContain('fixture-secret')
  })

  it('isolates a failed configured process while a valid server remains routable', async () => {
    const report = await mcpEngine.loadConfiguredServers([config({ mcpServers: {
      working: server('working'), missing: { command: 'kreo_missing_config_server.exe' }
    } })])
    expect(report.connected).toBe(1)
    expect(report.failed).toBe(1)
    expect((await mcpEngine.callTool('increment', {}, 'working')).success).toBe(true)
    expect(fs.readFileSync(path.join(testDir, 'working.txt'), 'utf8')).toBe('1')
  })

  it('retires a previously configured server when its replacement file is invalid', async () => {
    const file = config({ mcpServers: { previous: server('previous') } })
    await mcpEngine.loadConfiguredServers([file])
    const first = await mcpEngine.callTool('increment', {}, 'previous')
    const pid = JSON.parse(first.data.content[0].text).pid
    fs.writeFileSync(file, '{')
    const report = await mcpEngine.loadConfiguredServers([file])
    expect(report.connected).toBe(0)
    expect(() => process.kill(pid, 0)).toThrow()
    expect((await mcpEngine.callTool('increment', {}, 'previous')).success).toBe(false)
    expect(CapabilityRegistry.getCapability('mcp_previous_increment')?.availability).not.toBe(true)
    expect(fs.readFileSync(path.join(testDir, 'previous.txt'), 'utf8')).toBe('1')
  })

  it('reports a negotiated empty inventory as connected without exposing capabilities', async () => {
    await mcpEngine.loadConfiguredServers([config({ mcpServers: { empty: server('empty', 'empty') } })])
    expect(mcpEngine.getServers().find(item => item.name === 'empty')?.connected).toBe(true)
    expect(mcpEngine.getTools().filter(tool => tool.serverName === 'empty')).toHaveLength(0)
  })

  it('keeps a stalled startup offline and bounds negotiation', async () => {
    const internal = mcpEngine as unknown as { requestTimeoutMs: number }
    internal.requestTimeoutMs = 300
    try {
      const report = await mcpEngine.loadConfiguredServers([config({ mcpServers: { stalled: server('stalled', 'handshake-hang') } })])
      expect(report.failed).toBe(1)
      expect(mcpEngine.getServers().find(item => item.name === 'stalled')?.connected).toBe(false)
    } finally { internal.requestTimeoutMs = 5000 }
  })

  it('preserves structured arguments, explicit environment and configuration-relative cwd', async () => {
    const configured = server('structured')
    const argument = "Unicode Ω & literal 'quote'\nnew line"
    configured.args.push(argument)
    await mcpEngine.loadConfiguredServers([config({ mcpServers: { structured: {
      ...configured, cwd: '.', env: { KREO_FIXTURE_MARKER: 'owned-fixture-value' }
    } } })])
    const result = await mcpEngine.callTool('increment', {}, 'structured')
    expect(result.success).toBe(true)
    const data = JSON.parse(result.data.content[0].text)
    expect(data.argument).toBe(argument)
    expect(data.marker).toBe('owned-fixture-value')
    expect(data.cwd).toBe(testDir)
  })

  it('keeps names that previously normalized to the same capability ID distinct', async () => {
    await mcpEngine.loadConfiguredServers([config({ mcpServers: {
      'dash-name': server('dash'), dash_name: server('underscore')
    } })])
    const caps = CapabilityRegistry.getAllCapabilities().filter(cap => cap.tags[0] === 'mcp')
    expect(new Set(caps.map(cap => cap.id)).size).toBe(2)
    for (const cap of caps) cap.execute = undefined
    expect((await CapabilityExecutor.executeIntent('dash-name increment')).success).toBe(true)
    expect(fs.readFileSync(path.join(testDir, 'dash.txt'), 'utf8')).toBe('1')
    expect(fs.existsSync(path.join(testDir, 'underscore.txt'))).toBe(false)
  })

  it('does not launch queued configuration work after session cleanup', async () => {
    const pending = mcpEngine.loadConfiguredServers([config({ mcpServers: { cancelled: server('cancelled') } })])
    await mcpEngine.closeAll()
    const report = await pending
    expect(report.connected).toBe(0)
    expect(report.diagnostics.some(item => item.errorCode === 'MCP_CONFIG_CANCELLED')).toBe(true)
    expect(mcpEngine.getServers().some(item => item.connected)).toBe(false)
  })

  it('serializes replacement configurations for the same server identity', async () => {
    await Promise.allSettled(['first', 'second', 'third'].map(name =>
      mcpEngine.connectServer({ name: 'changing', ...server(name) })))
    const result = await mcpEngine.callTool('increment', {}, 'changing')
    expect(result.success).toBe(true)
    expect(fs.readFileSync(path.join(testDir, 'third.txt'), 'utf8')).toBe('1')
    expect(fs.existsSync(path.join(testDir, 'first.txt'))).toBe(false)
    expect(fs.existsSync(path.join(testDir, 'second.txt'))).toBe(false)
  })

  it('bounds the complete configuration inventory before creating sessions', async () => {
    const mcpServers = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`server${i}`, server(`server${i}`)]))
    const report = await mcpEngine.loadConfiguredServers([config({ mcpServers })])
    expect(report.connected).toBe(0)
    expect(report.diagnostics.some(item => item.errorCode === 'MCP_CONFIG_LIMIT')).toBe(true)
    expect(mcpEngine.getServers()).toHaveLength(0)
  })

  it('supports a bounded server startup budget without extending mutation deadlines', async () => {
    const internal = mcpEngine as unknown as { requestTimeoutMs: number }
    internal.requestTimeoutMs = 150
    try {
      const file = config({ mcpServers: { slower: { ...server('slower', 'startup-delay-hang'), startupTimeoutMs: 2000 } } })
      expect((await mcpEngine.loadConfiguredServers([file])).connected).toBe(1)
      const mutation = await mcpEngine.callTool('increment', {}, 'slower')
      expect(mutation.success).toBe(false)
      expect(mutation.status).toBe('unknown')
      expect(mutation.executionTimeMs).toBeLessThan(2000)
      expect(fs.readFileSync(path.join(testDir, 'slower.txt'), 'utf8')).toBe('1')
    } finally { internal.requestTimeoutMs = 5000 }
  })

  it('measures repeat configuration loading while retaining a live process', async () => {
    const file = config({ mcpServers: { measured: server('measured') } })
    const cold = performance.now()
    await mcpEngine.loadConfiguredServers([file])
    const startupMs = performance.now() - cold
    const first = await mcpEngine.callTool('increment', {}, 'measured')
    const pid = JSON.parse(first.data.content[0].text).pid
    const samples: number[] = []
    const cpuStart = process.cpuUsage()
    for (let i = 0; i < 20; i++) {
      const started = performance.now()
      expect((await mcpEngine.loadConfiguredServers([file])).connected).toBe(1)
      samples.push(performance.now() - started)
    }
    const last = await mcpEngine.callTool('increment', {}, 'measured')
    const metrics = JSON.parse(last.data.content[0].text)
    expect(metrics.pid).toBe(pid)
    expect(fs.readFileSync(path.join(testDir, 'measured.txt'), 'utf8')).toBe('2')
    samples.sort((a, b) => a - b)
    fs.writeFileSync(path.join(root, 'baseline.json'), JSON.stringify({
      startupMs, samples: samples.length, p50Ms: samples[9], p95Ms: samples[18], p99Ms: samples[19],
      fixtureRssBytes: metrics.rssBytes, fixtureCumulativeCpuMicros: metrics.cpuMicros,
      parentRssBytes: process.memoryUsage().rss, parentCpuMicros: process.cpuUsage(cpuStart),
      scope: 'Owned file-server; reload includes file read/validation and reuses negotiated session. Parent includes Vitest.'
    }, null, 2))
  })
})
