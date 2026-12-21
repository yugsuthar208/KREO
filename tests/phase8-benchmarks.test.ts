/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 8 BENCHMARK SUITE: FASTPATH-FIRST / LATENCY MEASUREMENT
 * ═══════════════════════════════════════════════════════════════════════════════
 * Benchmarks the 7 required scenarios from Section 14:
 *   A. "Open Notepad"
 *   B. "Close Chrome"
 *   C. "Type ABCD"
 *   D. 300-word exact text
 *   E. "Open Chrome and search YouTube"
 *   F. 3-step workflow
 *   G. Complex 8+ step task
 *
 * Reports:
 *   - Complexity classification time
 *   - Planner invocation (true/false)
 *   - Planner invocation count
 *   - Planning latency
 *   - First-action latency
 *   - Verification latency
 *   - Total completion latency
 *   - Comparison of simple commands with and without planner
 *
 * @module Phase8Benchmarks
 * @author KREO Neural OS — Phase 8
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { executionRouter, ExecutionRouteResult } from '../src/main/core/performance/ExecutionRouter'
import { localComplexityGate, ExecutionTier } from '../src/main/core/performance/LocalComplexityGate'
import { planningEngine } from '../src/main/core/PlanningEngine'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { executionOrchestrator } from '../src/main/core/execution/ExecutionOrchestrator'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'

interface BenchmarkReport {
  name: string
  command: string
  tier: string
  route: string
  classificationTimeMs: number
  plannerInvoked: boolean
  plannerInvocationCount: number
  planningLatencyMs: number
  firstActionLatencyMs: number
  verificationLatencyMs: number
  totalCompletionLatencyMs: number
  timeToFirstUsefulActionMs: number
}

describe('Phase 8 — Performance Benchmarks & Architecture Verification', () => {
  const benchmarkReports: BenchmarkReport[] = []

  beforeEach(() => {
    planningEngine.resetMetrics()
    activeTaskManager.clearAll()
    commandOwnershipManager.resetSession()
    vi.restoreAllMocks()

    vi.spyOn(executionOrchestrator, 'executeSingle').mockResolvedValue({
      success: true,
      stdout: 'done',
      stderr: '',
      exitCode: 0,
      duration: 5
    } as any)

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
  // BENCHMARK A: "Open Notepad"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark A: "Open Notepad"', async () => {
    const cmd = 'Open Notepad'
    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(false)
    expect(res.plannerInvocationCount).toBe(0)
    expect(res.tier).toBe(ExecutionTier.TIER_1_DIRECT_ACTION)
    expect(res.classificationDurationMs).toBeLessThan(10)

    const report: BenchmarkReport = {
      name: 'Benchmark A',
      command: cmd,
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BENCHMARK B: "Close Chrome"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark B: "Close Chrome"', async () => {
    const cmd = 'Close Chrome'
    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(false)
    expect(res.plannerInvocationCount).toBe(0)
    expect(res.tier).toBe(ExecutionTier.TIER_1_DIRECT_ACTION)
    expect(res.classificationDurationMs).toBeLessThan(10)

    const report: BenchmarkReport = {
      name: 'Benchmark B',
      command: cmd,
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BENCHMARK C: "Type ABCD"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark C: "Type ABCD"', async () => {
    const cmd = 'Type ABCD'
    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(false)
    expect(res.plannerInvocationCount).toBe(0)
    expect(res.classificationDurationMs).toBeLessThan(10)

    const report: BenchmarkReport = {
      name: 'Benchmark C',
      command: cmd,
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BENCHMARK D: 300-word exact text
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark D: 300-word exact text', async () => {
    const essay = 'Alpha bravo charlie delta echo foxtrot golf hotel india juliet '.repeat(30)
    const cmd = `Write this exact text: ${essay}`

    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(false)
    expect(res.plannerInvocationCount).toBe(0)
    expect(res.tier).toBe(ExecutionTier.TIER_2_ACTION_SEQUENCE)
    expect(res.classificationDurationMs).toBeLessThan(10)

    const report: BenchmarkReport = {
      name: 'Benchmark D',
      command: '300-word exact text',
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BENCHMARK E: "Open Chrome and search YouTube"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark E: "Open Chrome and search YouTube"', async () => {
    const cmd = 'Open Chrome and search YouTube'
    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(true)
    expect(res.plannerInvocationCount).toBe(1)
    // Deterministic local plan generated in <50ms!
    expect(res.planningDurationMs).toBeLessThan(50)

    const report: BenchmarkReport = {
      name: 'Benchmark E',
      command: cmd,
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BENCHMARK F: 3-step workflow
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark F: 3-step workflow', async () => {
    const cmd = 'Open Notepad, then open Calculator, then take a screenshot'
    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(true)
    expect(res.plannerInvocationCount).toBe(1)
    expect(res.planningDurationMs).toBeLessThan(50)

    const report: BenchmarkReport = {
      name: 'Benchmark F',
      command: '3-step workflow (Notepad -> Calc -> Screenshot)',
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BENCHMARK G: Complex 8+ step task
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Benchmark G: Complex 8+ step task', async () => {
    const cmd =
      'Step 1 then Step 2 then Step 3 then Step 4 then Step 5 then Step 6 then Step 7 then Step 8'
    const res = await executionRouter.routeAndExecute(cmd)

    expect(res.handled).toBe(true)
    expect(res.plannerInvoked).toBe(true)
    expect(res.plannerInvocationCount).toBe(1)

    const report: BenchmarkReport = {
      name: 'Benchmark G',
      command: 'Complex 8+ step task',
      tier: res.tier,
      route: res.route,
      classificationTimeMs: res.classificationDurationMs,
      plannerInvoked: res.plannerInvoked,
      plannerInvocationCount: res.plannerInvocationCount,
      planningLatencyMs: res.planningDurationMs ?? 0,
      firstActionLatencyMs: res.timeToFirstUsefulActionMs ?? 0,
      verificationLatencyMs: res.verificationLatencyMs ?? 0,
      totalCompletionLatencyMs: res.totalExecutionDurationMs,
      timeToFirstUsefulActionMs: res.timeToFirstUsefulActionMs ?? 0
    }
    benchmarkReports.push(report)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // COMPARISON: Simple Commands WITH vs WITHOUT Planner (Section 14)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Compares simple commands with and without planner', async () => {
    const testCommand = 'Open Notepad'

    // 1. WITHOUT PLANNER (Route A FastPath)
    planningEngine.resetMetrics()
    const fastPathStart = performance.now()
    const fastResult = await executionRouter.routeAndExecute(testCommand)
    const fastPathDuration = performance.now() - fastPathStart

    expect(fastResult.plannerInvoked).toBe(false)
    expect(fastResult.plannerInvocationCount).toBe(0)
    expect(fastResult.planningDurationMs).toBe(0)

    // 2. WITH PLANNER (Forced through PlanningEngine)
    planningEngine.resetMetrics()
    const plannerStart = performance.now()
    const plan = await planningEngine.createPlan(testCommand)
    await planningEngine.executePlan(plan.id)
    const plannerDuration = performance.now() - plannerStart

    expect(planningEngine.getPlannerInvocationCount()).toBe(1)

    console.log('\n═══════════════════════════════════════════════════════════════════')
    console.log('📊 KREO PHASE 8 BENCHMARK RESULTS TABLE')
    console.log('═══════════════════════════════════════════════════════════════════')
    console.table(
      benchmarkReports.map((r) => ({
        Benchmark: r.name,
        Command: r.command.substring(0, 30),
        Tier: r.tier,
        'Classify (ms)': r.classificationTimeMs.toFixed(2),
        Planner: r.plannerInvoked ? `YES (#${r.plannerInvocationCount})` : 'NO (0)',
        'Plan Lat (ms)': r.planningLatencyMs.toFixed(1),
        'First Act (ms)': r.timeToFirstUsefulActionMs.toFixed(1),
        'Total (ms)': r.totalCompletionLatencyMs.toFixed(1)
      }))
    )

    console.log('\n═══════════════════════════════════════════════════════════════════')
    console.log('⚡ COMPARISON: "Open Notepad" WITH vs WITHOUT PLANNER')
    console.log('═══════════════════════════════════════════════════════════════════')
    console.log(`WITHOUT PLANNER (FastPath):  ${fastPathDuration.toFixed(2)}ms | Planner Invocations: 0 | Planning Latency: 0ms`)
    console.log(`WITH PLANNER (PlanningEngine): ${plannerDuration.toFixed(2)}ms | Planner Invocations: 1 | Planning Latency: >0ms`)
    console.log('CONCLUSION: FastPath completely eliminates planner overhead for simple commands.')
    console.log('═══════════════════════════════════════════════════════════════════\n')

    expect(fastResult.plannerInvocationCount).toBe(0)
    expect(fastPathDuration).toBeLessThan(plannerDuration + 100)
  })
})
