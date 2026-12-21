import { describe, expect, it, vi } from 'vitest'
import { exec } from 'child_process'
import { openInDefaultChrome } from '../src/main/core/browser/DefaultChromeLauncher'

vi.mock('child_process', async importOriginal => {
  const original = await importOriginal<typeof import('child_process')>()
  return { ...original, exec: vi.fn((_command: string, callback: Function) => { callback(null); return {} }),
    spawn: vi.fn(() => { throw new Error('Fixture launch unavailable') }) }
})

describe('structured browser launch', () => {
  it('never interpolates an untrusted URL into a shell command', async () => {
    await openInDefaultChrome('https://example.com/" & echo fixture & "')
    expect(exec).not.toHaveBeenCalled()
  })

  it('rejects non-web protocols before dispatch', async () => {
    expect(await openInDefaultChrome('file:///fixture')).toBe(false)
  })
})
