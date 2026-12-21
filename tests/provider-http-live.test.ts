import { describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { universalAccessToolHarness } from '../src/main/core/harness/UniversalAccessToolHarness'

describe('owned HTTP business and resource boundaries', () => {
  it('separates HTTP status from effects, verifies readback and bounds oversized responses', async () => {
    const root = mkdtempSync(resolve('mock_data/http-postcondition-'))
    const effect = resolve(root, 'effect.txt')
    const server = createServer((request, response) => {
      if (request.url === '/large') { response.end('x'.repeat(5 * 1024 * 1024 + 1)); return }
      if (request.url === '/write') writeFileSync(effect, 'ACTUAL HTTP EFFECT')
      response.end('acknowledged')
    })
    await new Promise<void>(resolveReady => server.listen(0, '127.0.0.1', resolveReady))
    const address = server.address() as { port: number }
    const base = `http://127.0.0.1:${address.port}`
    try {
      expect((await universalAccessToolHarness.httpRequest(base)).verified).toBe(false)
      const result = await universalAccessToolHarness.httpRequest(base + '/write', { method: 'POST',
        verify: async () => readFileSync(effect, 'utf8') === 'ACTUAL HTTP EFFECT' })
      expect(result.verified).toBe(true)
      expect((await universalAccessToolHarness.httpRequest(base + '/large')).success).toBe(false)
    } finally { await new Promise<void>(resolveClose => server.close(() => resolveClose())) }
  })
})
