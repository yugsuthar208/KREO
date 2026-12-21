import { describe, it, expect, vi } from 'vitest'
import { FinalizedVoiceDispatcher } from '../src/renderer/src/services/FinalizedVoiceDispatcher'

describe('finalized voice dispatch', () => {
  it('does not run a partial command prefix and preserves the complete dictated text', async () => {
    const invoke = vi.fn(async (channel: string) =>
      channel === 'fast-path-claim-check' ? { claimed: true } : { handled: true, success: true }
    )
    const dispatcher = new FinalizedVoiceDispatcher(invoke, vi.fn())
    await dispatcher.dispatch('open Notepad', 'u', 'c', false)
    expect(invoke).not.toHaveBeenCalled()
    const query = 'open Notepad and type Hello, world!'
    await dispatcher.dispatch(query, 'u', 'c', true)
    expect(invoke).toHaveBeenCalledWith('execution-route-and-run', {
      query,
      utteranceId: 'u',
      commandId: 'c'
    })
  })

  it('shares simultaneous transcription/turn-complete events and caches completion', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const invoke = vi.fn(async (channel: string) => {
      if (channel === 'fast-path-claim-check') return { claimed: true }
      await gate
      return { handled: true, success: true, message: 'Opened' }
    })
    const claimed = vi.fn()
    const dispatcher = new FinalizedVoiceDispatcher(invoke, claimed)
    const first = dispatcher.dispatch('open Notepad', 'u', 'c', true)
    const second = dispatcher.dispatch('open Notepad', 'u', 'c', true)
    expect(first).toBe(second)
    await Promise.resolve()
    expect(claimed).toHaveBeenCalledTimes(1)
    release()
    await first
    await dispatcher.dispatch('open Notepad', 'u', 'c', true)
    expect(invoke).toHaveBeenCalledTimes(2)
  })

  it('does not start a disconnected session action even when an ID is reused', async () => {
    let release!: (value: unknown) => void
    const invoke = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve
          })
      )
      .mockResolvedValue({ claimed: false })
    const dispatcher = new FinalizedVoiceDispatcher(invoke, vi.fn())
    const old = dispatcher.dispatch('open Notepad', 'u', 'c', true)
    dispatcher.reset()
    await dispatcher.dispatch('new command', 'u', 'new-c', true)
    release({ claimed: true })
    expect(await old).toEqual({ claimed: false })
    expect(invoke.mock.calls.some(([channel]) => channel === 'execution-route-and-run')).toBe(false)
  })

  it('reports execution failures once and leaves unclaimed conversation to Gemini', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ claimed: false })
      .mockResolvedValueOnce({ claimed: true })
      .mockRejectedValueOnce(new Error('target missing'))
    const dispatcher = new FinalizedVoiceDispatcher(invoke, vi.fn())
    expect(await dispatcher.dispatch('hello', 'u1', 'c1', true)).toEqual({ claimed: false })
    const result = await dispatcher.dispatch('open missing', 'u2', 'c2', true)
    expect(result.result?.success).toBe(false)
    expect(result.result?.error).toBe('target missing')
  })
})
