import { describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'

describe('actual OS HWND reuse', () => {
  it('does not carry a destroyed window epoch into a reused handle', async () => {
    const result = await promisify(execFile)(process.env.KREO_WORKER_TEST_EXECUTABLE || resolve('.tools/phase01-audit-worker/Kreo.WindowsWorker.exe'), ['--identity-fixture'], {
      windowsHide: true, timeout: 115000, env: { ...process.env, DOTNET_ROOT: resolve('.tools/dotnet') }
    })
    const evidence = JSON.parse(result.stdout.trim())
    await writeFile(resolve('mock_data/windows-hwnd-reuse.json'), JSON.stringify(evidence))
    expect(evidence.reused).toBe(true)
    expect(evidence.staleIdentityRejected).toBe(true)
  }, 120000)
})
