import { describe, it, expect, vi } from 'vitest'
import { commandOwnershipManager } from '../src/main/core/ownership/CommandOwnershipManager'
import { fastPathExecutionLayer } from '../src/main/core/performance/FastPathExecutionLayer'
import { quickActionRegistry } from '../src/main/core/performance/QuickActionRegistry'

describe('fast path deduplication', () => {
  it('runs simultaneous same-command requests once and does not repeat completed actions', async () => {
    commandOwnershipManager.clearAll()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const handler = vi.fn(async () => {
      await gate
      return true
    })
    quickActionRegistry.registerAction({
      id: 'latency-test',
      aliases: ['latency test'],
      description: 'Test complete',
      handler
    })
    const first = fastPathExecutionLayer.executeWithOwnership(
      'latency test',
      'latency-u',
      'latency-c'
    )
    const second = fastPathExecutionLayer.executeWithOwnership(
      'latency test',
      'latency-u',
      'latency-c'
    )
    const third = fastPathExecutionLayer.executeWithOwnership(
      'latency test',
      'another-u',
      'latency-c'
    )
    expect(second).toBe(first)
    expect(third).toBe(first)
    release()
    expect((await first).success).toBe(true)
    const completed = await fastPathExecutionLayer.executeWithOwnership(
      'latency test',
      'latency-u',
      'latency-c'
    )
    expect(completed.message).toBe('Test complete')
    expect(handler).toHaveBeenCalledTimes(1)
  })
})
