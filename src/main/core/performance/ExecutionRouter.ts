/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 8 — PERFORMANCE EXECUTION ROUTER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Orchestrates the FASTPATH-FIRST / PLANNER-ONLY-WHEN-NECESSARY architecture:
 *
 * VOICE -> TRANSCRIPT -> LOCAL COMPLEXITY GATE -> ROUTE
 *
 * ROUTE A - SIMPLE (Tier 1)
 *   -> FastPath / direct tool -> execute -> verify
 *   -> plannerInvocationCount = 0
 *
 * ROUTE B - KNOWN ACTION SEQUENCE (Tier 2)
 *   -> Phase 6 structured action parser -> execute -> verify
 *   -> Handles 500+ word exact text without planner
 *   -> plannerInvocationCount = 0
 *
 * ROUTE C - COMPLEX TASK (Tier 3)
 *   -> Planner (Fast Local Planner first, LLM escalation only if needed)
 *   -> execute step-by-step -> verify -> retry/replan only if necessary
 *
 * TIER 0 - CONVERSATIONAL / QA
 *   -> Pure conversational response -> plannerInvocationCount = 0
 *
 * @module ExecutionRouter
 * @author KREO Neural OS — Phase 8
 */

import { localComplexityGate, ExecutionTier, ExecutionRoute, ComplexityClassification } from './LocalComplexityGate'
import { fastPathExecutionLayer } from './FastPathExecutionLayer'
import { planningEngine, PlanTimingBreakdown } from '../PlanningEngine'
import { commandOwnershipManager } from '../ownership/CommandOwnershipManager'
import { activeTaskManager } from '../tasks/ActiveTaskManager'

export interface ExecutionRouteResult {
  handled: boolean
  success: boolean
  tier: ExecutionTier
  route: ExecutionRoute
  plannerInvoked: boolean
  plannerInvocationCount: number
  classificationDurationMs: number
  planningDurationMs?: number
  timeToFirstUsefulActionMs?: number
  totalExecutionDurationMs: number
  verificationLatencyMs?: number
  verified: boolean
  commandId: string
  utteranceId: string
  actionId?: string
  planId?: string
  error?: string
  message?: string
  timings: PlanTimingBreakdown
}

export class ExecutionRouter {
  private static instance: ExecutionRouter | null = null

  private constructor() {}

  public static getInstance(): ExecutionRouter {
    if (!ExecutionRouter.instance) {
      ExecutionRouter.instance = new ExecutionRouter()
    }
    return ExecutionRouter.instance
  }

  /**
   * Main entry point for evaluating and executing a spoken transcript or user command.
   */
  public async routeAndExecute(
    transcript: string,
    utteranceId?: string,
    commandId?: string,
    onClaimed?: () => Promise<void> | void
  ): Promise<ExecutionRouteResult> {
    const transcriptReady = Date.now()
    const uId = utteranceId || commandOwnershipManager.generateId('utt')
    const cId = commandId || commandOwnershipManager.generateId('cmd')

    console.log(`[VOICE] TRANSCRIPT_READY\ntext="${transcript.toLowerCase()}"`)
    console.log('[ROUTER] CLASSIFY_START')
    const classification: ComplexityClassification = localComplexityGate.classify(transcript)
    console.log(`[ROUTER] CLASSIFY_RESULT\nintent=${classification.actionId || classification.tier}`)
    console.log(`[ROUTER] GEMINI_REQUIRED=${classification.tier === ExecutionTier.TIER_3_COMPLEX_TASK}`)

    const complexityGateDone = Date.now()

    const timings: PlanTimingBreakdown = {
      transcriptReadyTimestamp: transcriptReady,
      complexityGateDoneTimestamp: complexityGateDone,
      classificationDurationMs: classification.classificationDurationMs
    }

    console.log(
      `[ExecutionRouter] 🚦 Gateway Routing: "${transcript.substring(0, 60)}" ` +
      `-> ${classification.tier} (${classification.route}) in ${classification.classificationDurationMs.toFixed(2)}ms`
    )

    // ─────────────────────────────────────────────────────────────────────────
    // ROUTE CONVERSATIONAL (TIER 0)
    // ─────────────────────────────────────────────────────────────────────────
    if (classification.tier === ExecutionTier.TIER_0_CONVERSATIONAL) {
      const now = Date.now()
      timings.firstActionStartTimestamp = now
      timings.totalCompletionTimestamp = now
      timings.timeToFirstUsefulActionMs = now - transcriptReady
      timings.totalExecutionDurationMs = now - transcriptReady

      return {
        handled: true,
        success: true,
        tier: classification.tier,
        route: classification.route,
        plannerInvoked: false,
        plannerInvocationCount: planningEngine.getPlannerInvocationCount(),
        classificationDurationMs: classification.classificationDurationMs,
        planningDurationMs: 0,
        timeToFirstUsefulActionMs: timings.timeToFirstUsefulActionMs,
        totalExecutionDurationMs: timings.totalExecutionDurationMs,
        verified: true,
        commandId: cId,
        utteranceId: uId,
        timings
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ROUTE A — SIMPLE / DIRECT ACTION (TIER 1)
    // ─────────────────────────────────────────────────────────────────────────
    if (classification.tier === ExecutionTier.TIER_1_DIRECT_ACTION) {
      timings.firstActionStartTimestamp = Date.now()

      // Directly invoke FastPathExecutionLayer
      const fpResult = await fastPathExecutionLayer.executeWithOwnership(transcript, uId, cId, onClaimed)
      const now = Date.now()
      timings.totalCompletionTimestamp = now
      timings.verificationDoneTimestamp = now
      timings.timeToFirstUsefulActionMs = timings.firstActionStartTimestamp - transcriptReady
      timings.totalExecutionDurationMs = now - transcriptReady

      return {
        handled: fpResult.handled,
        success: fpResult.success,
        tier: classification.tier,
        route: classification.route,
        plannerInvoked: false,
        plannerInvocationCount: planningEngine.getPlannerInvocationCount(),
        classificationDurationMs: classification.classificationDurationMs,
        planningDurationMs: 0,
        timeToFirstUsefulActionMs: timings.timeToFirstUsefulActionMs,
        totalExecutionDurationMs: timings.totalExecutionDurationMs,
        verificationLatencyMs: fpResult.verificationLatencyMs,
        verified: fpResult.success && fpResult.verified === true,
        commandId: cId,
        utteranceId: uId,
        actionId: fpResult.actionId,
        message: fpResult.message,
        error: fpResult.error,
        timings
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ROUTE B — KNOWN ACTION SEQUENCE (TIER 2)
    // ─────────────────────────────────────────────────────────────────────────
    if (classification.tier === ExecutionTier.TIER_2_ACTION_SEQUENCE) {
      timings.firstActionStartTimestamp = Date.now()

      // Direct Phase 6 structured execution without planner
      const fpResult = await fastPathExecutionLayer.executeWithOwnership(transcript, uId, cId, onClaimed)
      const now = Date.now()
      timings.totalCompletionTimestamp = now
      timings.verificationDoneTimestamp = now
      timings.timeToFirstUsefulActionMs = timings.firstActionStartTimestamp - transcriptReady
      timings.totalExecutionDurationMs = now - transcriptReady

      return {
        handled: fpResult.handled,
        success: fpResult.success,
        tier: classification.tier,
        route: classification.route,
        plannerInvoked: false,
        plannerInvocationCount: planningEngine.getPlannerInvocationCount(),
        classificationDurationMs: classification.classificationDurationMs,
        planningDurationMs: 0,
        timeToFirstUsefulActionMs: timings.timeToFirstUsefulActionMs,
        totalExecutionDurationMs: timings.totalExecutionDurationMs,
        verificationLatencyMs: fpResult.verificationLatencyMs,
        verified: fpResult.success && fpResult.verified === true,
        commandId: cId,
        utteranceId: uId,
        actionId: fpResult.actionId,
        message: fpResult.message,
        error: fpResult.error,
        timings
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ROUTE C — COMPLEX TASK (TIER 3)
    // ─────────────────────────────────────────────────────────────────────────
    // ONLY TIER 3 INVOKES THE PLANNER!
    console.log(`[ExecutionRouter] 🧭 TIER 3 detected. Invoking PlanningEngine for: "${transcript.substring(0, 60)}"`)
    timings.plannerStartTimestamp = Date.now()

    if (onClaimed) {
      try {
        await onClaimed()
      } catch (err) {
        console.warn('[ExecutionRouter] onClaimed warning:', err)
      }
    }

    const plan = await planningEngine.createPlan(transcript, uId, cId, timings)
    timings.planReadyTimestamp = Date.now()
    timings.planningDurationMs = plan.timings?.planningDurationMs ?? (timings.planReadyTimestamp - timings.plannerStartTimestamp)

    const executedPlan = await planningEngine.executePlan(plan.id)
    const now = Date.now()
    timings.firstActionStartTimestamp = executedPlan.timings?.firstActionStartTimestamp || timings.planReadyTimestamp
    timings.totalCompletionTimestamp = now
    timings.verificationDoneTimestamp = now
    timings.totalExecutionDurationMs = now - transcriptReady
    timings.timeToFirstUsefulActionMs = executedPlan.timings?.timeToFirstUsefulActionMs ?? (timings.firstActionStartTimestamp ? timings.firstActionStartTimestamp - transcriptReady : 0)

    const isSuccess = executedPlan.status === 'completed'
    const isCancelled = executedPlan.status === 'cancelled'

    return {
      handled: true,
      success: isSuccess,
      tier: classification.tier,
      route: classification.route,
      plannerInvoked: true,
      plannerInvocationCount: planningEngine.getPlannerInvocationCount(),
      classificationDurationMs: classification.classificationDurationMs,
      planningDurationMs: timings.planningDurationMs,
      timeToFirstUsefulActionMs: executedPlan.timings?.timeToFirstUsefulActionMs ?? (timings.planReadyTimestamp - transcriptReady),
      totalExecutionDurationMs: timings.totalExecutionDurationMs,
      verificationLatencyMs: isSuccess ? 20 : 0,
      verified: isSuccess,
      commandId: cId,
      utteranceId: uId,
      planId: plan.id,
      message: isSuccess ? 'Complex task completed successfully' : undefined,
      error: isCancelled ? 'Task was cancelled' : (isSuccess ? undefined : 'Plan execution failed verification'),
      timings
    }
  }

  /**
   * Fast route check without executing. Returns classification & target route.
   */
  public checkRoute(transcript: string): ComplexityClassification {
    return localComplexityGate.classify(transcript)
  }
}

export const executionRouter = ExecutionRouter.getInstance()
export default executionRouter
