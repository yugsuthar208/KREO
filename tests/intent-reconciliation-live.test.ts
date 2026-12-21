import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { IntentReconciliationEngine } from '../src/main/core/system/IntentReconciliationEngine'
import { agentOrchestrator } from '../src/main/core/agents/AgentOrchestrator'

describe('durable independent reconciliation', () => {
  it('completes an actual agent command only after its recorded file hash matches', async () => {
    const root = mkdtempSync(resolve('mock_data/reconciliation-agent-'))
    const effect = resolve(root, 'actual.txt')
    const result = await agentOrchestrator.delegateTask({ id: 'hash-agent-' + Date.now(),
      description: `node -e "require('fs').writeFileSync('${effect.replaceAll('\\', '/')}', 'ACTUAL VERIFIED EFFECT')"`,
      requiredCapabilities: ['code_generation'], priority: 'high',
      postcondition: { kind: 'file_sha256', path: effect, sha256: createHash('sha256').update('ACTUAL VERIFIED EFFECT').digest('hex') } })
    expect(result.status).toBe('completed')
    expect(readFileSync(effect, 'utf8')).toBe('ACTUAL VERIFIED EFFECT')
  })
  it('retains interruption across restart and requires the recorded file postcondition', async () => {
    const directory = mkdtempSync(resolve('mock_data/reconciliation-'))
    const storage = resolve(directory, 'ledger.json')
    const effect = resolve(directory, 'effect.txt')
    const engine = new IntentReconciliationEngine(storage)
    engine.registerInterruptedIntent('owned effect', 'task', 'agent', { kind: 'file_sha256', path: effect,
      sha256: createHash('sha256').update('EXPECTED').digest('hex') })
    const restarted = new IntentReconciliationEngine(storage)
    expect(restarted.isIntentInterrupted('owned effect')).toBe(true)
    writeFileSync(effect, 'WRONG')
    expect((await restarted.reconcile('owned effect')).verified).toBe(false)
    expect(restarted.isIntentInterrupted('owned effect')).toBe(true)
    writeFileSync(effect, 'EXPECTED')
    restarted.markExecuting('owned effect', 'task')
    expect((await restarted.reconcile('owned effect')).error).toBe('EXECUTION_STILL_RUNNING')
    restarted.markSettled('owned effect', 'task')
    expect((await restarted.reconcile('owned effect')).verified).toBe(true)
    expect(new IntentReconciliationEngine(storage).isIntentInterrupted('owned effect')).toBe(false)
  })
  it('fails closed when the durable ledger is corrupt', () => {
    const directory = mkdtempSync(resolve('mock_data/reconciliation-'))
    const storage = resolve(directory, 'ledger.json')
    writeFileSync(storage, '{truncated')
    const engine = new IntentReconciliationEngine(storage)
    expect(engine.isIntentInterrupted('any mutation')).toBe(true)
  })
})
