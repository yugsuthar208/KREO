import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { ipcMain } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

const mock = vi.hoisted(() => ({ create: vi.fn(), configurations: [] as any[] }))

vi.mock('electron', async () => {
  const actual = await vi.importActual<any>('electron').catch(() => ({}))
  return {
    ...actual,
    ipcMain: { handle: vi.fn(), on: vi.fn() },
    app: { getPath: (name: string) => path.join(__dirname, '..', 'mock_data', `${name}_ekoaham_test`) },
    safeStorage: {
      isEncryptionAvailable: () => false,
      encryptString: (s: string) => Buffer.from(s, 'utf8'),
      decryptString: (b: Buffer) => b.toString('utf8')
    }
  }
})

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

import { initEkoahamClient, queryEkoaham, EKOAHAM_BASE_URL } from '../src/main/kreo/ekoaham-client'
import { kreoRouter } from '../src/main/kreo/model-router'
import { registerKreoMultiModel } from '../src/main/kreo/kreo-multi-model'

describe('EKOAHAM Brain API provider option', () => {
  const handlers = new Map<string, (...args: any[]) => any>()

  beforeEach(() => {
    vi.clearAllMocks()
    handlers.clear()
    fs.mkdirSync(path.join(__dirname, '..', 'mock_data', 'userData_ekoaham_test'), { recursive: true })
    vi.spyOn(ipcMain, 'handle').mockImplementation((channel: string, handler: (...args: any[]) => any) => {
      handlers.set(channel, handler)
      return ipcMain as any
    })
    registerKreoMultiModel()
  })

  afterAll(() => {
    fs.rmSync(path.join(__dirname, '..', 'mock_data', 'userData_ekoaham_test'), { recursive: true, force: true })
  })

  it('initializes EKOAHAM OpenAI-compatible client, reuses matching key, and streams chunks', async () => {
    const client = initEkoahamClient('sk-test-ekoaham-1234')
    expect(client).not.toBeNull()
    expect(initEkoahamClient('sk-test-ekoaham-1234')).toBe(client)
    expect(mock.configurations.at(-1).baseURL).toBe(EKOAHAM_BASE_URL)
    expect(mock.configurations.at(-1).maxRetries).toBe(0)

    mock.create.mockResolvedValueOnce(
      (async function* () {
        yield { choices: [{ delta: { content: 'EKO_' } }] }
        yield { choices: [{ delta: { content: 'READY' } }], usage: { total_tokens: 9 } }
      })()
    )

    const chunks: string[] = []
    const res = await queryEkoaham('claude-sonnet-5-5', 'sys', 'hello', 2048, {
      onChunk: (t) => chunks.push(t)
    })
    expect(chunks).toEqual(['EKO_', 'READY'])
    expect(res.content).toBe('EKO_READY')
    expect(res.model).toBe('claude-sonnet-5-5')
  })

  it('exposes EKOAHAM models in kreoRouter only when an EKOAHAM key is present', () => {
    kreoRouter.updateAvailability('', '', '', '', '')
    expect(kreoRouter.getAvailableModels().some((m) => m.provider === 'ekoaham')).toBe(false)

    kreoRouter.updateAvailability('', '', '', '', 'sk-test-ekoaham-1234')
    const ekoModels = kreoRouter.getAvailableModels().filter((m) => m.provider === 'ekoaham')
    expect(ekoModels.length).toBeGreaterThan(0)
    expect(ekoModels.some((m) => m.id === 'ekoaham-claude-sonnet-5-5')).toBe(true)
  })

  it('toggles Brain API between normal and ekoaham modes and routes kreo-query-auto accordingly', async () => {
    const saveKeys = handlers.get('kreo-save-keys')!
    const getKeys = handlers.get('kreo-get-keys')!
    const setBrain = handlers.get('kreo-set-brain-provider')!
    const queryAuto = handlers.get('kreo-query-auto')!
    const modelStatus = handlers.get('kreo-model-status')!

    // Switch to EKOAHAM mode without key -> fails clearly
    await saveKeys({}, { ekoaham: '', brainProvider: 'ekoaham', ekoahamModel: 'claude-haiku-5-5' })
    const noKeyRes = await queryAuto({}, { prompt: 'ping', taskType: 'general' })
    expect(noKeyRes.success).toBe(false)
    expect(noKeyRes.error).toContain('NO_EKOAHAM_KEY_CONFIGURED')

    // Save EKOAHAM key -> masked in getKeys, active in status, routes kreo-query-auto to EKOAHAM
    const saveRes = await saveKeys({}, { ekoaham: 'sk-test-ekoaham-9999', ekoahamModel: 'claude-haiku-5-5', brainProvider: 'ekoaham' })
    expect(saveRes).toEqual({ success: true })
    const keys = await getKeys({})
    expect(keys.brainProvider).toBe('ekoaham')
    expect(keys.ekoahamModel).toBe('claude-haiku-5-5')
    expect(keys.ekoaham).toBe('sk-test-...9999')

    const status = await modelStatus({})
    expect(status.hasEkoaham).toBe(true)
    expect(status.brainProvider).toBe('ekoaham')

    mock.create.mockResolvedValueOnce(
      (async function* () {
        yield { choices: [{ delta: { content: 'BRAIN_EKOAHAM_OK' } }] }
      })()
    )
    const ekoRes = await queryAuto({}, { prompt: 'ping', taskType: 'general' })
    expect(ekoRes.success).toBe(true)
    expect(ekoRes.content).toBe('BRAIN_EKOAHAM_OK')
    expect(ekoRes.model).toBe('claude-haiku-5-5 (EKOAHAM)')

    // Toggle back to normal mode -> does not call EKOAHAM
    await setBrain({}, 'normal')
    const keysNormal = await getKeys({})
    expect(keysNormal.brainProvider).toBe('normal')
  })
})
