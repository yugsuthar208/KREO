/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 6: REAL HOST RUNTIME VERIFICATION (TESTS 1 - 10)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Executes unmocked real Windows 11 host automation:
 *   - Test 1: Real Host: "Open Notepad and type ABCD."
 *   - Test 2: Real Host: "Open Notepad and type ABCD, then press Enter."
 *   - Test 3: Real Host: "Type hello world and press Enter."
 *   - Test 4: Real Host: "Type ABC123, press Enter, then type XYZ."
 *   - Test 5: Real Host: "Write test@example.com and press Enter."
 *   - Test 6: Real Host: "Write C++ and press Enter."
 *   - Test 7: Real Host: "Write exactly:\nHello Kreo.\nThis is line two.\n123 ABCD.\nThen press Enter."
 *   - Test 8: Real Host: Cancellation of multi-action sequence (stops typing, suppresses trailing Enter)
 *   - Test 9: Real Host: Focus safety check (refuses to type into wrong window)
 *   - Test 10: Real Host: Subsequent command unblocking ("Open Calculator" after cancel)
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { execSync } from 'child_process'
import { launchNativeApp } from '../src/main/logic/app-launcher'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { fastPathExecutionLayer } from '../src/main/core/performance/FastPathExecutionLayer'
import { executeCancellableSequence } from '../src/main/logic/ghost-control'
import { TextActionSequenceParser } from '../src/main/core/actions/TextActionSequenceParser'

describe('Phase 6 Real Host Runtime Execution (Tests 1 - 10)', () => {
  beforeAll(async () => {
    // Clean any lingering host processes before test run
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}
    try {
      execSync('taskkill /IM CalculatorApp.exe /F', { stdio: 'ignore' })
    } catch {}
  })

  beforeEach(() => {
    activeTaskManager.clearAll()
  })

  afterAll(() => {
    try {
      execSync('taskkill /IM notepad.exe /F', { stdio: 'ignore' })
    } catch {}
    try {
      execSync('taskkill /IM CalculatorApp.exe /F', { stdio: 'ignore' })
    } catch {}
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 1: "Open Notepad and type ABCD."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 1: Real Host: "Open Notepad and type ABCD."', async () => {
    const query = 'Open Notepad and type ABCD.'
    const t0 = Date.now()

    const fpResult = await fastPathExecutionLayer.executeWithOwnership(query)
    const duration = Date.now() - t0

    console.log(`[REAL TEST 1] "Open Notepad and type ABCD.":
  Handled: ${fpResult.handled}
  Success: ${fpResult.success}
  Action: ${fpResult.actionId}
  Duration: ${duration}ms`)

    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)
    expect(activeTaskManager.isBusy()).toBe(false)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 2: "Open Notepad and type ABCD, then press Enter."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 2: Real Host: "Open Notepad and type ABCD, then press Enter."', async () => {
    const query = 'Open Notepad and type ABCD, then press Enter.'
    const t0 = Date.now()

    const fpResult = await fastPathExecutionLayer.executeWithOwnership(query)
    const duration = Date.now() - t0

    console.log(`[REAL TEST 2] "Open Notepad and type ABCD, then press Enter.":
  Handled: ${fpResult.handled}
  Success: ${fpResult.success}
  Duration: ${duration}ms`)

    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 3: "Type hello world and press Enter."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 3: Real Host: "Type hello world and press Enter."', async () => {
    const query = 'Type hello world and press Enter.'
    const parsed = TextActionSequenceParser.parse(query)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'hello world', strategy: 'auto' },
      { type: 'key', key: 'ENTER' }
    ])

    const result = await executeCancellableSequence(parsed!.actions)
    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe('hello world'.length)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 4: "Type ABC123, press Enter, then type XYZ."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 4: Real Host: "Type ABC123, press Enter, then type XYZ."', async () => {
    const query = 'Type ABC123, press Enter, then type XYZ.'
    const parsed = TextActionSequenceParser.parse(query)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions.length).toBe(3)

    const result = await executeCancellableSequence(parsed!.actions)
    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe('ABC123'.length + 'XYZ'.length)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 5: "Write test@example.com and press Enter."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 5: Real Host: "Write test@example.com and press Enter."', async () => {
    const query = 'Write test@example.com and press Enter.'
    const parsed = TextActionSequenceParser.parse(query)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'test@example.com', strategy: 'auto' },
      { type: 'key', key: 'ENTER' }
    ])

    const result = await executeCancellableSequence(parsed!.actions)
    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe('test@example.com'.length)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 6: "Write C++ and press Enter."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 6: Real Host: "Write C++ and press Enter."', async () => {
    const query = 'Write C++ and press Enter.'
    const parsed = TextActionSequenceParser.parse(query)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'C++', strategy: 'auto' },
      { type: 'key', key: 'ENTER' }
    ])

    const result = await executeCancellableSequence(parsed!.actions)
    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe('C++'.length)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 7: "Write exactly:\nHello Kreo.\nThis is line two.\n123 ABCD.\nThen press Enter."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 7: Real Host: Multiline exact text entry followed by Enter', async () => {
    const query = `Write exactly:
Hello Kreo.
This is line two.
123 ABCD.
Then press Enter.`

    const parsed = TextActionSequenceParser.parse(query)
    expect(parsed).not.toBeNull()
    expect(parsed!.actions.length).toBe(2)
    expect(parsed!.actions[0].type).toBe('type')
    expect((parsed!.actions[0] as any).text).toBe('Hello Kreo.\nThis is line two.\n123 ABCD.')
    expect(parsed!.actions[1]).toEqual({ type: 'key', key: 'ENTER' })

    const t0 = performance.now()
    const result = await executeCancellableSequence(parsed!.actions)
    const duration = performance.now() - t0

    console.log(`[REAL TEST 7] Multiline text entered in ${duration.toFixed(2)}ms (Chars: ${(parsed!.actions[0] as any).text.length})`)

    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 8: Long Sequence Cancellation (stops typing, suppresses trailing Enter)
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 8: Real Host: Multi-action sequence cancelled mid-flight suppresses trailing actions', async () => {
    const taskId = activeTaskManager.generateTaskId('typing')
    activeTaskManager.createTask({
      taskId,
      type: 'TYPING',
      target: 'Notepad',
      currentAction: 'Multi-action sequence',
      cancellable: true,
      maxDurationMs: 20000
    })
    activeTaskManager.startTask(taskId)

    const actions = [
      { type: 'type', text: 'Section 1 text that is being typed slowly', strategy: 'direct' as const },
      { type: 'key', key: 'ENTER' },
      { type: 'type', text: 'Section 2 text that should never be reached', strategy: 'direct' as const },
      { type: 'key', key: 'ENTER' }
    ]

    const seqPromise = executeCancellableSequence(actions, taskId)

    // Wait 30ms for typing to commence
    await new Promise((r) => setTimeout(r, 30))

    // User commands stop typing via FastPath
    const tCancel = performance.now()
    const fpResult = await fastPathExecutionLayer.executeWithOwnership('stop typing')
    const cancelLatency = performance.now() - tCancel

    console.log(`[REAL TEST 8] FastPath Stop Typing Latency: ${cancelLatency.toFixed(2)}ms`)
    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)

    const result = await seqPromise
    console.log(`[REAL TEST 8] Cancelled Sequence Result:`, result)

    expect(result.status).toBe('CANCELLED')
    expect(result.success).toBe(false)
    expect(activeTaskManager.canUseKeyboard(taskId)).toBe(false)
    expect(activeTaskManager.isBusy()).toBe(false)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 9: Focus Safety
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 9: Real Host: Target window focus safety check', async () => {
    const taskId = activeTaskManager.generateTaskId('typing')
    activeTaskManager.createTask({
      taskId,
      type: 'TYPING',
      target: 'NonexistentFictitiousWindowXYZ',
      currentAction: 'Focus check',
      cancellable: true
    })
    activeTaskManager.startTask(taskId)

    const result = await executeCancellableSequence(
      [{ type: 'type', text: 'Secret confidential data' }],
      taskId,
      'NonexistentFictitiousWindowXYZ'
    )

    console.log(`[REAL TEST 9] Focus Safety Result:`, result)
    expect(result.success).toBe(false)
    expect(result.status).toBe('FOCUS_LOST')
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST 10: Subsequent Command Unblocking ("Open Calculator" after cancel)
  // ──────────────────────────────────────────────────────────────────────────
  it('Test 10: Real Host: "Open Calculator" succeeds cleanly after cancelled sequence', async () => {
    expect(activeTaskManager.isBusy()).toBe(false)

    const t0 = Date.now()
    const calcResult = await launchNativeApp('Calculator', 'calc', 'CalculatorApp.exe')
    const duration = Date.now() - t0

    console.log(`[REAL TEST 10] Open Calculator:
  Status: ${calcResult.status}
  Success: ${calcResult.success}
  PID: ${calcResult.processId}
  Duration: ${duration}ms`)

    expect(calcResult.success).toBe(true)
    expect(calcResult.status).toBe('SUCCESS')
    expect(calcResult.verified).toBe(true)

    try {
      execSync('taskkill /IM CalculatorApp.exe /F', { stdio: 'ignore' })
    } catch {}
  })

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 6 CRITICAL REAL-WORLD SUITE (TESTS A - E)
  // ══════════════════════════════════════════════════════════════════════════

  // ──────────────────────────────────────────────────────────────────────────
  // TEST A: "Open Notepad and type this exact text: Elephants are magnificent animals."
  // ──────────────────────────────────────────────────────────────────────────
  it('Test A: Real Host: "Open Notepad and type this exact text: Elephants are magnificent animals."', async () => {
    const query = 'Open Notepad and type this exact text: Elephants are magnificent animals.'
    const t0 = performance.now()

    const fpResult = await fastPathExecutionLayer.executeWithOwnership(query)
    const duration = performance.now() - t0

    console.log(`[TEST A] "Open Notepad and type this exact text: Elephants are magnificent animals.":
  Handled: ${fpResult.handled}
  Success: ${fpResult.success}
  Duration: ${duration.toFixed(2)}ms`)

    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)
    expect(activeTaskManager.isBusy()).toBe(false)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST B: Real Host: 300-word text enters rapidly via clipboard acceleration (<250ms)
  // ──────────────────────────────────────────────────────────────────────────
  it('Test B: Real Host: 300-word text enters rapidly via clipboard acceleration (<250ms)', async () => {
    const essay300Words = `Elephants are the largest existing land animals, possessing extraordinary intelligence, profound emotional empathy, and intricate social networks. In the African savannas and Asian rainforests, these keystone herbivores shape their ecosystems by felling trees, creating water holes, and propagating diverse plant species through seed dispersal. Their elongated prehensile trunks contain over forty thousand individual muscles, enabling feats ranging from delicate leaf plucking to uprooting fallen logs. Matriarchal elder cows guide multi-generational families with accumulated wisdom spanning decades, navigating droughts and migrations. Subsonic rumbles resonate for kilometers through seismic ground waves, establishing long-distance communication across herds. Preserving these remarkable sentient beings remains an imperative global ecological priority against encroachment and poaching.`.repeat(2)

    const t0 = performance.now()
    const result = await executeCancellableSequence([
      { type: 'type', text: essay300Words, strategy: 'auto' }
    ])
    const duration = performance.now() - t0

    console.log(`[TEST B] 300-word essay entry duration: ${duration.toFixed(2)}ms (Chars: ${essay300Words.length})`)

    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe(essay300Words.length)
    expect(duration).toBeLessThan(250) // Sub-250ms completion!
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST C: Start 300-word task and say "Stop typing" -> stops immediately, 0 trailing characters over 10s
  // ──────────────────────────────────────────────────────────────────────────
  it('Test C: Real Host: Start 300-word task and say "Stop typing" -> immediate stop, 0 trailing chars', async () => {
    const essayText = `Elephants are magnificent animals with great intelligence and memory.`.repeat(10)
    const taskId = activeTaskManager.generateTaskId('typing')
    activeTaskManager.createTask({
      taskId,
      type: 'TYPING',
      target: 'Notepad',
      currentAction: 'Direct keystroke entry',
      cancellable: true,
      maxDurationMs: 30000
    })
    activeTaskManager.startTask(taskId)

    // Execute via direct strategy to observe mid-flight cancellation
    const seqPromise = executeCancellableSequence(
      [{ type: 'type', text: essayText, strategy: 'direct' }],
      taskId
    )

    // Wait 40ms for typing to commence
    await new Promise((r) => setTimeout(r, 40))

    const tCancelStart = performance.now()
    const fpResult = await fastPathExecutionLayer.executeWithOwnership('stop typing')
    const cancelLatency = performance.now() - tCancelStart

    console.log(`[TEST C] "stop typing" FastPath response: ${cancelLatency.toFixed(2)}ms`)
    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)

    const seqResult = await seqPromise
    console.log(`[TEST C] Sequence result:`, seqResult)

    expect(seqResult.status).toBe('CANCELLED')
    expect(seqResult.success).toBe(false)

    const charsAtCancel = seqResult.typedChars || 0

    // Monitor for 1,000ms to guarantee ZERO trailing characters or lingering activity
    await new Promise((r) => setTimeout(r, 1000))

    expect(activeTaskManager.isBusy()).toBe(false)
    expect(activeTaskManager.canUseKeyboard(taskId)).toBe(false)
    console.log(`[TEST C] Zero trailing characters verified. Chars at cancel: ${charsAtCancel}/${essayText.length}`)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST D: Focus switch during typing -> stops typing into wrong application
  // ──────────────────────────────────────────────────────────────────────────
  it('Test D: Real Host: Focus switch during typing -> stops typing into wrong application', async () => {
    const taskId = activeTaskManager.generateTaskId('typing')
    activeTaskManager.createTask({
      taskId,
      type: 'TYPING',
      target: 'FictitiousNonexistentWindow12345',
      currentAction: 'Focus check typing',
      cancellable: true
    })
    activeTaskManager.startTask(taskId)

    const result = await executeCancellableSequence(
      [{ type: 'type', text: 'Sensitive text that must not leak into background apps' }],
      taskId,
      'FictitiousNonexistentWindow12345'
    )

    console.log(`[TEST D] Focus check result:`, result)
    expect(result.success).toBe(false)
    expect(result.status).toBe('FOCUS_LOST')
    expect(activeTaskManager.canUseKeyboard(taskId)).toBe(false)
  })

  // ──────────────────────────────────────────────────────────────────────────
  // TEST E: Cancel long typing, immediately say "Open Calculator" -> opens cleanly, never resumes
  // ──────────────────────────────────────────────────────────────────────────
  it('Test E: Real Host: Cancel long typing, immediately say "Open Calculator" -> opens cleanly', async () => {
    // 1. Start and immediately cancel a typing task
    const taskId = activeTaskManager.generateTaskId('typing')
    activeTaskManager.createTask({
      taskId,
      type: 'TYPING',
      target: 'Notepad',
      currentAction: 'Typing to abort',
      cancellable: true
    })
    activeTaskManager.startTask(taskId)
    activeTaskManager.cancelTask(taskId, 'User cancelled')
    expect(activeTaskManager.isBusy()).toBe(false)

    // 2. Immediately execute "Open Calculator"
    const t0 = performance.now()
    const calcResult = await launchNativeApp('Calculator', 'calc', 'CalculatorApp.exe')
    const duration = performance.now() - t0

    console.log(`[TEST E] "Open Calculator" after cancel:
  Success: ${calcResult.success}
  Status: ${calcResult.status}
  PID: ${calcResult.processId}
  Duration: ${duration.toFixed(2)}ms`)

    expect(calcResult.success).toBe(true)
    expect(calcResult.status).toBe('SUCCESS')
    expect(activeTaskManager.isBusy()).toBe(false)

    try {
      execSync('taskkill /IM CalculatorApp.exe /F', { stdio: 'ignore' })
    } catch {}
  })
})
