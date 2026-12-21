import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { NativeWindowsWorkerClient } from '../src/main/core/screen/NativeWindowsWorkerClient'

describe('owned native IPC supervisor fault matrix', () => {
  for (const fault of ['hang', 'crash', 'malformed', 'oversized', 'abort']) {
    it(`retires ${fault} without replay and reconnects to a new owned process`, async () => {
      const root = mkdtempSync(resolve('mock_data/native-fault-'))
      const client = new NativeWindowsWorkerClient(process.execPath, undefined, 700, undefined, [resolve('tests/fixtures/native-worker-fault.cjs')])
      try {
        const first = await client.request('health')
        expect(first.success, JSON.stringify(first)).toBe(true)
        const effect = resolve(root, 'dispatch.txt')
        const controller = new AbortController()
        const pending = client.request('inspect', { fault, effect }, controller.signal)
        if (fault === 'abort') setTimeout(() => controller.abort(), 100)
        const result = await pending
        expect(result.status).toBe('unknown')
        expect(result.verified).toBe(false)
        if (fault === 'abort') expect(result.error).toBe('WORKER_CANCELLED')
        expect(readFileSync(effect, 'utf8')).toBe('dispatch\n')
        const next = await client.request('health')
        expect(next.success, JSON.stringify(next)).toBe(true)
        expect(next.data.pid).not.toBe(first.data.pid)
      } finally { client.stop() }
    })
  }
})
