import { describe, it, expect, vi } from 'vitest'
const mock = vi.hoisted(() => ({ create: vi.fn(), configurations: [] as any[] }))
vi.mock('openai', () => ({
  default: class {
    apiKey: string
    chat = { completions: { create: mock.create } }
    constructor(options: any) {
      this.apiKey = options.apiKey
      mock.configurations.push(options)
    }
  }
}))
import { initOpenRouter, queryOpenRouter } from '../src/main/kreo/openrouter-client'
import { initNvidiaClient, queryNvidia } from '../src/main/kreo/nvidia-client'
import { querySignal } from '../src/main/kreo/query-options'

describe('provider latency controls', () => {
  it.each([
    ['OpenRouter', initOpenRouter, queryOpenRouter],
    ['NVIDIA', initNvidiaClient, queryNvidia]
  ] as const)(
    '%s exposes the first chunk before completion and reuses its client',
    async (_name, init, query) => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      mock.create.mockResolvedValueOnce(
        (async function* () {
          yield { choices: [{ delta: { content: 'first' } }] }
          await gate
          yield { choices: [{ delta: { content: ' second' } }], usage: { total_tokens: 4 } }
        })()
      )
      const client = init('test-key')
      expect(init('test-key')).toBe(client)
      const chunks: string[] = []
      let finished = false
      const response = query('test-model', 'system', 'user', 2048, {
        onChunk: (text) => chunks.push(text)
      })
      void response.then(() => {
        finished = true
      })
      await vi.waitFor(() => expect(chunks).toEqual(['first']))
      expect(finished).toBe(false)
      release()
      expect((await response).content).toBe('first second')
      const [payload, options] = mock.create.mock.calls.at(-1)!
      expect(payload.stream).toBe(true)
      expect(options.timeout).toBe(30_000)
      expect(mock.configurations.at(-1).maxRetries).toBe(0)
    }
  )

  it('honors caller cancellation for both regular and longer coding output', () => {
    const controller = new AbortController()
    const signal = querySignal({ signal: controller.signal }, 8192)
    controller.abort()
    expect(signal.aborted).toBe(true)
    expect(querySignal({ signal: controller.signal }, 2048).aborted).toBe(true)
  })
})
