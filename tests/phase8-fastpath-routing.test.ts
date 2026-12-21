/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 8 TEST SUITE: FASTPATH-FIRST / PLANNER-ONLY-WHEN-NECESSARY
 * ═══════════════════════════════════════════════════════════════════════════════
 * Comprehensive verification of Phase 8 Performance Architecture:
 *   1. Local deterministic complexity classification (<10ms target)
 *   2. TIER 0: Conversational queries do NOT invoke planner (plannerInvocationCount = 0)
 *   3. TIER 1: Single deterministic actions do NOT invoke planner (plannerInvocationCount = 0)
 *      - Open Notepad, Close Chrome, Open Calculator, Type ABCD, Press Enter,
 *        Scroll down, Click Submit, Set volume to 50, Take a screenshot
 *   4. TIER 2: Known structured sequences & long exact text do NOT invoke planner
 *      - 500-word exact text does NOT invoke planner (plannerInvocationCount = 0)
 *   5. Long input != complex task: character/word count alone does NOT trigger planner
 *   6. Complexity signals detection: multiple verbs, conditional, iteration, reasoning, cross-app
 *   7. Fast Local Planner: deterministic multi-step plan generated in <50ms without LLM
 *   8. LLM Planner Escalation: reasoning, comparison, ambiguous observation triggers escalation
 *   9. No replanning after every step: runs PLAN -> STEP 1 -> VERIFY -> STEP 2 -> VERIFY
 *  10. Replan triggered ONLY upon step failure or invalidation
 *  11. Planner State Awareness: tracks task, step, screenState, target, generation, verification
 *  12. Instant Cancellation: "Stop" cancels planner, remaining steps abort, state = CANCELLED
 *  13. Truthful Success: No planner reports completion without task verification
 *  14. End-to-end execution router timing telemetry & Time to First Useful Action
 *  15. All acceptance tests from specification pass strictly
 *
 * @module Phase8FastpathRoutingTests
 * @author KREO Neural OS — Phase 8
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { localComplexityGate, ExecutionTier, ExecutionRoute } from '../src/main/core/performance/LocalComplexityGate'
import { fastLocalPlanner } from '../src/main/core/performance/FastLocalPlanner'
import { executionRouter } from '../src/main/core/performance/ExecutionRouter'
import { planningEngine } from '../src/main/core/PlanningEngine'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { screenStateCache } from '../src/main/core/screen/ScreenStateCache'
import { executionOrchestrator } from '../src/main/core/execution/ExecutionOrchestrator'
import { quickActionRegistry } from '../src/main/core/performance/QuickActionRegistry'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'

// This suite verifies routing, not the user's desktop. Isolate physical action handlers.
const findRegisteredAction = quickActionRegistry.findActionByAlias.bind(quickActionRegistry)

describe('Phase 8: FastPath-First / Planner-Only-When-Necessary Architecture', () => {
  beforeEach(() => {
    planningEngine.resetMetrics()
    activeTaskManager.clearAll()
    commandOwnershipManager.resetSession()
    vi.restoreAllMocks()
    vi.spyOn(quickActionRegistry, 'findActionByAlias').mockImplementation((query) => {
      const action = findRegisteredAction(query)
      return action ? { ...action, handler: vi.fn(async () => true) } : undefined
    })

    // Mock executionOrchestrator so tests execute in <5ms without blocking child processes
    vi.spyOn(executionOrchestrator, 'executeSingle').mockResolvedValue({
      success: true,
      stdout: 'done',
      stderr: '',
      exitCode: 0,
      duration: 5
    } as any)

    // Mock active window for consistent testing
    vi.spyOn(windowsUIAProvider, 'getActiveWindow').mockReturnValue({
      id: 1234,
      title: 'Untitled - Notepad',
      processName: 'notepad.exe',
      bounds: { x: 0, y: 0, width: 800, height: 600 }
    })
  })

  afterEach(() => {
    planningEngine.resetMetrics()
    activeTaskManager.clearAll()
    commandOwnershipManager.resetSession()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 1. LOCAL COMPLEXITY GATE — FAST ROUTING TARGET (<10–30ms)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('1. Local Complexity Gate Performance (<10ms target)', () => {
    it('classifies simple commands in <5ms', () => {
      const queries = [
        'Open Notepad',
        'Close Chrome',
        'Type ABCD',
        'Press Enter',
        'Scroll down',
        'Click Submit',
        'Set volume to 50',
        'Take a screenshot',
        'What is 2+2?'
      ]

      for (const q of queries) {
        const res = localComplexityGate.classify(q)
        expect(res.classificationDurationMs).toBeLessThan(10)
        expect(res.requiresPlanner).toBe(false)
      }
    })

    it('classifies complex multi-step queries in <10ms', () => {
      const q = 'Open Chrome, search YouTube, compare results, choose the best one, and open it'
      const res = localComplexityGate.classify(q)
      expect(res.classificationDurationMs).toBeLessThan(10)
      expect(res.tier).toBe(ExecutionTier.TIER_3_COMPLEX_TASK)
      expect(res.requiresPlanner).toBe(true)
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 2. PLANNER DISABLED FOR SIMPLE COMMANDS (plannerInvocationCount = 0)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('2. Planner Disabled for Simple Commands (Section 2)', () => {
    const simpleCommands = [
      { text: 'Open Notepad', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Close Chrome', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Open Calculator', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Type ABCD', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Press Enter', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Scroll down', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Click Submit', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Set volume to 50', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'Take a screenshot', expectedTier: ExecutionTier.TIER_1_DIRECT_ACTION },
      { text: 'What is 2+2?', expectedTier: ExecutionTier.TIER_0_CONVERSATIONAL }
    ]

    for (const cmd of simpleCommands) {
      it(`does NOT invoke planner for "${cmd.text}" (plannerInvocationCount = 0)`, async () => {
        expect(planningEngine.getPlannerInvocationCount()).toBe(0)

        const result = await executionRouter.routeAndExecute(cmd.text)

        expect(result.handled).toBe(true)
        expect(result.tier).toBe(cmd.expectedTier)
        expect(result.plannerInvoked).toBe(false)
        expect(result.plannerInvocationCount).toBe(0)
        expect(planningEngine.getPlannerInvocationCount()).toBe(0)
      }, 15000)
    }
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 3. LONG INPUT != COMPLEX TASK (Section 3)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('3. Long Input != Complex Task (Section 3)', () => {
    it('routes 300-word exact text to Tier 2 action sequence without planner', async () => {
      const longEssay = 'Alpha bravo charlie delta echo foxtrot golf hotel india juliet '.repeat(30)
      const input = `Write this exact text: ${longEssay}`

      const classification = localComplexityGate.classify(input)
      expect(classification.tier).toBe(ExecutionTier.TIER_2_ACTION_SEQUENCE)
      expect(classification.requiresPlanner).toBe(false)
      expect(classification.isLongDictatedText).toBe(true)

      const result = await executionRouter.routeAndExecute(input)
      expect(result.plannerInvoked).toBe(false)
      expect(result.plannerInvocationCount).toBe(0)
      expect(planningEngine.getPlannerInvocationCount()).toBe(0)
    })

    it('routes 500-word exact text to Tier 2 without planner (Acceptance Test 2)', async () => {
      const words500 = 'The quick brown fox jumps over the lazy dog in autumn. '.repeat(50)
      const input = `Type this exact text: ${words500}`

      const classification = localComplexityGate.classify(input)
      expect(classification.tier).toBe(ExecutionTier.TIER_2_ACTION_SEQUENCE)
      expect(classification.requiresPlanner).toBe(false)

      const result = await executionRouter.routeAndExecute(input)
      expect(result.plannerInvoked).toBe(false)
      expect(result.plannerInvocationCount).toBe(0)
      expect(planningEngine.getPlannerInvocationCount()).toBe(0)
    })

    it('distinguishes long exact text from complex multi-step reasoning', () => {
      const longDictation = `Write exactly: ${'Lorem ipsum dolor sit amet '.repeat(40)}`
      const complexCommand = 'Search for latest GDP numbers of India and USA, compare them, and write a summary'

      const classDictation = localComplexityGate.classify(longDictation)
      const classComplex = localComplexityGate.classify(complexCommand)

      expect(classDictation.requiresPlanner).toBe(false)
      expect(classComplex.requiresPlanner).toBe(true)
      expect(classComplex.tier).toBe(ExecutionTier.TIER_3_COMPLEX_TASK)
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 4. COMPLEXITY SIGNALS (Section 4)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('4. Complexity Signals Detection', () => {
    it('detects conditional logic signals', () => {
      const res = localComplexityGate.classify('If Chrome is open then close it, otherwise open Notepad')
      expect(res.tier).toBe(ExecutionTier.TIER_3_COMPLEX_TASK)
      expect(res.signals.some((s) => s.name === 'CONDITIONAL_LOGIC')).toBe(true)
    })

    it('detects iteration signals', () => {
      const res = localComplexityGate.classify('For each file in Downloads, print its name and delete it')
      expect(res.tier).toBe(ExecutionTier.TIER_3_COMPLEX_TASK)
      expect(res.signals.some((s) => s.name === 'ITERATION')).toBe(true)
    })

    it('detects reasoning and decision signals', () => {
      const res = localComplexityGate.classify('Compare prices on Amazon and Flipkart, choose the best one, and checkout')
      expect(res.tier).toBe(ExecutionTier.TIER_3_COMPLEX_TASK)
      expect(res.signals.some((s) => s.name === 'REASONING_DECISION')).toBe(true)
    })

    it('detects cross-application workflow signals', () => {
      const res = localComplexityGate.classify('Copy text from Chrome and paste into Notepad')
      expect(res.tier).toBe(ExecutionTier.TIER_3_COMPLEX_TASK)
      expect(res.signals.some((s) => s.name === 'CROSS_APP_WORKFLOW')).toBe(true)
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 5. FAST LOCAL PLANNER (<50ms local plan generation) (Section 7)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('5. Fast Local Planner (<50ms generation)', () => {
    it('generates deterministic browser search plan locally in <50ms', () => {
      const objective = 'Open Chrome, search YouTube, and open the first result'
      const localPlanResult = fastLocalPlanner.generatePlan(objective)

      expect(localPlanResult.canGenerateLocally).toBe(true)
      expect(localPlanResult.generationDurationMs).toBeLessThan(50)
      expect(localPlanResult.plan).toBeDefined()
      expect(localPlanResult.plan?.isLocalDeterministic).toBe(true)
      expect(localPlanResult.plan?.steps.length).toBe(6)

      // Step check
      expect(localPlanResult.plan?.steps[0].description.toLowerCase()).toContain('open')
      expect(localPlanResult.plan?.steps[1].description).toContain('ready')
      expect(localPlanResult.plan?.steps[2].description.toLowerCase()).toContain('youtube')
      expect(localPlanResult.plan?.steps[4].description).toContain('Click first result')
      expect(localPlanResult.plan?.steps[5].description).toContain('Verify destination')
    })

    it('generates multi-app sequence plan locally', () => {
      const objective = 'Open Notepad, then open Calculator, then take a screenshot'
      const localPlanResult = fastLocalPlanner.generatePlan(objective)

      expect(localPlanResult.canGenerateLocally).toBe(true)
      expect(localPlanResult.generationDurationMs).toBeLessThan(50)
      expect(localPlanResult.plan?.steps.length).toBe(3)
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 6. LLM PLANNER ESCALATION (Section 8 & Acceptance Test 4)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('6. LLM Planner Escalation', () => {
    it('escalates to LLM Planner when comparison/reasoning is required', () => {
      const query = 'Open Chrome, search X, compare results, choose the best one, open it, and summarize it'
      const localPlanResult = fastLocalPlanner.generatePlan(query)

      // Cannot be resolved by deterministic local planner!
      expect(localPlanResult.canGenerateLocally).toBe(false)
      expect(localPlanResult.escalationReason).toBeDefined()
    })

    it('invokes planner for complex multi-step reasoning task (Acceptance Test 4)', async () => {
      const query = 'Open Chrome, search X, compare results, choose the best one, open it, and summarize it'

      const result = await executionRouter.routeAndExecute(query)
      expect(result.plannerInvoked).toBe(true)
      expect(result.plannerInvocationCount).toBe(1)
      expect(planningEngine.getPlannerInvocationCount()).toBe(1)
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 7. NO REPLANNING AFTER EVERY STEP (Section 9)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('7. No Replanning After Every Step (Section 9)', () => {
    it('executes a 3-step plan sequentially without replanning when steps succeed', async () => {
      // Scheduling-only test: evidence is supplied by an explicit executor boundary.
      // Real execution verification is covered in the outcome and native live suites.
      vi.spyOn(CapabilityExecutor, 'executeIntent').mockResolvedValue({ success: true, verified: true })
      const plan = await planningEngine.createPlan('step 1 then step 2 then step 3')
      expect(plan.steps.length).toBe(3)
      expect(plan.replanCount ?? 0).toBe(0)

      const executed = await planningEngine.executePlan(plan.id)

      expect(executed.status).toBe('completed')
      expect(executed.replanCount ?? 0).toBe(0) // Zero replans occurred!
      expect(executed.steps.every((s) => s.status === 'completed')).toBe(true)
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 8. PLANNER STATE AWARENESS (Section 11)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('8. Planner State Awareness (Section 11)', () => {
    it('maintains live state awareness of current task, step, and target window', async () => {
      const plan = await planningEngine.createPlan('Open Notepad then Open Calculator')
      const execPromise = planningEngine.executePlan(plan.id)

      const state = planningEngine.getRuntimeState()
      expect(state.currentPlanId).toBe(plan.id)
      expect(state.targetProcessName).toBe('notepad.exe')
      expect(state.targetWindowTitle).toBe('Untitled - Notepad')
      expect(state.isCancelled).toBe(false)

      await execPromise
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 9. CANCELLATION (Section 12 & Acceptance Test 5)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('9. Instant Cancellation (Section 12 & Acceptance Test 5)', () => {
    it('"Stop" during planning/execution: cancels planner and aborts remaining steps', async () => {
      const plan = await planningEngine.createPlan('step 1 then step 2 then step 3 then step 4')

      // Cancel the plan immediately
      planningEngine.cancelPlan(plan.id, 'User said Stop')

      const executed = await planningEngine.executePlan(plan.id)
      expect(executed.status).toBe('cancelled')

      // Remaining steps must be marked cancelled, never executed
      const remainingSteps = executed.steps.filter((s) => s.status === 'pending' || s.status === 'running')
      expect(remainingSteps.length).toBe(0)

      // ActiveTaskManager state verification
      if (executed.taskId) {
        const task = activeTaskManager.getTask(executed.taskId)
        expect(task?.state).toBe('CANCELLED')
      }
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 10. SUCCESS & TASK STATE MACHINE COMPLETION (Section 13)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('10. Success & Authoritative Task State Machine (Section 13)', () => {
    it('only transitions ActiveTaskManager to COMPLETED upon full step verification', async () => {
      const plan = await planningEngine.createPlan('open notepad then take screenshot')
      const executed = await planningEngine.executePlan(plan.id)

      expect(executed.status).toBe('completed')
      expect(executed.taskId).toBeDefined()

      const task = activeTaskManager.getTask(executed.taskId!)
      expect(task?.state).toBe('COMPLETED')
      expect(task?.completionStatus).toBe('COMPLETED')
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 11. TIMING TELEMETRY & TIME TO FIRST USEFUL ACTION (Section 10)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  describe('11. Timing Telemetry & Latencies', () => {
    it('captures full timing breakdown: transcript_ready -> first_action -> completion', async () => {
      const result = await executionRouter.routeAndExecute('Open Notepad, search YouTube, and open the first result')

      expect(result.timings.transcriptReadyTimestamp).toBeDefined()
      expect(result.timings.complexityGateDoneTimestamp).toBeDefined()
      expect(result.timings.firstActionStartTimestamp).toBeDefined()
      expect(result.timings.totalCompletionTimestamp).toBeDefined()
      expect(result.timeToFirstUsefulActionMs).toBeGreaterThanOrEqual(0)
      expect(result.totalExecutionDurationMs).toBeGreaterThanOrEqual(0)
    })
  })
})
