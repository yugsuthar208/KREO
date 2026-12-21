import { describe, expect, it } from 'vitest'
import { readFileSync, mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { universalAccessToolHarness } from '../src/main/core/harness/UniversalAccessToolHarness'

describe('real CLI postconditions', () => {
  it('does not equate zero exit with a verified business effect', async () => {
    const result = await universalAccessToolHarness.executeCommand('node -e "process.exit(0)"')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    expect(result.status).toBe('accepted')
  })
  it('verifies an owned file by independent readback', async () => {
    const directory = mkdtempSync(resolve('mock_data/postcondition-'))
    const result = await universalAccessToolHarness.executeCommand('node -e "require(\'fs\').writeFileSync(\'effect.txt\',\'OWNED EFFECT\')"', {
      cwd: directory, verify: async () => readFileSync(resolve(directory, 'effect.txt'), 'utf8') === 'OWNED EFFECT'
    })
    expect(result.verified).toBe(true)
  })
})
