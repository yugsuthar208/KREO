/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 3 TEST SUITE: FASTPATH OWNERSHIP & GEMINI DUPLICATE REPAIR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Verifies the 9 required test scenarios:
 *  1. FastPath only
 *  2. FastPath then Gemini duplicate
 *  3. Gemini then FastPath
 *  4. Unknown command
 *  5. Repeated commands (3x "Open Notepad")
 *  6. FastPath failure
 *  7. Reconnect
 *  8. Stale ownership
 *  9. Multi-step task ("Open Chrome and search for weather")
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { fastPathExecutionLayer } from '../src/main/core/performance/FastPathExecutionLayer'
import { quickActionRegistry } from '../src/main/core/performance/QuickActionRegistry'
import { planningEngine } from '../src/main/core/PlanningEngine'

describe('Phase 3: Command Ownership & Duplicate Execution Repair', () => {
  beforeEach(() => {
    commandOwnershipManager.clearAll()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 1: FastPath only
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('1. FastPath only: claims, executes, and completes with exactly one owner', async () => {
    let executed = false
    quickActionRegistry.registerAction({
      id: 'open_notepad',
      description: 'Test Open Notepad',
      aliases: ['open notepad', 'launch notepad'],
      handler: async () => {
        executed = true
        return true
      }
    })

    const utteranceId = 'utt_test_1'
    const commandId = 'cmd_test_1'

    const result = await fastPathExecutionLayer.executeWithOwnership(
      'open notepad',
      utteranceId,
      commandId
    )

    expect(result.handled).toBe(true)
    expect(result.success).toBe(true)
    expect(executed).toBe(true)
    expect(result.actionId).toBe('open_notepad')

    const record = commandOwnershipManager.getCommand(commandId)
    expect(record).toBeDefined()
    expect(record?.owner).toBe('FASTPATH')
    expect(record?.state).toBe('COMPLETED')
    expect(record?.finalStatus).toBe('COMPLETED')
    expect(record?.duplicateToolAttempts).toBe(0)
    expect(record?.executionStart).toBeDefined()
    expect(record?.executionEnd).toBeDefined()
    expect(record?.executionEnd!).toBeGreaterThanOrEqual(record?.executionStart!)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 2: FastPath then Gemini duplicate
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('2. FastPath then Gemini duplicate: suppresses duplicate tool calls from Gemini', async () => {
    let fastPathExecutionCount = 0
    quickActionRegistry.registerAction({
      id: 'open_calculator',
      description: 'Test Open Calculator',
      aliases: ['open calculator'],
      handler: async () => {
        fastPathExecutionCount++
        return true
      }
    })

    const utteranceId = 'utt_test_2'
    const commandId = 'cmd_test_2'

    // Step A: FastPath claims and executes
    const fpResult = await fastPathExecutionLayer.executeWithOwnership(
      'open calculator',
      utteranceId,
      commandId
    )
    expect(fpResult.handled).toBe(true)
    expect(fastPathExecutionCount).toBe(1)


    // Step B: Gemini emits a duplicate toolCall for the same utterance
    let duplicateToolExecutionCount = 0
    const simulateGeminiToolCall = async () => {
      const check = commandOwnershipManager.shouldSuppressGeminiTool(
        utteranceId,
        'open_app',
        { app_name: 'calculator' },
        commandId
      )

      if (check.suppressed) {
        // Suppressed: DO NOT EXECUTE
        return { executed: false, reason: check.reason }
      } else {
        duplicateToolExecutionCount++
        return { executed: true }
      }
    }

    const firstGeminiAttempt = await simulateGeminiToolCall()
    expect(firstGeminiAttempt.executed).toBe(false)
    expect(firstGeminiAttempt.reason).toContain('FastPath already claimed and executed')
    expect(duplicateToolExecutionCount).toBe(0)

    // Step C: Second duplicate attempt from Gemini on the same turn
    const secondGeminiAttempt = await simulateGeminiToolCall()
    expect(secondGeminiAttempt.executed).toBe(false)
    expect(duplicateToolExecutionCount).toBe(0)

    const record = commandOwnershipManager.getCommand(commandId)
    expect(record?.owner).toBe('FASTPATH')
    expect(record?.duplicateToolAttempts).toBe(2)
    expect(fastPathExecutionCount).toBe(1) // Executed exactly once
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 3: Gemini then FastPath
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('3. Gemini then FastPath: FastPath does not execute if Gemini claims first', async () => {
    let fastPathRan = false
    quickActionRegistry.registerAction({
      id: 'test_search_action',
      description: 'Test Search',
      aliases: ['search codebase'],
      handler: async () => {
        fastPathRan = true
        return true
      }
    })

    const utteranceId = 'utt_test_3'
    const commandId = 'cmd_test_3'

    // Step A: Gemini claims the command first via tool dispatch
    const check = commandOwnershipManager.shouldSuppressGeminiTool(
      utteranceId,
      'smart_file_search',
      { query: 'report' },
      commandId
    )
    expect(check.suppressed).toBe(false)
    expect(check.owner).toBe('GEMINI')

    const initialRecord = commandOwnershipManager.getCommand(commandId)
    expect(initialRecord?.owner).toBe('GEMINI')
    expect(initialRecord?.state).toBe('GEMINI_CLAIMED')

    // Step B: FastPath arrives later and attempts to claim the same command/utterance
    const fpResult = await fastPathExecutionLayer.executeWithOwnership(
      'search codebase',
      utteranceId,
      commandId
    )

    // FastPath must be rejected
    expect(fpResult.handled).toBe(false)
    expect(fpResult.error).toContain('already owned by GEMINI')
    expect(fastPathRan).toBe(false)

    // Step C: Gemini completes
    commandOwnershipManager.markExecutionEnd(commandId, true, { matches: 5 })
    const finalRecord = commandOwnershipManager.getCommand(commandId)
    expect(finalRecord?.owner).toBe('GEMINI')
    expect(finalRecord?.state).toBe('COMPLETED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 4: Unknown command
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('4. Unknown command: unrecognized input is not claimed by FastPath', async () => {
    const utteranceId = 'utt_test_4'
    const commandId = 'cmd_test_4'

    const result = await fastPathExecutionLayer.executeWithOwnership(
      'supercalifragilisticexpialidocious noise 9999',
      utteranceId,
      commandId
    )

    expect(result.handled).toBe(false)
    expect(result.error).toBe('NO_DETERMINISTIC_ACTION_MATCHED')

    const record = commandOwnershipManager.getCommand(commandId)
    expect(record).toBeUndefined()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 5: Repeated commands (3x "Open Notepad")
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('5. Repeated commands: 3x "Open Notepad" produce 3 distinct commands and 0 duplicate executions', async () => {
    let executionCounter = 0
    quickActionRegistry.registerAction({
      id: 'open_notepad',
      description: 'Open Notepad',
      aliases: ['open notepad'],
      handler: async () => {
        executionCounter++
        return true
      }
    })

    const runs = [
      { utt: 'utt_rep_1', cmd: 'cmd_rep_1' },
      { utt: 'utt_rep_2', cmd: 'cmd_rep_2' },
      { utt: 'utt_rep_3', cmd: 'cmd_rep_3' }
    ]

    for (const run of runs) {
      const res = await fastPathExecutionLayer.executeWithOwnership(
        'Open Notepad',
        run.utt,
        run.cmd
      )
      expect(res.handled).toBe(true)
      expect(res.success).toBe(true)

      const rec = commandOwnershipManager.getCommand(run.cmd)
      expect(rec?.owner).toBe('FASTPATH')
      expect(rec?.state).toBe('COMPLETED')
      expect(rec?.duplicateToolAttempts).toBe(0)
    }

    // Exactly 3 total executions for 3 distinct utterances
    expect(executionCounter).toBe(3)
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 6: FastPath failure
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('6. FastPath failure: records FAILED state and does not crash ownership', async () => {
    quickActionRegistry.registerAction({
      id: 'test_failing_action',
      description: 'Failing action',
      aliases: ['failing action'],
      handler: async () => {
        throw new Error('OS permission denied')
      }
    })

    const utteranceId = 'utt_test_6'
    const commandId = 'cmd_test_6'

    const res = await fastPathExecutionLayer.executeWithOwnership(
      'failing action',
      utteranceId,
      commandId
    )

    expect(res.handled).toBe(true)
    expect(res.success).toBe(false)
    expect(res.error).toContain('OS permission denied')

    const rec = commandOwnershipManager.getCommand(commandId)
    expect(rec?.owner).toBe('FASTPATH')
    expect(rec?.state).toBe('FAILED')
    expect(rec?.finalStatus).toBe('FAILED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 7: Reconnect
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('7. Reconnect: resets active session claims so reconnect starts clean', async () => {
    commandOwnershipManager.claimCommand('cmd_recon_1', 'utt_recon_1', 'FASTPATH', 'open_notepad')
    expect(commandOwnershipManager.getCommand('cmd_recon_1')?.state).toBe('FASTPATH_CLAIMED')

    // Simulate session reconnect
    commandOwnershipManager.resetSession()

    expect(commandOwnershipManager.getCommand('cmd_recon_1')).toBeUndefined()
    expect(commandOwnershipManager.getAllRecords().length).toBe(0)

    // Fresh claim works immediately
    const claim = commandOwnershipManager.claimCommand('cmd_new', 'utt_new', 'FASTPATH', 'open_calc')
    expect(claim.success).toBe(true)
    expect(claim.record.state).toBe('FASTPATH_CLAIMED')
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 8: Stale ownership
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('8. Stale ownership: cleans up timed-out records and allows fresh commands', async () => {
    commandOwnershipManager.claimCommand('cmd_stale', 'utt_stale', 'FASTPATH', 'open_notepad')
    const staleRecord = commandOwnershipManager.getCommand('cmd_stale')!
    staleRecord.updatedAt = Date.now() - 45000 // 45 seconds old

    const cleaned = commandOwnershipManager.cleanupStale(30000)
    expect(cleaned).toBe(1)
    expect(commandOwnershipManager.getCommand('cmd_stale')).toBeUndefined()
  })

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEST 9: Multi-step task
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  it('9. Multi-step task: FastPath does not claim "Open Chrome and search for weather"', async () => {
    const multiStepQuery = 'Open Chrome and search for weather'

    // FastPath findActionByAlias MUST return undefined
    const action = quickActionRegistry.findActionByAlias(multiStepQuery)
    expect(action).toBeUndefined()

    // FastPath execution MUST reject claiming the multi-step task
    const fpResult = await fastPathExecutionLayer.executeWithOwnership(
      multiStepQuery,
      'utt_multi_1',
      'cmd_multi_1'
    )
    expect(fpResult.handled).toBe(false)
    expect(fpResult.error).toBe('NO_DETERMINISTIC_ACTION_MATCHED')

    // PlanningEngine claims the multi-step task
    const plan = await planningEngine.createPlan(multiStepQuery, 'utt_multi_1', 'cmd_multi_1')
    expect(plan).toBeDefined()

    const rec = commandOwnershipManager.getCommand('cmd_multi_1')
    expect(rec).toBeDefined()
    expect(rec?.owner).toBe('PLANNER')
    expect(rec?.state).toBe('PLANNER_CLAIMED')

    // Neither FastPath nor a raw single Gemini tool can hijack this command
    const duplicateCheck = commandOwnershipManager.shouldSuppressGeminiTool(
      'utt_multi_1',
      'open_app',
      { app_name: 'chrome' },
      'cmd_multi_1'
    )
    expect(duplicateCheck.suppressed).toBe(true)
    expect(duplicateCheck.reason).toContain('Planner is orchestrating')
  })
})
