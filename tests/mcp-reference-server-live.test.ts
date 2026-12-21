import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { mcpEngine } from '../src/main/core/harness/MCPEngine'
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'

// Official external server installed in excluded verification tooling, not a custom fixture.
const version = '2026.8.31'
const installed = path.resolve('.tools/mcp-interop/node_modules/@modelcontextprotocol/server-filesystem')
const root = path.resolve('mock_data/mcp-reference')
let allowed: string
let outside: string
let startupMs: number
beforeAll(async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'))
  expect(manifest.version).toBe(version)
  fs.mkdirSync(root, { recursive: true })
  const run = fs.mkdtempSync(path.join(root, 'run-'))
  allowed = path.join(run, 'allowed'); outside = path.join(run, 'outside')
  fs.mkdirSync(allowed); fs.mkdirSync(outside)
  const started = performance.now()
  await mcpEngine.connectServer({ name: 'referencefiles', command: process.execPath,
    args: [path.join(installed, 'dist/index.js'), allowed], startupTimeoutMs: 15000 })
  startupMs = performance.now() - started
}, 15000)
afterAll(async () => { await mcpEngine.closeAll() })

describe('official filesystem MCP server interoperability', () => {
  it('discovers and routes writes, preserving unverified outcome and exact independent readback', async () => {
    const target = path.join(allowed, 'Unicode Ω & exact.txt')
    const content = 'KREO\nUnicode Ω 😀\nLiteral & $() and "quotes"\n'
    expect(CapabilityRegistry.getCapability('mcp_referencefiles_write_file')?.availability).toBe(true)
    const result = await CapabilityExecutor.executeIntent('referencefiles write_file', { path: target, content })
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    expect(result.status).toBe('accepted')
    expect(fs.readFileSync(target, 'utf8')).toBe(content)
    const read = await mcpEngine.callTool('read_text_file', { path: target }, 'referencefiles')
    expect(read.success).toBe(true)
    expect(read.data.content.some((item: { type: string; text?: string }) => item.type === 'text' && item.text === content)).toBe(true)
  })

  it('rejects reading and writing outside the server allowlist', async () => {
    const protectedFile = path.join(outside, 'owned-boundary.txt')
    fs.writeFileSync(protectedFile, 'owned-outside-data')
    const read = await mcpEngine.callTool('read_text_file', { path: protectedFile }, 'referencefiles')
    expect(read.success).toBe(false)
    expect(read.verified).toBe(false)
    const write = await mcpEngine.callTool('write_file', { path: protectedFile, content: 'must-not-change' }, 'referencefiles')
    expect(write.success).toBe(false)
    expect(write.status).toBe('unknown')
    expect(fs.readFileSync(protectedFile, 'utf8')).toBe('owned-outside-data')
  })

  it('rejects invalid tool input without creating a file', async () => {
    const target = path.join(allowed, 'invalid-input.txt')
    const result = await mcpEngine.callTool('write_file', { path: target, content: 123 }, 'referencefiles')
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(fs.existsSync(target)).toBe(false)
    // Protocol/schema failures remain conservative; reconnect for later explicit read-only work.
    await mcpEngine.connectServer({ name: 'referencefiles', command: process.execPath,
      args: [path.join(installed, 'dist/index.js'), allowed], startupTimeoutMs: 15000 })
  })

  it('measures warm reads and verifies actual move effects independently', async () => {
    const source = path.join(allowed, 'move-source.txt')
    const destination = path.join(allowed, 'move-destination.txt')
    fs.writeFileSync(source, 'independent-move-proof')
    const move = await mcpEngine.callTool('move_file', { source, destination }, 'referencefiles')
    expect(move.success).toBe(true)
    expect(move.verified).toBe(false)
    expect(fs.existsSync(source)).toBe(false)
    expect(fs.readFileSync(destination, 'utf8')).toBe('independent-move-proof')
    const samples: number[] = []
    const cpuStart = process.cpuUsage()
    for (let i = 0; i < 30; i++) {
      const started = performance.now()
      const result = await mcpEngine.callTool('read_text_file', { path: destination }, 'referencefiles')
      expect(result.success).toBe(true)
      expect(result.data.content[0].text).toBe('independent-move-proof')
      samples.push(performance.now() - started)
    }
    samples.sort((a, b) => a - b)
    fs.writeFileSync(path.join(root, 'baseline.json'), JSON.stringify({
      package: '@modelcontextprotocol/server-filesystem', version, startupMs, samples: 30,
      p50Ms: samples[14], p95Ms: samples[28], p99Ms: samples[29],
      parentRssBytes: process.memoryUsage().rss, parentCpuMicros: process.cpuUsage(cpuStart),
      scope: 'Official external stdio server; warm local reads. Parent resources include Vitest.'
    }, null, 2))
  })
})
