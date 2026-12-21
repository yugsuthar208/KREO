import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { universalAccessToolHarness } from '../src/main/core/harness/UniversalAccessToolHarness'

describe('owned command process cancellation', () => {
  it('stops a real shell descendant and preserves already committed effects as unknown', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'kreo-cancel-'))
    const ready = join(directory, 'ready.txt')
    const late = join(directory, 'late.txt')
    const script = join(directory, 'fixture.cjs')
    writeFileSync(script, `const fs = require('node:fs'); fs.writeFileSync(${JSON.stringify(ready)}, 'committed'); setTimeout(() => fs.writeFileSync(${JSON.stringify(late)}, 'late mutation'), 2500);`)
    const controller = new AbortController()
    const command = process.platform === 'win32'
      ? `& '${process.execPath.replace(/'/g, "''")}' '${script.replace(/'/g, "''")}'`
      : `'${process.execPath}' '${script}'`
    const start = performance.now()
    const pending = universalAccessToolHarness.executeCommand(command, { signal: controller.signal, timeout: 10000 })
    const deadline = Date.now() + 7000
    while (!existsSync(ready) && Date.now() < deadline) await delay(20)
    expect(existsSync(ready)).toBe(true)
    controller.abort()
    const result = await pending
    expect(result.status).toBe('unknown')
    expect(result.verified).toBe(false)
    expect(readFileSync(ready, 'utf8')).toBe('committed')
    await delay(2800)
    expect(existsSync(late)).toBe(false)
    writeFileSync(join(process.cwd(), 'mock_data', 'command-cancellation-baseline.json'), JSON.stringify({ elapsedMs: performance.now() - start, lateMutation: false, priorEffect: 'preserved', status: result.status }))
  }, 15000)
})
