import { it, expect, vi } from 'vitest'
import type { IpcMain } from 'electron'
const mocked = vi.hoisted(() => ({ exec: vi.fn() }))
vi.mock('child_process', () => ({ exec: mocked.exec }))
vi.mock('os', () => ({ default: { platform: () => 'win32' } }))
import register from '../src/main/logic/file-launcher'

it('shares simultaneous scans, caches empty results and refreshes after expiration', async () => {
  let handler!: () => Promise<string[]>
  register({ removeHandler: vi.fn(), handle: (_channel, callback) => { handler = callback as typeof handler } } as unknown as IpcMain)
  const first = handler()
  const second = handler()
  expect(mocked.exec).toHaveBeenCalledOnce()
  expect(mocked.exec.mock.calls[0][1]).toEqual({ timeout: 4000, windowsHide: true })
  mocked.exec.mock.calls[0][2](null, '')
  expect(await first).toEqual([])
  expect(await second).toEqual([])
  expect(await handler()).toEqual([])
  expect(mocked.exec).toHaveBeenCalledOnce()
  const later = Date.now() + 3000
  const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
  try {
    const refresh = handler()
    expect(mocked.exec).toHaveBeenCalledTimes(2)
    mocked.exec.mock.calls[1][2](null, 'notepad\r\nchrome\r\nnotepad')
    expect(await refresh).toEqual(['notepad', 'chrome'])
  } finally { clock.mockRestore() }
})
