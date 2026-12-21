import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { planningEngine } from '../src/main/core/PlanningEngine'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'
import { agentOrchestrator } from '../src/main/core/agents/AgentOrchestrator'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'

describe('planner postcondition truth', () => {
  beforeEach(() => {
    activeTaskManager.clearAll(); commandOwnershipManager.resetSession(); planningEngine.resetMetrics()
    vi.spyOn(windowsUIAProvider, 'getActiveWindow').mockReturnValue(null)
    vi.spyOn(windowsUIAProvider, 'getUIATree').mockResolvedValue(null)
  })
  afterEach(() => vi.restoreAllMocks())

  it('does not replace failed verification with fabricated recovery', async () => {
    vi.spyOn(CapabilityExecutor, 'executeIntent').mockResolvedValue({ success: false, verified: false })
    vi.spyOn(agentOrchestrator, 'delegateTask').mockResolvedValue({ taskId: 'fixture', agentId: 'fixture', status: 'failed', error: 'NO_EXECUTOR', duration: 0, timestamp: Date.now() })
    const plan = await planningEngine.createPlan('unsupported_fixture_operation')
    const result = await planningEngine.executePlan(plan.id)
    expect(result.status).toBe('failed')
    expect(result.steps[0].verificationStatus).toBe('FAILED')
  })

  it('does not assume absent verification means verified', async () => {
    vi.spyOn(CapabilityExecutor, 'executeIntent').mockResolvedValue({ success: true } as never)
    const plan = await planningEngine.createPlan('unverified_fixture_operation')
    expect((await planningEngine.executePlan(plan.id)).status).toBe('failed')
  })

  it('does not delegate an uncertain mutation to another agent', async () => {
    vi.spyOn(CapabilityExecutor, 'executeIntent').mockResolvedValue({ success: false, verified: false, status: 'unknown' })
    const delegate = vi.spyOn(agentOrchestrator, 'delegateTask')
    const plan = await planningEngine.createPlan('uncertain_fixture_operation')
    expect((await planningEngine.executePlan(plan.id)).status).toBe('failed')
    expect(delegate).not.toHaveBeenCalled()
  })
})
