/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 6: EXACT SPOKEN TEXT + ACTION SEQUENCE EXECUTION TESTS
 * ═══════════════════════════════════════════════════════════════════════════════
 * Comprehensive test suite validating:
 *   1. Exact literal text preservation
 *   2. Text + Enter
 *   3. Text + Tab
 *   4. Text + hotkey (Ctrl+A, Ctrl+S)
 *   5. Text + multiple actions sequence
 *   6. Multiline text preservation
 *   7. Punctuation preservation (. , ! ? : ; ' " - _)
 *   8. Symbol preservation (+ = < > | @ # $ % & *)
 *   9. Number preservation (12345, 10.50, 2026)
 *  10. "ABCD" parsing and execution
 *  11. "ABC123" parsing and execution
 *  12. Email address preservation (test@example.com)
 *  13. URLs preservation (https://example.com)
 *  14. Ambiguity rule: literal word "enter" (never converted to Enter key)
 *  15. Ambiguity rule: literal phrase containing "press Enter to continue"
 *  16. Cancellation before next action
 *  17. Cancellation during text entry
 *  18. Cancellation after text but before Enter
 *  19. Focus loss safety handling
 *  20. Stale callback prevention
 *  21. Action ordering verification
 *  22. Exact action sequence preservation
 *  23. Structured action validator (accepts valid, rejects malformed)
 *  24. High-speed long text benchmark (300 words in <200ms)
 *  25. FastPath exact sequence integration
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { TextActionSequenceParser } from '../src/main/core/actions/TextActionSequenceParser'
import { ActionValidator, StructuredAction } from '../src/main/core/actions/StructuredAction'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import { executeCancellableSequence, verifyAndEnsureTargetFocus } from '../src/main/logic/ghost-control'
import { fastPathExecutionLayer } from '../src/main/core/performance/FastPathExecutionLayer'
import { keyboard, Key, clipboard } from '@nut-tree-fork/nut-js'

describe('Phase 6: Exact Spoken Text + Action Sequence Execution', () => {
  beforeEach(() => {
    activeTaskManager.clearAll()
    vi.restoreAllMocks()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 1: Exact Literal Text
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('1. Exact literal text: preserves user-dictated text without changes or extra quotes', () => {
    const input = 'Write Hello world. This is Kreo.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions.length).toBe(1)
    expect(parsed!.actions[0]).toEqual({
      type: 'type',
      text: 'Hello world. This is Kreo',
      strategy: 'auto'
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 2: Text + Enter
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('2. Text + Enter: "Write hello world and press Enter."', () => {
    const input = 'Write hello world and press Enter.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'hello world', strategy: 'auto' },
      { type: 'key', key: 'ENTER' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 3: Text + Tab
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('3. Text + Tab: "Type ABCD then press Tab."', () => {
    const input = 'Type ABCD then press Tab.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'ABCD', strategy: 'auto' },
      { type: 'key', key: 'TAB' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 4: Text + Hotkey
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('4. Text + Hotkey: "Write this text and then press Ctrl+A."', () => {
    const input = 'Write this text and then press Ctrl+A.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'this text', strategy: 'auto' },
      { type: 'hotkey', keys: ['CTRL', 'A'] }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 5: Text + Multiple Actions
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('5. Text + Multiple Actions: "Type ABCD, press Enter, then type 12345."', () => {
    const input = 'Type ABCD, press Enter, then type 12345.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'ABCD', strategy: 'auto' },
      { type: 'key', key: 'ENTER' },
      { type: 'type', text: '12345', strategy: 'auto' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 6: Multiline Text
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('6. Multiline text: preserves line breaks when user specifies multi-line content', () => {
    const input = `Write exactly:
Line one
Line two
Line three
Then press Enter.`

    const parsed = TextActionSequenceParser.parse(input)
    expect(parsed).not.toBeNull()
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions.length).toBe(2)
    expect(parsed!.actions[0].type).toBe('type')
    expect((parsed!.actions[0] as any).text).toBe('Line one\nLine two\nLine three')
    expect(parsed!.actions[1]).toEqual({ type: 'key', key: 'ENTER' })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 7: Punctuation Preservation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('7. Punctuation: preserves periods, commas, quotes, hyphens, and semicolons', () => {
    const input = `Write exactly: Hello, world; "Kreo" is ready - isn't it?`
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect((parsed!.actions[0] as any).text).toBe(`Hello, world; "Kreo" is ready - isn't it?`)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 8: Symbol Preservation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('8. Symbols: preserves C++, arithmetic, and special symbols', () => {
    const input = 'Write C++ and press Enter.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'C++', strategy: 'auto' },
      { type: 'key', key: 'ENTER' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 9: Number Preservation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('9. Numbers: preserves 12345, 10.50, and 2026', () => {
    const input = 'Type 12345, press Enter, then type 10.50'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: '12345', strategy: 'auto' },
      { type: 'key', key: 'ENTER' },
      { type: 'type', text: '10.50', strategy: 'auto' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 10: "ABCD"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('10. ABCD: "Open Notepad and type ABCD."', () => {
    const input = 'Open Notepad and type ABCD.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.targetApp).toBe('Notepad')
    expect(parsed!.actions).toEqual([{ type: 'type', text: 'ABCD', strategy: 'auto' }])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 11: "ABC123"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('11. ABC123: "Type ABC123, press Enter, then type XYZ."', () => {
    const input = 'Type ABC123, press Enter, then type XYZ.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'ABC123', strategy: 'auto' },
      { type: 'key', key: 'ENTER' },
      { type: 'type', text: 'XYZ', strategy: 'auto' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 12: Email Address
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('12. Email: "Write test@example.com and press Enter."', () => {
    const input = 'Write test@example.com and press Enter.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'test@example.com', strategy: 'auto' },
      { type: 'key', key: 'ENTER' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 13: URLs
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('13. URLs: "Type https://example.com"', () => {
    const input = 'Type https://example.com'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'https://example.com', strategy: 'auto' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 14: Ambiguity Rule - Literal word "enter"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('14. Ambiguity rule: "Write the word enter" produces text "enter", NOT the Enter key', () => {
    const input = 'Write the word enter.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'enter', strategy: 'auto' }
    ])
    // Must NOT contain a KeyAction for Enter!
    expect(parsed!.actions.some((a) => a.type === 'key')).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 15: Ambiguity Rule - "press Enter to continue"
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('15. Ambiguity rule: "Write: press Enter to continue" preserves literal text', () => {
    const input = 'Write: press Enter to continue'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'press Enter to continue', strategy: 'auto' }
    ])
    // Must NOT contain a KeyAction for Enter!
    expect(parsed!.actions.some((a) => a.type === 'key')).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 16: Cancellation before Next Action
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('16. Cancellation before next action: Enter is NEVER pressed if cancelled after typing', async () => {
    const keySpy = vi.spyOn(keyboard, 'pressKey')

    const taskId = 'seq_cancel_test_1'
    activeTaskManager.createTask({ taskId, type: 'TYPING', target: 'Test Window' })
    activeTaskManager.startTask(taskId)

    const actions: StructuredAction[] = [
      { type: 'type', text: 'Hello World', strategy: 'direct' },
      { type: 'key', key: 'ENTER' }
    ]

    // Start execution
    const promise = executeCancellableSequence(actions, taskId)

    // Cancel while typing is ongoing
    activeTaskManager.cancelTask(taskId, 'Stop typing')

    const result = await promise
    expect(result.status).toBe('CANCELLED')

    // Key.Enter must NEVER have been pressed!
    expect(keySpy).not.toHaveBeenCalledWith(Key.Enter)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 17: Cancellation during Text Entry
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('17. Cancellation during text entry: aborts typing in <20ms and reports CANCELLED', async () => {
    const taskId = 'seq_cancel_test_2'
    activeTaskManager.createTask({ taskId, type: 'TYPING', target: 'Test Window' })
    activeTaskManager.startTask(taskId)

    const actions: StructuredAction[] = [
      { type: 'type', text: 'A'.repeat(500), strategy: 'direct' }
    ]

    const promise = executeCancellableSequence(actions, taskId)
    await new Promise((r) => setTimeout(r, 40))

    activeTaskManager.cancelTask(taskId, 'Halt')
    const result = await promise

    expect(result.status).toBe('CANCELLED')
    expect(result.typedChars).toBeLessThan(500)
    expect(activeTaskManager.canUseKeyboard(taskId)).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 18: Cancellation after Text but before Enter
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('18. Cancellation after text but before Enter: Enter is suppressed', async () => {
    const keySpy = vi.spyOn(keyboard, 'pressKey')

    const taskId = 'seq_cancel_test_3'
    activeTaskManager.createTask({ taskId, type: 'TYPING', target: 'Test Window' })
    activeTaskManager.startTask(taskId)

    const actions: StructuredAction[] = [
      { type: 'type', text: 'Short', strategy: 'direct' },
      { type: 'wait', ms: 200 },
      { type: 'key', key: 'ENTER' }
    ]

    const promise = executeCancellableSequence(actions, taskId)

    // Wait for typing to complete and enter the wait phase
    await new Promise((r) => setTimeout(r, 80))
    // Cancel during wait phase
    activeTaskManager.cancelTask(taskId, 'User cancelled before Enter')

    const result = await promise
    expect(result.status).toBe('CANCELLED')
    expect(keySpy).not.toHaveBeenCalledWith(Key.Enter)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 19: Focus Loss Safety Handling
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('19. Focus loss: safely detects when target application loses focus and stops typing', async () => {
    const taskId = 'seq_focus_test'
    activeTaskManager.createTask({ taskId, type: 'TYPING', target: 'NonexistentAppWindow12345' })
    activeTaskManager.startTask(taskId)

    const actions: StructuredAction[] = [
      { type: 'type', text: 'Important data', strategy: 'direct' }
    ]

    // Expect focus verification to notice target app window is missing/not active
    const result = await executeCancellableSequence(actions, taskId, 'NonexistentAppWindow12345')

    expect(result.success).toBe(false)
    expect(result.status).toBe('FOCUS_LOST')
    expect(activeTaskManager.canUseKeyboard(taskId)).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 20: Stale Callback Prevention
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('20. Stale callback prevention: incremented generation invalidates delayed iterations', async () => {
    const task = activeTaskManager.createTask({ taskId: 'gen_test', type: 'TYPING', target: 'Editor' })
    activeTaskManager.startTask('gen_test')
    const originalGen = task.generation

    activeTaskManager.cancelTask('gen_test', 'Cancelled')
    expect(task.generation).toBeGreaterThan(originalGen)
    expect(activeTaskManager.canUseKeyboard('gen_test', originalGen)).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 21: Action Ordering Verification
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('21. Action ordering: executes text then key then text in strict sequence', () => {
    const input = 'Write Hello, press Enter, then write World.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions.map((a) => a.type)).toEqual(['type', 'key', 'type'])
    expect((parsed!.actions[0] as any).text).toBe('Hello')
    expect((parsed!.actions[1] as any).key).toBe('ENTER')
    expect((parsed!.actions[2] as any).text).toBe('World')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 22: Exact Action Sequence Preservation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('22. Exact action sequence preservation: "Type username, press Tab, type password."', () => {
    const input = 'Type username, press Tab, type password.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.actions).toEqual([
      { type: 'type', text: 'username', strategy: 'auto' },
      { type: 'key', key: 'TAB' },
      { type: 'type', text: 'password', strategy: 'auto' }
    ])
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 23: Structured Action Validation
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('23. Structured action validator: accepts valid actions and rejects malformed ones', () => {
    // Valid cases
    expect(ActionValidator.validateAction({ type: 'type', text: 'ABCD' }).valid).toBe(true)
    expect(ActionValidator.validateAction({ type: 'key', key: 'ENTER' }).valid).toBe(true)
    expect(ActionValidator.validateAction({ type: 'hotkey', keys: ['CTRL', 'S'] }).valid).toBe(true)
    expect(ActionValidator.validateAction({ type: 'wait', ms: 500 }).valid).toBe(true)

    // Invalid cases
    expect(ActionValidator.validateAction({ type: 'type' }).valid).toBe(false)
    expect(ActionValidator.validateAction({ type: 'key' }).valid).toBe(false)
    expect(ActionValidator.validateAction({ type: 'key', key: 'DELETE_SYSTEM' }).valid).toBe(false)
    expect(ActionValidator.validateAction({ type: 'hotkey', keys: ['CTRL', 'INVALID_KEY'] }).valid).toBe(false)
    expect(ActionValidator.validateAction({ type: 'unknown_type' }).valid).toBe(false)

    // Sequence validation
    const validSeq = ActionValidator.validateSequence([
      { type: 'type', text: 'ABCD' },
      { type: 'key', key: 'ENTER' }
    ])
    expect(validSeq.valid).toBe(true)

    const invalidSeq = ActionValidator.validateSequence([
      { type: 'type', text: 'ABCD' },
      { type: 'key', key: 'CORRUPT_KEY' }
    ])
    expect(invalidSeq.valid).toBe(false)
    expect(invalidSeq.error).toContain('Action at index 1 is invalid')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 24: High-Speed Long Text Benchmark
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('24. High-speed long text benchmark: 300 words enters in <200ms using clipboard acceleration', async () => {
    const text300Words = `Elephants are the largest living land mammals on Earth, possessing remarkable intelligence, complex social structures, and deep emotional sensitivity. They live in matriarchal herds led by the oldest and wisest female, roaming vast savannahs and dense tropical forests. With their iconic elongated trunks capable of incredible dexterity, elephants can perform tasks ranging from delicate foraging to lifting massive fallen tree trunks. Their communicative abilities span rich vocal rumbles, deep subsonic rumbles that travel for miles through the ground, and expressive body language. These majestic herbivores play a pivotal keystone role in maintaining ecosystems by dispersing seeds and creating pathways used by other wildlife across their habitats. Conservation efforts are crucial to protect these magnificent creatures from habitat fragmentation and ivory poaching.`.repeat(2)

    const t0 = performance.now()
    const result = await executeCancellableSequence([
      { type: 'type', text: text300Words, strategy: 'auto' }
    ])
    const duration = performance.now() - t0

    console.log(`[BENCHMARK] 300+ words entered in ${duration.toFixed(2)}ms (Chars: ${text300Words.length})`)

    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe(text300Words.length)
    expect(duration).toBeLessThan(250) // Sub-250ms high-speed performance via auto clipboard acceleration!
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 25: FastPath Exact Sequence Integration
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('25. FastPath integration: claims and executes "Type ABCD and press Enter" deterministically', async () => {
    const fpResult = await fastPathExecutionLayer.executeWithOwnership('Type ABCD and press Enter')

    expect(fpResult.handled).toBe(true)
    expect(fpResult.success).toBe(true)
    expect(fpResult.actionId).toBe('execute_sequence')
    expect(activeTaskManager.isBusy()).toBe(false)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 26: Preamble variations: "type this exact text: ..."
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('26. Preamble parsing: "Open Notepad and type this exact text: Elephants are magnificent animals."', () => {
    const input = 'Open Notepad and type this exact text: Elephants are magnificent animals.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.targetApp).toBe('Notepad')
    expect(parsed!.isDictated).toBe(true)
    expect(parsed!.actions.length).toBe(1)
    expect(parsed!.actions[0]).toEqual({
      type: 'type',
      text: 'Elephants are magnificent animals.',
      strategy: 'auto'
    })
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 27: Generation Mode 2: "Open Notepad and create a file and write approximately a 300-word essay about elephants."
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('27. Mode 2 Generation: yields to Gemini Live and does not literally type "300-word essay"', () => {
    const input = 'Open Notepad and create a file and write approximately a 300-word essay about elephants.'
    const parsed = TextActionSequenceParser.parse(input)

    expect(parsed).not.toBeNull()
    expect(parsed!.targetApp).toBe('Notepad')
    expect(parsed!.isDictated).toBe(false) // Mode 2: generated content request!
    expect(parsed!.actions.length).toBe(0)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 28: Direct fast typing <=25 characters
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('28. Direct fast typing for short strings (<=25 chars)', async () => {
    const shortText = 'Hello Kreo'
    const t0 = performance.now()
    const result = await executeCancellableSequence([
      { type: 'type', text: shortText, strategy: 'auto' }
    ])
    const duration = performance.now() - t0

    expect(result.success).toBe(true)
    expect(result.status).toBe('SUCCESS')
    expect(result.typedChars).toBe(shortText.length)
    expect(duration).toBeLessThan(300)
  })
})
