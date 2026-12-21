import { afterEach, describe, expect, it, vi } from 'vitest'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'
import { CapabilityRouter } from '../src/main/core/capabilities/CapabilityRouter'
import { dialog } from 'electron'
import { agentOrchestrator } from '../src/main/core/agents/AgentOrchestrator'

describe('execution cancellation boundaries', () => {
  afterEach(() => vi.restoreAllMocks())

  it('aborts the provider context when an agent deadline expires', async () => {
    let signal: AbortSignal | undefined
    vi.spyOn(CapabilityExecutor, 'executeIntent').mockImplementation(async (_intent, _args, context) => {
      signal = context?.signal
      return new Promise(resolve => signal!.addEventListener('abort', () => resolve({ success: false, verified: false, status: 'unknown' }), { once: true }))
    })
    const uniqueIntent = 'owned cancellation fixture ' + Date.now()
    const result = await agentOrchestrator.delegateTask({ id: 'cancel-deadline', description: uniqueIntent, requiredCapabilities: ['code_generation'], priority: 'high', timeout: 30 })
    expect(signal?.aborted).toBe(true)
    expect(result.status).not.toBe('completed')
    const repeated = await agentOrchestrator.delegateTask({ id: 'cancel-deadline-repeat', description: uniqueIntent, requiredCapabilities: ['code_generation'], priority: 'high', timeout: 30 })
    expect(repeated.error).toContain('OUTCOME_UNKNOWN')
    expect(CapabilityExecutor.executeIntent).toHaveBeenCalledTimes(1)
  })

  it('does not dispatch after cancellation while waiting for approval', async () => {
    const controller = new AbortController()
    const execute = vi.fn()
    vi.spyOn(CapabilityRouter, 'routeIntent').mockResolvedValue([
      { id: 'approval', name: 'approval', execute, requiresConfirmation: true }
    ] as never)
    vi.spyOn(dialog, 'showMessageBox').mockImplementation(async () => {
      controller.abort()
      return { response: 1, checkboxChecked: false }
    })
    const result = await CapabilityExecutor.executeIntent('owned fixture', {}, { signal: controller.signal })
    expect(result.status).toBe('cancelled')
    expect(execute).not.toHaveBeenCalled()
  })

  it('passes cancellation to providers and rejects late success without retry', async () => {
    const controller = new AbortController()
    const fallback = vi.fn()
    let receivedSignal: AbortSignal | undefined
    vi.spyOn(CapabilityRouter, 'routeIntent').mockResolvedValue([
      { id: 'late', name: 'late', requiresConfirmation: false,
        execute: async (_args: unknown, context: { signal: AbortSignal }) => {
          receivedSignal = context?.signal
          controller.abort()
          return { success: true, verified: true }
        } },
      { id: 'fallback', execute: fallback }
    ] as never)
    const result = await CapabilityExecutor.executeIntent('owned fixture', {}, { signal: controller.signal })
    expect(result.status).toBe('unknown')
    expect(receivedSignal).toBe(controller.signal)
    expect(result.verified).toBe(false)
    expect(fallback).not.toHaveBeenCalled()
  })
})
