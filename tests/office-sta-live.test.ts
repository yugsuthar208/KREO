import { describe, expect, it, vi } from 'vitest'
import { resolve } from 'node:path'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { NativeWindowsWorkerClient } from '../src/main/core/screen/NativeWindowsWorkerClient'
import { OfficeAutomationProvider } from '../src/main/core/screen/OfficeAutomationProvider'

describe('real owned Excel STA lane', () => {
  const executable = process.env.KREO_WORKER_TEST_EXECUTABLE || resolve('.tools/phase01-audit-worker/Kreo.WindowsWorker.exe')
  const runtime = process.env.KREO_WORKER_TEST_EXECUTABLE ? undefined : resolve('.tools/dotnet')
  it('writes an owned workbook and independently reopens its cell', async () => {
    const root = mkdtempSync(resolve('mock_data/office-owned-'))
    const client = new NativeWindowsWorkerClient(executable, runtime, 15000, root)
    try {
      const health = await client.request('officeHealth')
      expect(health.success, JSON.stringify(health)).toBe(true)
      expect(health.data.apartment).toBe('STA')
      const write = await client.request('officeWrite', { filename: 'owned.xlsx', value: 'KREO Office Ω 123' })
      expect(write.success, JSON.stringify(write)).toBe(true)
      expect(write.verified).toBe(false)
      expect(readFileSync(resolve(root, 'owned.xlsx')).subarray(0, 2).toString()).toBe('PK')
      const read = await client.request('officeRead', { filename: 'owned.xlsx' })
      expect(read.success, JSON.stringify(read)).toBe(true)
      expect(read.data.value).toBe('KREO Office Ω 123')
      expect((await client.request('officeRead', { filename: '../outside.xlsx' })).success).toBe(false)
      expect((await new OfficeAutomationProvider(client).createVerifiedWorkbook('production.xlsx', '=literal, not formula')).verified).toBe(true)
    } finally { client.stop() }
  }, 45000)
  it('cancels a real owned STA hang and cleans only its owned Excel process', async () => {
    const root = mkdtempSync(resolve('mock_data/office-fault-'))
    const client = new NativeWindowsWorkerClient(executable, runtime, 15000, root, ['--owned-faults'])
    try {
      const controller = new AbortController()
      const pending = client.request('officeHealth', { hold: true }, controller.signal)
      const evidence = resolve(root, 'owned-process.json')
      await vi.waitFor(() => expect(existsSync(evidence)).toBe(true), { timeout: 10000 })
      const { pid } = JSON.parse(readFileSync(evidence, 'utf8'))
      controller.abort()
      expect((await pending).error).toBe('WORKER_CANCELLED')
      await vi.waitFor(() => {
        const process = execFileSync('tasklist.exe', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true }).toString()
        expect(process.includes(`"${pid}"`)).toBe(false)
      }, { timeout: 5000 })
    } finally { client.stop() }
  }, 25000)
})
