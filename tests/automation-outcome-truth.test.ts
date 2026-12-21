import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fastPathExecutionLayer } from '../src/main/core/performance/FastPathExecutionLayer'
import { quickActionRegistry } from '../src/main/core/performance/QuickActionRegistry'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { executionRouter } from '../src/main/core/performance/ExecutionRouter'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

describe('automation outcome truth', () => {
  beforeEach(() => {
    commandOwnershipManager.clearAll()
    vi.restoreAllMocks()
  })

  it('does not turn a legacy handler acknowledgement into verified completion', async () => {
    quickActionRegistry.registerAction({ id: 'truth-test', aliases: ['truth test'], description: 'Test action', handler: async () => true })
    const result = await fastPathExecutionLayer.executeWithOwnership('truth test', 'truth-u', 'truth-c')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    const replay = await fastPathExecutionLayer.executeWithOwnership('truth test', 'truth-u', 'truth-c')
    expect(replay.verified).toBe(false)
  })

  it('does not claim a click occurred merely because a UI tree exists', async () => {
    vi.spyOn(windowsUIAProvider, 'getUIATree').mockResolvedValue({ elements: [] } as never)
    const result = await fastPathExecutionLayer.executeWithOwnership('Click NonexistentControl')
    expect(result.success).toBe(false)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('ELEMENT_NOT_FOUND_OR_INCOMPLETE_IDENTITY')
  })

  it('preserves explicit lack of verification through the router without invented timing', async () => {
    vi.spyOn(fastPathExecutionLayer, 'executeWithOwnership').mockResolvedValue({
      handled: true, success: true, verified: false, commandId: 'c', utteranceId: 'u', latencyMs: 100
    })
    const result = await executionRouter.routeAndExecute('Open Notepad')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    expect(result.verificationLatencyMs).toBeUndefined()
  })

  it('verifies an actual filesystem effect independently and preserves evidence on replay', async () => {
    const directory = await mkdtemp(join(process.cwd(), 'mock_data', 'outcome-truth-'))
    const file = join(directory, 'artifact.txt')
    try {
      quickActionRegistry.registerAction({
        id: 'verified-file-test', aliases: ['verified file test'], description: 'Write test artifact',
        handler: async () => { await writeFile(file, 'KREO_REAL_EFFECT'); return true },
        verify: async () => ({ verified: await readFile(file, 'utf8') === 'KREO_REAL_EFFECT', method: 'file-read-back' })
      })
      const result = await fastPathExecutionLayer.executeWithOwnership('verified file test', 'file-u', 'file-c')
      expect(result.verified).toBe(true)
      expect(result.verificationLatencyMs).toBeGreaterThanOrEqual(0)
      const replay = await fastPathExecutionLayer.executeWithOwnership('verified file test', 'file-u', 'file-c')
      expect(replay.verified).toBe(true)
    } finally {
      await rm(directory, { recursive: true })
    }
  })
})
