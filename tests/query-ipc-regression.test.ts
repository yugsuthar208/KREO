import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'events'
const mocks = vi.hoisted(() => ({ handlers: new Map<string, any>(), query: vi.fn() }))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: any) => mocks.handlers.set(channel, handler) },
  app: { getPath: () => 'unused-test-path' },
  safeStorage: { isEncryptionAvailable: () => false }
}))
vi.mock('fs', () => ({
  default: {
    existsSync: () => true,
    readFileSync: () => JSON.stringify({ nvidia1: Buffer.from('fake-test-key').toString('base64') })
  }
}))
vi.mock('../src/main/kreo/nvidia-client', () => ({
  initNvidiaClient: vi.fn(),
  queryNvidia: mocks.query
}))
import { registerKreoMultiModel } from '../src/main/kreo/kreo-multi-model'

function sender(id: number) {
  return Object.assign(new EventEmitter(), { id, isDestroyed: () => false, send: vi.fn() })
}
describe('model streaming IPC', () => {
  beforeEach(() => {
    mocks.query.mockReset()
    registerKreoMultiModel()
  })
  it('forwards scoped chunks before the final response, respects small test output limits and cleans listeners', async () => {
    const target = sender(1)
    let finish!: () => void
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    mocks.query.mockImplementationOnce(async (_model, _system, _prompt, tokens, options) => {
      expect(tokens).toBe(128)
      options.onChunk('ONLINE')
      await gate
      return { content: 'ONLINE' }
    })
    const response = mocks.handlers.get('kreo-query-model')(
      { sender: target },
      {
        modelId: 'nvidia-minimax',
        prompt: 'ping',
        requestId: 'request-a',
        maxTokens: 128
      }
    )
    expect(target.send).toHaveBeenCalledWith('kreo-query-chunk', {
      requestId: 'request-a',
      text: 'ONLINE'
    })
    finish()
    expect((await response).success).toBe(true)
    expect(target.listenerCount('destroyed')).toBe(0)
  })

  it('cancels only requests belonging to the invoking renderer', async () => {
    const owner = sender(1)
    const other = sender(2)
    let signal!: AbortSignal
    mocks.query.mockImplementationOnce(async (_model, _system, _prompt, _tokens, options) => {
      signal = options.signal
      return new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })
      )
    })
    const response = mocks.handlers.get('kreo-query-model')(
      { sender: owner },
      {
        modelId: 'nvidia-minimax',
        prompt: 'ping',
        requestId: 'same-id'
      }
    )
    mocks.handlers.get('kreo-query-cancel')({ sender: other }, 'same-id')
    expect(signal.aborted).toBe(false)
    mocks.handlers.get('kreo-query-cancel')({ sender: owner }, 'same-id')
    expect((await response).error).toBe('cancelled')
    expect(owner.listenerCount('destroyed')).toBe(0)
  })
})
