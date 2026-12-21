import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentOrchestrator } from '../src/main/core/agents/AgentOrchestrator'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'
import { CapabilityRouter } from '../src/main/core/capabilities/CapabilityRouter'
import { dialog } from 'electron'

describe('agent and capability outcome truth', () => {
  afterEach(() => vi.restoreAllMocks())

  it('does not complete an unsupported task through simulated fallback', async () => {
    vi.spyOn(CapabilityExecutor, 'executeIntent').mockResolvedValue({ success: false, verified: false, error: 'NO_CAPABILITY' })
    const result = await agentOrchestrator.delegateTask({
      id: 'truth-unsupported', description: 'unavailable_application_operation_91_' + Date.now(),
      requiredCapabilities: ['code_generation'], priority: 'high'
    })
    expect(result.status).toBe('failed')
    expect(result.error).toContain('NO_CAPABILITY')
  })

  it('does not try another capability after a mutation outcome becomes unknown', async () => {
    const first = vi.fn(async () => ({ success: false, verified: false, status: 'unknown', error: 'Transport disconnected after send' }))
    const second = vi.fn(async () => ({ success: true, verified: true }))
    vi.spyOn(CapabilityRouter, 'routeIntent').mockResolvedValue([
      { id: 'uncertain', name: 'uncertain', execute: first, requiresConfirmation: false },
      { id: 'fallback', name: 'fallback', execute: second, requiresConfirmation: false }
    ] as never)
    const result = await CapabilityExecutor.executeIntent('send fixture message')
    expect(result.status).toBe('unknown')
    expect(second).not.toHaveBeenCalled()
  })

  it('does not retry a capability that throws after dispatch', async () => {
    const fallback = vi.fn(async () => ({ success: true, verified: true }))
    vi.spyOn(CapabilityRouter, 'routeIntent').mockResolvedValue([
      { id: 'throwing', name: 'throwing', execute: async () => { throw new Error('connection lost') }, requiresConfirmation: false },
      { id: 'fallback', name: 'fallback', execute: fallback, requiresConfirmation: false }
    ] as never)
    expect((await CapabilityExecutor.executeIntent('fixture mutation')).status).toBe('unknown')
    expect(fallback).not.toHaveBeenCalled()
  })

  it('honors denial of an existing capability confirmation requirement', async () => {
    const execute = vi.fn()
    vi.spyOn(dialog, 'showMessageBox').mockResolvedValue({ response: 0, checkboxChecked: false })
    vi.spyOn(CapabilityRouter, 'routeIntent').mockResolvedValue([
      { id: 'confirmed', name: 'confirmed', execute, requiresConfirmation: true, requiredPermissions: [] }
    ] as never)
    expect((await CapabilityExecutor.executeIntent('fixture action')).error).toBe('PERMISSION_DENIED')
    expect(execute).not.toHaveBeenCalled()
  })
})
