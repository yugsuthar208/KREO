import { describe, it, expect, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import type { App, IpcMain } from 'electron'
import register from '../src/main/logic/kreo-memory-save'

describe('chat persistence', () => {
  it('serializes simultaneous writes, caps history, and preserves restart history', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'kreo-chat-'))
    const handlers = new Map<string, (...args: any[]) => Promise<any>>()
    const ipcMain = {
      removeHandler: vi.fn(),
      handle: (channel: string, handler: any) => handlers.set(channel, handler)
    } as unknown as IpcMain
    const on = vi.fn()
    const quit = vi.fn()
    const app = { getPath: () => directory, on, quit } as unknown as App
    try {
      register({ ipcMain, app })
      const responses = await Promise.all(
        Array.from({ length: 25 }, (_, i) =>
          handlers.get('add-message')!(
            {},
            {
              role: i % 2 ? 'kreo' : 'user',
              parts: [{ text: `message ${i}` }]
            }
          )
        )
      )
      expect(responses.every(Boolean)).toBe(true)
      const disk = JSON.parse(await readFile(join(directory, 'Chat', 'kreo_memory.json'), 'utf8'))
      expect(disk).toHaveLength(20)
      expect(disk[0].content).toBe('message 5')
      expect(disk[19].content).toBe('message 24')
      expect(await handlers.get('add-message')!({}, { role: 'user', parts: [] })).toBe(false)
      register({ ipcMain, app })
      const history = await handlers.get('get-history')!()
      expect(history).toHaveLength(20)
      expect(history[0]).toEqual({ role: 'model', parts: [{ text: 'message 5' }] })
      const closingWrite = handlers.get('add-message')!(
        {},
        { role: 'user', parts: [{ text: 'last message' }] }
      )
      await handlers.get('get-history')!()
      const event = { preventDefault: vi.fn() }
      on.mock.calls.at(-1)![1](event)
      expect(event.preventDefault).toHaveBeenCalledOnce()
      await closingWrite
      await vi.waitFor(() => expect(quit).toHaveBeenCalledOnce())
      const finalDisk = JSON.parse(
        await readFile(join(directory, 'Chat', 'kreo_memory.json'), 'utf8')
      )
      expect(finalDisk.at(-1).content).toBe('last message')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
