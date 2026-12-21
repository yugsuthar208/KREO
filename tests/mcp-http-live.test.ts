import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { mcpEngine } from '../src/main/core/harness/MCPEngine'
import { validateMCPServer } from '../src/main/core/harness/MCPConfiguration'

const servers: Server[] = []
afterEach(async () => {
  await mcpEngine.closeAll()
  delete process.env.KREO_HTTP_FIXTURE_TOKEN
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolveClosed => {
    server.closeAllConnections(); server.close(() => resolveClosed())
  })))
})

async function fixture(oversized = false) {
  const directory = mkdtempSync(resolve('mock_data/mcp-http-'))
  const effect = join(directory, 'effect.txt')
  const token = randomBytes(24).toString('hex')
  let denied = 0
  let deniedPosts = 0
  let calls = 0
  let redirectTo: string | undefined
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      denied++; if (request.method === 'POST') deniedPosts++; response.writeHead(401); response.end(); return
    }
    if (redirectTo) { response.writeHead(307, { Location: redirectTo }); response.end(); return }
    if (request.method !== 'POST') { response.writeHead(405); response.end(); return }
    let body = ''
    for await (const chunk of request) body += chunk
    const rpc = JSON.parse(body)
    let result: unknown
    if (rpc.method === 'initialize') result = { protocolVersion: rpc.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'owned-http-fixture', version: '1' } }
    else if (rpc.method === 'tools/list') result = { tools: [{ name: 'increment', inputSchema: { type: 'object' }, ...(oversized ? { description: 'x'.repeat(1024 * 1024) } : {}) }] }
    else if (rpc.method === 'tools/call') {
      calls++
      writeFileSync(effect, String(calls))
      result = { content: [{ type: 'text', text: 'accepted' }] }
    } else { response.writeHead(202); response.end(); return }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result }))
  })
  servers.push(server)
  await new Promise<void>(resolveListening => server.listen(0, '127.0.0.1', resolveListening))
  const address = server.address() as { port: number }
  return { effect, token, url: `http://127.0.0.1:${address.port}/mcp`, redirect: (url: string) => { redirectTo = url }, counters: () => ({ denied, deniedPosts, calls }) }
}

describe('owned authenticated MCP Streamable HTTP', () => {
  it('negotiates and routes real effects without declaring a tool reply verified', async () => {
    const target = await fixture()
    process.env.KREO_HTTP_FIXTURE_TOKEN = target.token
    await mcpEngine.connectServer({ name: 'http-fixture', url: target.url, authTokenEnv: 'KREO_HTTP_FIXTURE_TOKEN' })
    const samples: number[] = []
    for (let index = 0; index < 20; index++) {
      const start = performance.now()
      const result = await mcpEngine.callTool('increment', {}, 'http-fixture')
      expect(result.success).toBe(true)
      expect(result.status).toBe('accepted')
      expect(result.verified).toBe(false)
      samples.push(performance.now() - start)
    }
    expect(readFileSync(target.effect, 'utf8')).toBe('20')
    expect(JSON.stringify(mcpEngine.getServers())).not.toContain(target.token)
    samples.sort((a, b) => a - b)
    writeFileSync(resolve('mock_data/mcp-http-baseline.json'), JSON.stringify({ p50Ms: samples[9], p95Ms: samples[18], calls: 20, effect: 20, parentRssBytes: process.memoryUsage().rss }))
  })

  it('denies incorrect authentication before any tool effect', async () => {
    const target = await fixture()
    process.env.KREO_HTTP_FIXTURE_TOKEN = 'owned-invalid-token'
    await expect(mcpEngine.connectServer({ name: 'http-denied', url: target.url, authTokenEnv: 'KREO_HTTP_FIXTURE_TOKEN' })).rejects.toThrow()
    expect(target.counters().denied).toBeGreaterThan(0)
    expect(target.counters().calls).toBe(0)
    expect(existsSync(target.effect)).toBe(false)
  })

  it('does not replay a mutation after authorization expires', async () => {
    const target = await fixture()
    process.env.KREO_HTTP_FIXTURE_TOKEN = target.token
    await mcpEngine.connectServer({ name: 'http-expired', url: target.url, authTokenEnv: 'KREO_HTTP_FIXTURE_TOKEN' })
    expect((await mcpEngine.callTool('increment', {}, 'http-expired')).success).toBe(true)
    process.env.KREO_HTTP_FIXTURE_TOKEN = 'expired-owned-fixture-token'
    const result = await mcpEngine.callTool('increment', {}, 'http-expired')
    // Mandatory inventory refresh encounters expired auth before tools/call dispatch.
    expect(result.status).toBe('failed')
    expect(result.verified).toBe(false)
    expect(target.counters().calls).toBe(1)
    expect(target.counters().deniedPosts).toBe(1)
    expect(readFileSync(target.effect, 'utf8')).toBe('1')
  })

  it('fails missing configured credentials before any unauthenticated request', async () => {
    const target = await fixture()
    await expect(mcpEngine.connectServer({ name: 'http-missing-token', url: target.url, authTokenEnv: 'KREO_HTTP_FIXTURE_TOKEN' })).rejects.toThrow()
    expect(target.counters()).toEqual({ calls: 0, denied: 0, deniedPosts: 0 })
  })

  it('does not follow a redirect or send credentials to another endpoint', async () => {
    const target = await fixture()
    const sink = await fixture()
    target.redirect(sink.url)
    process.env.KREO_HTTP_FIXTURE_TOKEN = target.token
    await expect(mcpEngine.connectServer({ name: 'http-redirect', url: target.url, authTokenEnv: 'KREO_HTTP_FIXTURE_TOKEN' })).rejects.toThrow()
    expect(sink.counters()).toEqual({ calls: 0, denied: 0, deniedPosts: 0 })
    expect(existsSync(sink.effect)).toBe(false)
  })

  it('rejects oversized real HTTP inventory before mutation dispatch', async () => {
    const target = await fixture(true)
    process.env.KREO_HTTP_FIXTURE_TOKEN = target.token
    await expect(mcpEngine.connectServer({ name: 'http-too-large', url: target.url, authTokenEnv: 'KREO_HTTP_FIXTURE_TOKEN' })).rejects.toThrow()
    expect(target.counters().calls).toBe(0)
    expect(existsSync(target.effect)).toBe(false)
  })

  it.each(['http://example.com/mcp', 'https://user:password@example.com/mcp', 'ftp://127.0.0.1/mcp'])('rejects unsafe configured endpoint %s', url => {
    expect(() => validateMCPServer('invalid-http', { url }, process.cwd())).toThrow('MCP_CONFIG_INVALID')
  })
})
