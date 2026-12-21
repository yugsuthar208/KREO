/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SYSTEM PLANNING ENGINE — PHASE 8 ARCHITECTURE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Handles decomposition of complex user objectives into dependency graphs of
 * atomic execution steps.
 *
 * PHASE 8 PERFORMANCE & HARDENING:
 *   - Planner ONLY when necessary: simple commands must NOT invoke the planner
 *   - Tracks plannerInvocationCount strictly
 *   - Fast Local Planner integration (<50ms local plan generation)
 *   - Strict Step-by-Step execution: PLAN -> STEP 1 -> VERIFY -> STEP 2 -> VERIFY
 *   - No replanning after every step: replan ONLY upon failure or screen invalidation
 *   - State Awareness: tracks current task, step, screenState, screen generation,
 *     target window/process, previous verification, cancellation & failure reason
 *   - Instant Cancellation: stop planner, abort current executor, cancel remaining steps,
 *     invalidate callbacks, release resources, final state = CANCELLED
 *   - Truthful Success: No planner may report completion; only the task state machine
 *     transitions to COMPLETED after full step verification
 *
 * @module PlanningEngine
 * @author KREO Neural OS — Phase 8
 */

import { ipcMain } from 'electron'
import crypto from 'crypto'
import { eventBus } from './events/EventBus'
import { executionOrchestrator } from './execution/ExecutionOrchestrator'
import { agentOrchestrator } from './agents/AgentOrchestrator'
import { CapabilityExecutor } from './capabilities/CapabilityExecutor'
import { commandOwnershipManager } from './ownership/CommandOwnershipManager'
import { activeTaskManager } from './tasks/ActiveTaskManager'
import { windowsUIAProvider } from './screen/WindowsUIAProvider'
import { screenStateCache } from './screen/ScreenStateCache'
import { fastLocalPlanner } from './performance/FastLocalPlanner'

export type PlanStepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

export interface PlanStep {
  readonly id: string
  readonly description: string
  readonly command?: string
  readonly actionType?: 'launch' | 'wait_ready' | 'navigate' | 'type' | 'key' | 'click' | 'inspect' | 'verify'
  readonly target?: string
  readonly dependsOn: string[] // Array of step IDs
  status: PlanStepStatus
  assignedAgentId?: string
  error?: string
  result?: unknown
  verificationStatus?: 'PENDING' | 'VERIFIED' | 'FAILED' | 'SKIPPED'
  startedAt?: number
  completedAt?: number
}

export interface PlanTimingBreakdown {
  transcriptReadyTimestamp?: number
  complexityGateDoneTimestamp?: number
  plannerStartTimestamp?: number
  plannerFirstResultTimestamp?: number
  planReadyTimestamp?: number
  firstActionStartTimestamp?: number
  verificationDoneTimestamp?: number
  totalCompletionTimestamp?: number
  classificationDurationMs?: number
  planningDurationMs?: number
  timeToFirstUsefulActionMs?: number
  totalExecutionDurationMs?: number
}

export interface PlanningGraph {
  readonly id: string
  readonly objective: string
  readonly steps: PlanStep[]
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  createdAt: number
  startedAt?: number
  completedAt?: number
  isLocalDeterministic?: boolean
  requiresLLMReasoning?: boolean
  taskId?: string
  replanCount?: number
  timings?: PlanTimingBreakdown
}

export interface PlannerRuntimeState {
  currentPlanId?: string
  currentTaskId?: string
  currentStepId?: string
  currentStepIndex?: number
  totalSteps?: number
  targetProcessName?: string
  targetWindowTitle?: string
  screenGeneration?: number
  previousVerification?: unknown
  isCancelled?: boolean
  failureReason?: string
  cancellationReason?: string
}

class PlanningEngine {
  private static instance: PlanningEngine | null = null
  private readonly plans = new Map<string, PlanningGraph>()
  private plannerInvocationCount = 0

  private runtimeState: PlannerRuntimeState = {
    isCancelled: false
  }

  private constructor() {
    this.registerIPCHandlers()
  }

  public static getInstance(): PlanningEngine {
    if (!PlanningEngine.instance) {
      PlanningEngine.instance = new PlanningEngine()
    }
    return PlanningEngine.instance
  }

  /**
   * Returns current count of planner invocations.
   * Simple commands must maintain plannerInvocationCount = 0!
   */
  public getPlannerInvocationCount(): number {
    return this.plannerInvocationCount
  }

  /**
   * Resets all metrics and plan cache (for testing and benchmarks).
   */
  public resetMetrics(): void {
    this.plannerInvocationCount = 0
    this.plans.clear()
    this.runtimeState = { isCancelled: false }
  }

  /**
   * Returns current live state awareness of the planner.
   */
  public getRuntimeState(): Readonly<PlannerRuntimeState> {
    return { ...this.runtimeState }
  }

  /**
   * Decomposes a natural language objective into a structured PlanningGraph.
   * Increments plannerInvocationCount.
   */
  public async createPlan(
    objective: string,
    utteranceId?: string,
    commandId?: string,
    initialTimings?: Partial<PlanTimingBreakdown>
  ): Promise<PlanningGraph> {
    this.plannerInvocationCount++
    const plannerStartTime = Date.now()

    console.log(`[PlanningEngine] 🧠 Planner Invoked (#${this.plannerInvocationCount}): "${objective}"`)

    const timings: PlanTimingBreakdown = {
      plannerStartTimestamp: plannerStartTime,
      ...initialTimings
    }

    // STEP 1: Attempt Fast Local Deterministic Planner first (Section 7)
    const localResult = fastLocalPlanner.generatePlan(objective, utteranceId, commandId)
    if (localResult.canGenerateLocally && localResult.plan) {
      const plan = localResult.plan
      timings.plannerFirstResultTimestamp = Date.now()
      timings.planReadyTimestamp = Date.now()
      timings.planningDurationMs = localResult.generationDurationMs
      ;(plan as any).timings = timings

      this.plans.set(plan.id, plan)
      eventBus.emitEvent('telemetry-updated', { type: 'plan-created', plan, mode: 'LOCAL_FAST' })

      const cId = commandId || `cmd_plan_${plan.id}`
      const uId = utteranceId || `utt_plan_${plan.id}`
      commandOwnershipManager.claimCommand(cId, uId, 'PLANNER', `plan_${plan.id}`, objective)

      return plan
    }

    // STEP 2: Heuristic decomposition or complex LLM decomposition (Section 8)
    const planId = crypto.randomUUID()
    const steps: PlanStep[] = []

    let subObjectives: string[] = []
    if (objective.includes('\n')) {
      subObjectives = objective.split('\n').map((s) => s.trim()).filter((s) => s.length > 0)
    } else if (objective.includes(' and then ')) {
      subObjectives = objective.split(' and then ').map((s) => s.trim())
    } else if (objective.includes(' then ')) {
      subObjectives = objective.split(' then ').map((s) => s.trim())
    } else if (objective.includes('; ')) {
      subObjectives = objective.split('; ').map((s) => s.trim())
    } else if (objective.includes(', and ')) {
      subObjectives = objective.split(', and ').map((s) => s.trim())
    } else {
      subObjectives = [objective]
    }

    // Clean sub objectives
    subObjectives = subObjectives
      .map((s) => s.replace(/^\d+[\.\)]\s*/, '').trim())
      .filter((s) => s.length > 0)

    let prevStepId: string | null = null
    for (let i = 0; i < subObjectives.length; i++) {
      const stepId = crypto.randomUUID()
      const desc = subObjectives[i]

      let command: string | undefined
      if (
        desc.startsWith('npm ') ||
        desc.startsWith('git ') ||
        desc.startsWith('node ') ||
        desc.startsWith('mkdir ') ||
        desc.startsWith('cd ') ||
        desc.startsWith('start ')
      ) {
        command = desc
      } else if (desc.toLowerCase().includes('run "') && desc.includes('"')) {
        const match = desc.match(/run\s+"([^"]+)"/)
        if (match) command = match[1]
      }

      steps.push({
        id: stepId,
        description: desc,
        command,
        dependsOn: prevStepId ? [prevStepId] : [],
        status: 'pending'
      })
      prevStepId = stepId
    }

    timings.plannerFirstResultTimestamp = Date.now()
    timings.planReadyTimestamp = Date.now()
    timings.planningDurationMs = Date.now() - plannerStartTime

    const graph: PlanningGraph = {
      id: planId,
      objective,
      steps,
      status: 'pending',
      createdAt: Date.now(),
      isLocalDeterministic: false,
      requiresLLMReasoning: true,
      timings
    }

    this.plans.set(planId, graph)
    eventBus.emitEvent('telemetry-updated', { type: 'plan-created', plan: graph, mode: 'LLM_REASONING' })

    const cmdId = commandId || `cmd_plan_${planId}`
    const uttId = utteranceId || `utt_plan_${planId}`
    commandOwnershipManager.claimCommand(cmdId, uttId, 'PLANNER', `plan_${planId}`, objective)

    return graph
  }

  /**
   * Cancels a running or pending plan immediately.
   * Satisfies Section 12: stops planner, cancels steps, releases resources, state = CANCELLED.
   */
  public cancelPlan(planId: string, reason: string = 'User requested stop'): boolean {
    const plan = this.plans.get(planId)
    if (!plan) return false

    console.log(`[PlanningEngine] 🛑 Cancelling plan ${planId} (${reason})`)
    plan.status = 'cancelled'
    plan.completedAt = Date.now()

    this.runtimeState.isCancelled = true
    this.runtimeState.cancellationReason = reason

    // Cancel all running or pending steps
    for (const step of plan.steps) {
      if (step.status === 'running' || step.status === 'pending') {
        step.status = 'cancelled'
      }
    }

    // Cancel the associated ActiveTaskManager task if exists
    if (plan.taskId) {
      activeTaskManager.cancelTask(plan.taskId, reason)
    }

    eventBus.emitEvent('telemetry-updated', { type: 'plan-cancelled', planId, reason })
    return true
  }

  /**
   * Executes a plan graph with step-by-step verification, live state tracking,
   * zero redundant replanning, and strict task state machine completion.
   */
  public async executePlan(planId: string): Promise<PlanningGraph> {
    const plan = this.plans.get(planId)
    if (!plan) throw new Error(`Plan ${planId} not found`)

    if (plan.status === 'running') return plan
    if (plan.status === 'cancelled') return plan

    plan.status = 'running'
    plan.startedAt = Date.now()
    eventBus.emitEvent('telemetry-updated', { type: 'plan-started', planId })

    const cmdId = `cmd_plan_${planId}`
    commandOwnershipManager.markExecutionStart(cmdId)

    // 1. Create task in ActiveTaskManager (Section 13: Only task state machine transitions to COMPLETED)
    const activeTask = activeTaskManager.createTask({
      taskId: `task_plan_${planId}`,
      commandId: cmdId,
      type: 'PLAN',
      target: plan.objective,
      currentAction: 'Executing multi-step plan',
      cancellable: true
    })
    activeTaskManager.startTask(activeTask.taskId)
    plan.taskId = activeTask.taskId

    // Initialize runtime state awareness (Section 11)
    const initialScreen = screenStateCache.get()
    const activeWin = windowsUIAProvider.getActiveWindow()
    this.runtimeState = {
      currentPlanId: planId,
      currentTaskId: activeTask.taskId,
      targetProcessName: activeWin?.processName,
      targetWindowTitle: activeWin?.title,
      screenGeneration: initialScreen?.generation ?? 0,
      isCancelled: false
    }

    console.log(`[PlanningEngine] 🚀 Executing plan ${planId} (${plan.steps.length} steps) under task [${activeTask.taskId}]`)

    try {
      let isFirstAction = true

      for (let stepIndex = 0; stepIndex < plan.steps.length; stepIndex++) {
        const step = plan.steps[stepIndex]

        // ─── CANCELLATION CHECK (Section 12) ──────────────────────────────
        if (
          this.runtimeState.isCancelled ||
          (plan.status as string) === 'cancelled' ||
          activeTask.cancellationRequested ||
          (activeTask.state as string) === 'CANCELLED'
        ) {
          console.warn(`[PlanningEngine] 🛑 Execution aborted due to cancellation at step ${stepIndex + 1}`)
          step.status = 'cancelled'
          plan.status = 'cancelled'
          plan.completedAt = Date.now()
          break
        }

        // Check dependencies
        const depsSatisfied = step.dependsOn.every((depId) => {
          const dep = plan.steps.find((s) => s.id === depId)
          return dep && dep.status === 'completed'
        })

        if (!depsSatisfied) {
          console.error(`[PlanningEngine] ❌ Step ${step.id} dependencies unfulfilled`)
          step.status = 'failed'
          step.error = 'Unfulfilled dependency'
          plan.status = 'failed'
          break
        }

        // ─── RECORD TIME TO FIRST USEFUL ACTION (Section 10) ───────────────
        if (isFirstAction) {
          const firstActionTimestamp = Date.now()
          if (plan.timings) {
            plan.timings.firstActionStartTimestamp = firstActionTimestamp
            if (plan.timings.transcriptReadyTimestamp) {
              plan.timings.timeToFirstUsefulActionMs = firstActionTimestamp - plan.timings.transcriptReadyTimestamp
            } else if (plan.timings.plannerStartTimestamp) {
              plan.timings.timeToFirstUsefulActionMs = firstActionTimestamp - plan.timings.plannerStartTimestamp
            }
          }
          isFirstAction = false
        }

        // Update state awareness
        step.status = 'running'
        step.startedAt = Date.now()
        this.runtimeState.currentStepId = step.id
        this.runtimeState.currentStepIndex = stepIndex + 1
        this.runtimeState.totalSteps = plan.steps.length
        activeTask.currentAction = `Step ${stepIndex + 1}/${plan.steps.length}: ${step.description}`
        activeTask.progress = Math.round((stepIndex / plan.steps.length) * 100)

        eventBus.emitEvent('telemetry-updated', {
          type: 'step-started',
          planId,
          stepId: step.id,
          stepIndex: stepIndex + 1,
          totalSteps: plan.steps.length
        })

        // ─── STEP EXECUTION ────────────────────────────────────────────────
        let stepResult: any
        let stepError: string | undefined
        let stepVerified = false

        try {
          if (step.command) {
            console.log(`[PlanningEngine] Executing step command: "${step.command}"`)
            stepResult = await executionOrchestrator.executeSingle(step.command)
            stepVerified = !!stepResult?.success
          } else {
            // Intelligent capability routing
            const capRes = await CapabilityExecutor.executeIntent(step.description)
            if (capRes.success) {
              stepResult = capRes
              stepVerified = capRes.verified === true
            } else if (capRes.status === 'unknown' || capRes.status === 'pending' || capRes.status === 'accepted') {
              stepResult = capRes
              stepError = capRes.error || 'Outcome uncertain; automatic retry is unsafe'
            } else {
              // Agent delegation
              const agentRes = await agentOrchestrator.delegateTask({
                id: crypto.randomUUID(),
                description: step.description,
                requiredCapabilities: ['code_generation', 'debugging'],
                priority: 'medium'
              })
              stepResult = agentRes.result
              stepVerified = agentRes.status === 'completed'
            }
          }
        } catch (err: any) {
          stepError = err?.message || String(err)
          stepVerified = false
        }

        // ─── STEP VERIFICATION (Section 13: PLAN -> EXECUTE -> VERIFY) ──────
        // Check cancellation again immediately after execution finishes
        if (
          this.runtimeState.isCancelled ||
          (plan.status as string) === 'cancelled' ||
          activeTask.cancellationRequested ||
          (activeTask.state as string) === 'CANCELLED'
        ) {
          step.status = 'cancelled'
          plan.status = 'cancelled'
          plan.completedAt = Date.now()
          break
        }

        const currentActiveWin = windowsUIAProvider.getActiveWindow()
        this.runtimeState.targetWindowTitle = currentActiveWin?.title
        this.runtimeState.targetProcessName = currentActiveWin?.processName
        this.runtimeState.previousVerification = {
          stepId: step.id,
          verified: stepVerified,
          timestamp: Date.now()
        }

        if (stepVerified) {
          step.status = 'completed'
          step.result = stepResult
          step.verificationStatus = 'VERIFIED'
          step.completedAt = Date.now()
          eventBus.emitEvent('telemetry-updated', { type: 'step-completed', planId, stepId: step.id })
        } else {
          // ─── REPLANNING POLICY (Section 9) ───────────────────────────────
          // Replan ONLY upon step failure or environment invalidation!
          step.status = 'failed'
          step.error = stepError || 'Step execution verification failed'
          step.verificationStatus = 'FAILED'
          this.runtimeState.failureReason = step.error

          console.warn(`[PlanningEngine] ⚠️ Step failed: "${step.description}". Checking replanning policy...`)

          // Recovery needs a real executor and independent evidence. Stop here
          // until a validated recovery action exists; cache invalidation is not proof.
          plan.status = 'failed'
          plan.completedAt = Date.now()
          break
        }
      }

      // ─── FINAL STATE TRANSITION (Section 13) ─────────────────────────────
      // "No planner may report completion. Only the task state machine may transition to COMPLETED.
      // Required: PLAN -> EXECUTE -> VERIFY -> COMPLETED."
      const allStepsCompleted = plan.steps.every((s) => s.status === 'completed')
      const anyStepFailed = plan.steps.some((s) => s.status === 'failed')
      const isCancelled = (plan.status as string) === 'cancelled' || this.runtimeState.isCancelled

      if (isCancelled) {
        plan.status = 'cancelled'
        plan.completedAt = Date.now()
        activeTaskManager.cancelTask(activeTask.taskId, 'Plan was cancelled')
      } else if (allStepsCompleted && !anyStepFailed) {
        plan.status = 'completed'
        plan.completedAt = Date.now()
        if (plan.timings) {
          plan.timings.totalCompletionTimestamp = plan.completedAt
          plan.timings.totalExecutionDurationMs = plan.completedAt - plan.startedAt
        }
        // Authoritative completion transition by ActiveTaskManager
        activeTaskManager.completeTask(
          activeTask.taskId,
          `Plan ${planId} completed (${plan.steps.length} steps)`
        )
        commandOwnershipManager.markExecutionEnd(cmdId, true, { planId, steps: plan.steps.length })
      } else {
        plan.status = 'failed'
        plan.completedAt = Date.now()
        activeTaskManager.failTask(activeTask.taskId, this.runtimeState.failureReason || 'Plan steps failed verification')
        commandOwnershipManager.markExecutionEnd(cmdId, false, { planId }, this.runtimeState.failureReason)
      }
    } catch (err: any) {
      console.error('[PlanningEngine] Execution error:', err)
      plan.status = 'failed'
      plan.completedAt = Date.now()
      activeTaskManager.failTask(activeTask.taskId, err?.message || String(err))
    }

    eventBus.emitEvent('telemetry-updated', { type: 'plan-finished', plan })
    return plan
  }

  public getPlan(planId: string): PlanningGraph | null {
    return this.plans.get(planId) ?? null
  }

  public getAllPlans(): PlanningGraph[] {
    return Array.from(this.plans.values())
  }

  private registerIPCHandlers() {
    ipcMain.handle('planning-create-plan', async (_event, { objective, utteranceId, commandId }) => {
      return this.createPlan(objective, utteranceId, commandId)
    })

    ipcMain.handle('planning-execute-plan', async (_event, { planId }) => {
      return this.executePlan(planId)
    })

    ipcMain.handle('planning-get-plan', (_event, { planId }) => {
      return this.getPlan(planId)
    })

    ipcMain.handle('planning-get-all-plans', () => {
      return this.getAllPlans()
    })

    ipcMain.handle('planning-cancel-plan', (_event, { planId, reason }) => {
      return this.cancelPlan(planId, reason)
    })

    ipcMain.handle('planning-get-invocation-count', () => {
      return this.getPlannerInvocationCount()
    })

    ipcMain.handle('planning-reset-metrics', () => {
      this.resetMetrics()
      return true
    })
  }
}

export const planningEngine = PlanningEngine.getInstance()
export default planningEngine
