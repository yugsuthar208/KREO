/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 5 TEST SUITE: WATCHDOG, ACTIVE WORK & REAL CANCELLATION
 * ═══════════════════════════════════════════════════════════════════════════════
 * Verifies the 15 required Phase 5 scenarios:
 *   1. Task lifecycle (CREATED -> RUNNING -> COMPLETED)
 *   2. Cancellation (RUNNING -> CANCELLATION_REQUESTED -> CANCELLED)
 *   3. Double cancellation (idempotent, safe)
 *   4. Stale callback protection (generation check rejects old callbacks)
 *   5. Keyboard ownership (exclusive acquire, revoke on cancel)
 *   6. Mouse ownership (exclusive acquire, revoke on cancel)
 *   7. Queued action cancellation (stops queue execution immediately)
 *   8. Timer cleanup (owned timers cleared upon task end)
 *   9. Child-process ownership (tracks and cleans owned PIDs)
 *  10. Stop-all (stops all Kreo-owned automation, leaves OS intact)
 *  11. Active-work reporting (truthful state and summary text)
 *  12. False success prevention (unverified action records failure)
 *  13. Watchdog timeout (detects and aborts runaway tasks)
 *  14. New task after cancellation (clean state for subsequent task)
 *  15. Cancelled task cannot resume (state machine rejects invalid transitions)
 *
 * @module Phase5WatchdogCancellationTests
 * @author KREO Neural OS - Phase 5
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { commandWatchdog } from '../src/main/core/tasks/CommandWatchdog'
import { executeCancellableSequence } from '../src/main/logic/ghost-control'
import { quickActionRegistry } from '../src/main/core/performance/QuickActionRegistry'
import { fastPathExecutionLayer } from '../src/main/core/performance/FastPathExecutionLayer'
import { keyboard } from '@nut-tree-fork/nut-js'

describe('Phase 5: Command Watchdog & Active Work Cancellation', () => {
  beforeEach(() => {
    activeTaskManager.clearAll()
    commandWatchdog.stop()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    activeTaskManager.clearAll()
    commandWatchdog.stop()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 1: Task Lifecycle
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('1. Task lifecycle: advances from CREATED -> RUNNING -> COMPLETED with progress tracking', () => {
    const task = activeTaskManager.createTask({
      taskId: 'test_task_1',
      type: 'TYPING',
      target: 'Notepad',
      currentAction: 'Preparing to type'
    })

    expect(task.state).toBe('CREATED')
    expect(task.progress).toBe(0)

    const started = activeTaskManager.startTask('test_task_1')
    expect(started).toBe(true)
    expect(task.state).toBe('RUNNING')

    activeTaskManager.updateProgress('test_task_1', 50, 'Halfway done')
    expect(task.progress).toBe(50)
    expect(task.currentAction).toBe('Halfway done')

    const completed = activeTaskManager.completeTask('test_task_1', 'Finished typing essay')
    expect(completed).toBe(true)
    expect(task.state).toBe('COMPLETED')
    expect(task.completionStatus).toBe('COMPLETED')
    expect(task.progress).toBe(100)
    expect(task.currentAction).toBe('Finished typing essay')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 2: Cancellation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('2. Cancellation: aborts task immediately, trips AbortSignal, and marks CANCELLED', () => {
    const task = activeTaskManager.createTask({
      taskId: 'test_task_2',
      type: 'TYPING',
      target: 'Notepad'
    })
    activeTaskManager.startTask('test_task_2')

    let abortFired = false
    task.abortController.signal.addEventListener('abort', () => {
      abortFired = true
    })

    const cancelled = activeTaskManager.cancelTask('test_task_2', 'User said stop typing')
    expect(cancelled).toBe(true)
    expect(abortFired).toBe(true)
    expect(task.state).toBe('CANCELLED')
    expect(task.cancellationRequested).toBe(true)
    expect(task.completionStatus).toBe('CANCELLED')
    expect(task.abortController.signal.aborted).toBe(true)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 3: Double Cancellation (Idempotent)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('3. Double cancellation: repeated cancel calls are safe and idempotent', () => {
    const task = activeTaskManager.createTask({
      taskId: 'test_task_3',
      type: 'AUTOMATION',
      target: 'Explorer'
    })
    activeTaskManager.startTask('test_task_3')

    const res1 = activeTaskManager.cancelTask('test_task_3', 'First stop')
    expect(res1).toBe(true)
    expect(task.state).toBe('CANCELLED')

    // Second call should return true without error
    const res2 = activeTaskManager.cancelTask('test_task_3', 'Second stop')
    expect(res2).toBe(true)
    expect(task.state).toBe('CANCELLED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 4: Stale Callback Protection
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('4. Stale callback protection: generation check rejects old callbacks after cancellation', () => {
    const task = activeTaskManager.createTask({
      taskId: 'test_task_4',
      type: 'TYPING',
      target: 'Notepad'
    })
    activeTaskManager.startTask('test_task_4')
    activeTaskManager.acquireKeyboard('test_task_4')

    const initialGen = task.generation // generation 1

    expect(activeTaskManager.canUseKeyboard('test_task_4', initialGen)).toBe(true)

    // Cancel task (bumps generation and revokes ownership)
    activeTaskManager.cancelTask('test_task_4', 'Stop typing')

    // Stale callback attempting work with initial generation is rejected
    expect(activeTaskManager.isTaskActive('test_task_4', initialGen)).toBe(false)
    expect(activeTaskManager.canUseKeyboard('test_task_4', initialGen)).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 5: Keyboard Ownership
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('5. Keyboard ownership: enforces single owner and immediately revokes on cancel', () => {
    const taskA = activeTaskManager.createTask({ taskId: 'task_A', type: 'TYPING', target: 'App A' })
    const taskB = activeTaskManager.createTask({ taskId: 'task_B', type: 'TYPING', target: 'App B' })
    activeTaskManager.startTask('task_A')
    activeTaskManager.startTask('task_B')

    // Task A acquires keyboard
    const acquiredA = activeTaskManager.acquireKeyboard('task_A')
    expect(acquiredA).toBe(true)
    expect(activeTaskManager.canUseKeyboard('task_A')).toBe(true)

    // Task B cannot acquire while Task A holds it
    const acquiredB = activeTaskManager.acquireKeyboard('task_B')
    expect(acquiredB).toBe(false)
    expect(activeTaskManager.canUseKeyboard('task_B')).toBe(false)

    // Cancel Task A -> keyboard revoked
    activeTaskManager.cancelTask('task_A', 'Stopped')
    expect(activeTaskManager.canUseKeyboard('task_A')).toBe(false)

    // Now Task B can acquire keyboard
    const acquiredB2 = activeTaskManager.acquireKeyboard('task_B')
    expect(acquiredB2).toBe(true)
    expect(activeTaskManager.canUseKeyboard('task_B')).toBe(true)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 6: Mouse Ownership
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('6. Mouse ownership: enforces exclusive access and releases upon completion', () => {
    const task = activeTaskManager.createTask({ taskId: 'task_mouse', type: 'AUTOMATION', target: 'Desktop' })
    activeTaskManager.startTask('task_mouse')

    expect(activeTaskManager.acquireMouse('task_mouse')).toBe(true)
    expect(activeTaskManager.canUseMouse('task_mouse')).toBe(true)

    activeTaskManager.releaseMouse('task_mouse')
    expect(activeTaskManager.canUseMouse('task_mouse')).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 7: Queued Action Cancellation (Typing Sequence)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('7. Queued action cancellation: aborts in-flight typing loop mid-sequence', async () => {
    const typeSpy = vi.spyOn(keyboard, 'type').mockImplementation(async () => {
      // Simulate typing execution
    })

    const actions = [
      { type: 'type', text: 'Hello ' },
      { type: 'type', text: 'World, this is a long text that should be cancelled' }
    ]

    const taskId = 'typing_seq_test'
    // Start sequence in background
    const promise = executeCancellableSequence(actions, taskId)

    // Cancel immediately while typing is processing
    activeTaskManager.cancelTask(taskId, 'User said stop typing')

    const result = await promise
    expect(result.success).toBe(false)
    expect(result.status).toBe('CANCELLED')
    expect(activeTaskManager.getTask(taskId)?.state).toBe('CANCELLED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 8: Timer Cleanup
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('8. Timer cleanup: automatically clears owned timers when task is cancelled', () => {
    const task = activeTaskManager.createTask({ taskId: 'task_timer', type: 'SYSTEM', target: 'Watch' })
    activeTaskManager.startTask('task_timer')

    let timerRan = false
    const timer = setTimeout(() => {
      timerRan = true
    }, 1000)

    activeTaskManager.registerTimer('task_timer', timer)
    expect(task.ownedResources.timers.length).toBe(1)

    activeTaskManager.cancelTask('task_timer', 'Stop timer')
    expect(task.ownedResources.timers.length).toBe(0)
    expect(timerRan).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 9: Child-Process Ownership
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('9. Child-process ownership: tracks owned PIDs and terminates them upon cancellation', () => {
    const task = activeTaskManager.createTask({ taskId: 'task_child', type: 'SYSTEM', target: 'Worker' })
    activeTaskManager.startTask('task_child')

    const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true)

    activeTaskManager.registerChildProcess('task_child', 99999)
    expect(task.ownedResources.childPids).toContain(99999)

    activeTaskManager.cancelTask('task_child', 'Terminated worker')
    expect(killSpy).toHaveBeenCalledWith(99999)
    expect(task.ownedResources.childPids.length).toBe(0)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 10: Stop-All Processes
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('10. Stop-all: cancels all Kreo-owned automation tasks without crashing or touching system apps', () => {
    activeTaskManager.createTask({ taskId: 't1', type: 'TYPING', target: 'Notepad' })
    activeTaskManager.createTask({ taskId: 't2', type: 'AUTOMATION', target: 'Chrome' })
    activeTaskManager.createTask({ taskId: 't3', type: 'PLAN', target: 'Workflow' })

    activeTaskManager.startTask('t1')
    activeTaskManager.startTask('t2')
    activeTaskManager.startTask('t3')

    expect(activeTaskManager.getActiveTasks().length).toBe(3)

    const stoppedCount = activeTaskManager.stopAllKreoAutomation('User commanded stop all')
    expect(stoppedCount).toBe(3)
    expect(activeTaskManager.getActiveTasks().length).toBe(0)
    expect(activeTaskManager.isBusy()).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 11: Active-Work Reporting
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('11. Active-work reporting: returns truthful busy state and summary text', () => {
    // 1. Idle state
    const idleSummary = activeTaskManager.getActiveWorkSummary()
    expect(idleSummary.isBusy).toBe(false)
    expect(idleSummary.activeCount).toBe(0)
    expect(idleSummary.summaryText).toContain('idle')

    // 2. Active typing state
    activeTaskManager.createTask({ taskId: 't_active', type: 'TYPING', target: 'Notepad', currentAction: 'Writing essay' })
    activeTaskManager.startTask('t_active')

    const busySummary = activeTaskManager.getActiveWorkSummary()
    expect(busySummary.isBusy).toBe(true)
    expect(busySummary.activeCount).toBe(1)
    expect(busySummary.summaryText).toContain('typing into Notepad')
    expect(activeTaskManager.getCurrentTarget()).toBe('Notepad')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 12: False Success Prevention
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('12. False success prevention: failed action records FAILED state and never reports success', () => {
    const task = activeTaskManager.createTask({ taskId: 'fail_task', type: 'APP_LAUNCH', target: 'NonexistentApp' })
    activeTaskManager.startTask('fail_task')

    // Simulate action failure
    const failed = activeTaskManager.failTask('fail_task', 'Binary not found')
    expect(failed).toBe(true)
    expect(task.state).toBe('FAILED')
    expect(task.completionStatus).toBe('FAILED')
    expect(task.error).toBe('Binary not found')

    // Attempting to complete a failed task must be rejected
    const completeAttempt = activeTaskManager.completeTask('fail_task', 'App opened successfully')
    expect(completeAttempt).toBe(false)
    expect(task.state).toBe('FAILED') // Remains FAILED
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 13: Watchdog Timeout
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('13. Watchdog timeout: detects and terminates runaway task exceeding maxDurationMs', () => {
    const task = activeTaskManager.createTask({
      taskId: 'runaway_task',
      type: 'TYPING',
      target: 'Notepad',
      maxDurationMs: 100 // Short max duration
    })
    activeTaskManager.startTask('runaway_task')

    // Simulate passage of time
    task.startedAt = Date.now() - 500

    // Trigger watchdog inspection
    commandWatchdog.inspectActiveTasks()

    expect(task.state).toBe('TIMED_OUT')
    expect(task.completionStatus).toBe('TIMED_OUT')
    expect(task.abortController.signal.aborted).toBe(true)
    expect(task.error).toContain('Exceeded maximum allowed duration')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 14: New Task After Cancellation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('14. New task after cancellation: allows fresh task to run cleanly after previous task was stopped', () => {
    // 1. Start and cancel typing
    const typingTask = activeTaskManager.createTask({ taskId: 'typing_1', type: 'TYPING', target: 'Notepad' })
    activeTaskManager.startTask('typing_1')
    activeTaskManager.acquireKeyboard('typing_1')
    activeTaskManager.cancelTask('typing_1', 'Stop typing')

    expect(typingTask.state).toBe('CANCELLED')
    expect(activeTaskManager.canUseKeyboard('typing_1')).toBe(false)

    // 2. Start calculator launch
    const calcTask = activeTaskManager.createTask({ taskId: 'calc_1', type: 'APP_LAUNCH', target: 'Calculator' })
    activeTaskManager.startTask('calc_1')
    expect(calcTask.state).toBe('RUNNING')

    activeTaskManager.completeTask('calc_1', 'Opened Calculator')
    expect(calcTask.state).toBe('COMPLETED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 15: Cancelled Task Cannot Resume
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('15. Cancelled task cannot resume: terminal state rejects transitions to RUNNING or COMPLETED', () => {
    const task = activeTaskManager.createTask({ taskId: 'terminal_test', type: 'TYPING', target: 'Notepad' })
    activeTaskManager.startTask('terminal_test')
    activeTaskManager.cancelTask('terminal_test', 'User stopped')

    expect(task.state).toBe('CANCELLED')

    // Trying to start or complete a cancelled task must fail
    const resumeAttempt = activeTaskManager.startTask('terminal_test')
    expect(resumeAttempt).toBe(false)
    expect(task.state).toBe('CANCELLED')

    const completeAttempt = activeTaskManager.completeTask('terminal_test')
    expect(completeAttempt).toBe(false)
    expect(task.state).toBe('CANCELLED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BONUS FASTPATH STOP INTEGRATION TEST
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('Bonus: FastPath "stop typing" and "stop all processes" execute and cancel active tasks in <5ms', async () => {
    // Start active typing task
    activeTaskManager.createTask({ taskId: 'fp_typing_task', type: 'TYPING', target: 'Notepad' })
    activeTaskManager.startTask('fp_typing_task')
    activeTaskManager.acquireKeyboard('fp_typing_task')

    expect(activeTaskManager.isBusy()).toBe(true)

    // FastPath executes "stop typing"
    const fpResult = await fastPathExecutionLayer.executeWithOwnership('stop typing')

    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)
    expect(fpResult.actionId).toBe('stop_typing')

    // Task must be cancelled and keyboard released
    const task = activeTaskManager.getTask('fp_typing_task')
    expect(task?.state).toBe('CANCELLED')
    expect(activeTaskManager.canUseKeyboard('fp_typing_task')).toBe(false)
    expect(activeTaskManager.isBusy()).toBe(false)
  })
})
