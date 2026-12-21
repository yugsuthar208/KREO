import { app, ipcMain } from 'electron'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import registerWorkflowManager from '../src/main/workflow/workflow-manager'
import { getMacroSequence } from '../src/renderer/src/code/macro-executor'

const handlers = new Map<string, (event: unknown, request?: unknown) => unknown>()
let root: string

describe('saved workflow IPC and lookup', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'kreo-workflows-'))
    vi.spyOn(app, 'getPath').mockReturnValue(root)
    vi.mocked(ipcMain.handle).mockImplementation((channel, listener) => {
      handlers.set(channel, listener as (event: unknown, request?: unknown) => unknown)
    })
    registerWorkflowManager()
    vi.stubGlobal('window', { electron: { ipcRenderer: {
      invoke: (channel: string, payload?: unknown) => handlers.get(channel)!(null, payload)
    } } })
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    handlers.clear()
    await rm(root, { recursive: true, force: true })
  })

  function save(name: string, milliseconds = 10): unknown {
    return handlers.get('save-workflow')!(null, {
      name, description: '', edges: [],
      nodes: [{ id: 'wait', data: { tool: { name: 'WAIT' }, inputs: { milliseconds } } }]
    })
  }

  it('preserves concurrent saves, updates and deletes and runs the exact named workflow', async () => {
    await Promise.all([save('Workflow Runner', 10), save('Workflow Runner copy', 11), save('Obsolete')])
    await Promise.all([save('Workflow Runner', 12), handlers.get('delete-workflow')!(null, { name: 'Obsolete' })])
    expect(await handlers.get('load-workflows')!(null)).toMatchObject({
      success: true, workflows: [{ name: 'Workflow Runner' }, { name: 'Workflow Runner copy' }]
    })
    expect(await getMacroSequence('Workflow Runner', true)).toMatchObject({
      success: true, steps: [{ tool: 'WAIT', args: { milliseconds: 12 } }]
    })
    expect(await getMacroSequence('Workflow Runner cop', true)).toMatchObject({ success: false })
    expect(await getMacroSequence('run macro Workflow Runner')).toMatchObject({ name: 'Workflow Runner' })
  })

  it('surfaces corrupt data and preserves the original file on failed save and delete', async () => {
    const file = join(root, 'iris_workflows.json')
    await writeFile(file, '{"truncated":')
    expect(await handlers.get('load-workflows')!(null)).toMatchObject({ success: false })
    expect(await save('New')).toMatchObject({ success: false })
    expect(await handlers.get('delete-workflow')!(null, { name: 'Old' })).toMatchObject({ success: false })
    expect(await readFile(file, 'utf-8')).toBe('{"truncated":')
    expect(await getMacroSequence('New', true)).toMatchObject({ success: false })
  })
})
