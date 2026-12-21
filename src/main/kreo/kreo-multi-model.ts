/**
 * KREO Multi-Agent OS — Full Key Configuration System
 * Handles:
 *  - 4 Gemini API keys with smart rotation (prevents rate limiting)
 *  - 1 Groq key (ultra-fast Llama 3.3 70B)
 *  - 1 OpenRouter key (100+ free models)
 *  - 2 NVIDIA NIM keys with dedicated models
 *    Key 1 → MiniMax M2.7
 *    Key 2 → Qwen3 Coder 480B A35B
 */

import { ipcMain, safeStorage, app } from 'electron'
import fs from 'fs'
import { join } from 'path'
import { kreoRouter } from './model-router'
import { initOpenRouter, queryOpenRouter } from './openrouter-client'
import { initNvidiaClient, queryNvidia } from './nvidia-client'
import { initEkoahamClient, queryEkoaham } from './ekoaham-client'
import { querySignal, PROVIDER_TIMEOUT_MS, type QueryOptions } from './query-options'

// Vault path computed lazily (app must be ready before calling app.getPath)
function getVaultPath() {
  return join(app.getPath('userData'), 'kreo_secure_vault.json')
}

// ─────────────────────────────────────────────────────────
// VAULT SCHEMA
// ─────────────────────────────────────────────────────────
interface KreoVault {
  // Gemini: 4-key rotation pool
  gemini1?: string
  gemini2?: string
  gemini3?: string
  gemini4?: string
  // Groq
  groq?: string
  // OpenRouter
  openrouter?: string
  // NVIDIA key pool (each key may have a dedicated model)
  nvidia1?: string
  nvidia1Model?: string
  nvidia2?: string
  nvidia2Model?: string
  // EKOAHAM Cloud (testing Brain API option)
  ekoaham?: string
  ekoahamModel?: string
  brainProvider?: 'normal' | 'ekoaham'
}

// ─────────────────────────────────────────────────────────
// GEMINI KEY ROTATION
// ─────────────────────────────────────────────────────────
let geminiKeyIndex = 0

export function getNextGeminiKey(vault: KreoVault): string {
  const keys = [vault.gemini1, vault.gemini2, vault.gemini3, vault.gemini4]
    .map((k) => (k ? k.trim() : ''))
    .filter(Boolean) as string[]
  if (keys.length === 0) return ''
  const key = keys[geminiKeyIndex % keys.length]
  geminiKeyIndex = (geminiKeyIndex + 1) % keys.length
  return key
}

export function getAllGeminiKeys(vault: KreoVault): string[] {
  return [vault.gemini1, vault.gemini2, vault.gemini3, vault.gemini4]
    .map((k) => (k ? k.trim() : ''))
    .filter(Boolean) as string[]
}

// ─────────────────────────────────────────────────────────
// VAULT PERSISTENCE
// ─────────────────────────────────────────────────────────
function encryptVal(val: string): string {
  if (!val) return ''
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(val).toString('base64')
  }
  return Buffer.from(val).toString('base64')
}

function decryptVal(val: string): string {
  if (!val) return ''
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(val, 'base64'))
    }
    return Buffer.from(val, 'base64').toString('utf8')
  } catch {
    return ''
  }
}

function loadVault(): KreoVault {
  const KREO_VAULT_PATH = getVaultPath()
  if (!fs.existsSync(KREO_VAULT_PATH)) return {}
  try {
    const raw = JSON.parse(fs.readFileSync(KREO_VAULT_PATH, 'utf8'))
    return {
      gemini1: decryptVal(raw.gemini1 || '').trim(),
      gemini2: decryptVal(raw.gemini2 || '').trim(),
      gemini3: decryptVal(raw.gemini3 || '').trim(),
      gemini4: decryptVal(raw.gemini4 || '').trim(),
      groq: decryptVal(raw.groq || '').trim(),
      openrouter: decryptVal(raw.openrouter || '').trim(),
      nvidia1: decryptVal(raw.nvidia1 || '').trim(),
      nvidia1Model: raw.nvidia1Model || 'minimaxai/minimax-m2.7',
      nvidia2: decryptVal(raw.nvidia2 || '').trim(),
      nvidia2Model: raw.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct',
      ekoaham: decryptVal(raw.ekoaham || '').trim(),
      ekoahamModel: raw.ekoahamModel || 'claude-sonnet-5-5',
      brainProvider: raw.brainProvider === 'ekoaham' ? 'ekoaham' : 'normal'
    }
  } catch {
    return {}
  }
}

function saveVault(vault: KreoVault) {
  const KREO_VAULT_PATH = getVaultPath()
  let raw: Record<string, string> = {}
  if (fs.existsSync(KREO_VAULT_PATH)) {
    try {
      raw = JSON.parse(fs.readFileSync(KREO_VAULT_PATH, 'utf8'))
    } catch {}
  }

  raw.gemini1 = encryptVal((vault.gemini1 || '').trim())
  raw.gemini = encryptVal((vault.gemini1 || '').trim())
  raw.gemini2 = encryptVal((vault.gemini2 || '').trim())
  raw.gemini3 = encryptVal((vault.gemini3 || '').trim())
  raw.gemini4 = encryptVal((vault.gemini4 || '').trim())
  raw.groq = encryptVal((vault.groq || '').trim())
  raw.openrouter = encryptVal((vault.openrouter || '').trim())
  raw.nvidia1 = encryptVal((vault.nvidia1 || '').trim())
  raw.nvidia = encryptVal((vault.nvidia1 || '').trim())
  raw.nvidia1Model = vault.nvidia1Model || 'minimaxai/minimax-m2.7'
  raw.nvidia2 = encryptVal((vault.nvidia2 || '').trim())
  raw.nvidia2Model = vault.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct'
  raw.ekoaham = encryptVal((vault.ekoaham || '').trim())
  raw.ekoahamModel = vault.ekoahamModel || 'claude-sonnet-5-5'
  raw.brainProvider = vault.brainProvider === 'ekoaham' ? 'ekoaham' : 'normal'

  fs.writeFileSync(KREO_VAULT_PATH, JSON.stringify(raw, null, 2))
}

// ─────────────────────────────────────────────────────────
// SYSTEM PROMPT
// ─────────────────────────────────────────────────────────
const KREO_SYSTEM_PROMPT = `You are KREO, a high-performance multi-agent AI OS. Be concise, technical, and decisive. Execute tasks directly. Never say you cannot do something without attempting all available approaches first.`

// ─────────────────────────────────────────────────────────
// ROUTER SYNC
// ─────────────────────────────────────────────────────────
function syncRouter(vault: KreoVault) {
  const geminiKeys = getAllGeminiKeys(vault)
  kreoRouter.updateAvailability(
    geminiKeys[0] || '', // primary gemini
    vault.groq || '',
    vault.openrouter || '',
    vault.nvidia1 || vault.nvidia2 || '',
    vault.ekoaham || ''
  )
}

// ─────────────────────────────────────────────────────────
// NVIDIA QUERY (supports dual-key, dedicated model per key)
// ─────────────────────────────────────────────────────────
async function queryNvidiaAuto(
  vault: KreoVault,
  modelId: string,
  systemPrompt: string,
  userPrompt: string
): Promise<{ content: string; model: string; key: string }> {
  // Try key 2 first for coding models (Qwen3 Coder)
  if (modelId.includes('qwen') || modelId.includes('coder')) {
    if (vault.nvidia2) {
      initNvidiaClient(vault.nvidia2)
      const res = await queryNvidia(
        vault.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct',
        systemPrompt,
        userPrompt
      )
      return { content: res.content, model: res.model, key: 'nvidia2' }
    }
  }

  // Try key 1 (MiniMax M2.7)
  if (vault.nvidia1) {
    initNvidiaClient(vault.nvidia1)
    const res = await queryNvidia(
      vault.nvidia1Model || 'minimaxai/minimax-m2.7',
      systemPrompt,
      userPrompt
    )
    return { content: res.content, model: res.model, key: 'nvidia1' }
  }

  // Fallback to key 2
  if (vault.nvidia2) {
    initNvidiaClient(vault.nvidia2)
    const res = await queryNvidia(
      vault.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct',
      systemPrompt,
      userPrompt
    )
    return { content: res.content, model: res.model, key: 'nvidia2' }
  }

  throw new Error('NO_NVIDIA_KEY_AVAILABLE')
}

// ─────────────────────────────────────────────────────────
// GEMINI QUERY (with 4-key rotation + fallback chain)
// ─────────────────────────────────────────────────────────
async function queryGeminiWithRotation(
  vault: KreoVault,
  prompt: string,
  options: QueryOptions = {}
): Promise<string> {
  const { GoogleGenAI } = await import('@google/genai')
  const keys = getAllGeminiKeys(vault)
  if (keys.length === 0) throw new Error('NO_GEMINI_KEYS')

  let lastError: Error | null = null
  // Try each key in round-robin order until one succeeds
  for (let i = 0; i < keys.length; i++) {
    options.signal?.throwIfAborted()
    const key = keys[(geminiKeyIndex + i) % keys.length]
    try {
      const genai = new GoogleGenAI({ apiKey: key })
      const result = await genai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: { abortSignal: querySignal(options, 2048), httpOptions: { timeout: PROVIDER_TIMEOUT_MS } }
      })
      geminiKeyIndex = (geminiKeyIndex + i + 1) % keys.length // advance rotation
      return result.text || ''
    } catch (e: any) {
      lastError = e
      // Rate limit or quota → try next key
      if (e?.status === 429 || e?.message?.includes('quota') || e?.message?.includes('rate')) {
        continue
      }
      throw e // Non-rate-limit error: rethrow immediately
    }
  }
  throw lastError || new Error('ALL_GEMINI_KEYS_EXHAUSTED')
}

export function isEkoahamBrainActive(): boolean {
  const vault = loadVault()
  return vault.brainProvider === 'ekoaham' && !!vault.ekoaham
}

export async function streamEkoahamBrain(
  systemPrompt: string,
  userPrompt: string,
  onChunk?: (text: string) => void,
  maxTokens: number = 4096,
  options: QueryOptions = {}
): Promise<{ content: string; model: string; latencyMs: number }> {
  const vault = loadVault()
  if (!vault.ekoaham) throw new Error('NO_EKOAHAM_KEY_CONFIGURED')
  initEkoahamClient(vault.ekoaham)
  const targetModel = vault.ekoahamModel || 'claude-sonnet-5-5'
  const res = await queryEkoaham(targetModel, systemPrompt, userPrompt, maxTokens, {
    ...options,
    onChunk
  })
  return { content: res.content, model: `${res.model} (EKOAHAM)`, latencyMs: res.latencyMs }
}

// ─────────────────────────────────────────────────────────
// IPC HANDLER REGISTRATION
// ─────────────────────────────────────────────────────────
export function registerKreoMultiModel() {
  const requests = new Map<string, AbortController>()
  ipcMain.handle('kreo-query-cancel', (event, requestId: string) => {
    requests.get(`${event.sender.id}:${requestId}`)?.abort()
    return true
  })
  // ── Save all keys ────────────────────────────────────────
  ipcMain.handle('kreo-save-keys', async (_, keys: any) => {
    try {
      const vault = loadVault()
      
      const mappedKeys: Partial<KreoVault> = {}
      if (keys.gemini !== undefined) mappedKeys.gemini1 = typeof keys.gemini === 'string' ? keys.gemini.trim() : keys.gemini
      if (keys.groq !== undefined) mappedKeys.groq = typeof keys.groq === 'string' ? keys.groq.trim() : keys.groq
      if (keys.openrouter !== undefined) mappedKeys.openrouter = typeof keys.openrouter === 'string' ? keys.openrouter.trim() : keys.openrouter
      if (keys.nvidia !== undefined) mappedKeys.nvidia1 = typeof keys.nvidia === 'string' ? keys.nvidia.trim() : keys.nvidia
      if (keys.ekoaham !== undefined) mappedKeys.ekoaham = typeof keys.ekoaham === 'string' ? keys.ekoaham.trim() : keys.ekoaham
      if (keys.brainProvider !== undefined) mappedKeys.brainProvider = keys.brainProvider === 'ekoaham' ? 'ekoaham' : 'normal'
      
      for (const k of Object.keys(keys)) {
        if (k !== 'gemini' && k !== 'nvidia' && k !== 'brainProvider') {
          const val = keys[k]
          mappedKeys[k as keyof KreoVault] = typeof val === 'string' ? val.trim() : val
        }
      }

      const updated = { ...vault, ...mappedKeys }
      saveVault(updated)
      if (updated.ekoaham) initEkoahamClient(updated.ekoaham)
      syncRouter(updated)
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.handle('kreo-set-brain-provider', async (_, provider: 'normal' | 'ekoaham') => {
    try {
      const vault = loadVault()
      const brainProvider: 'normal' | 'ekoaham' = provider === 'ekoaham' ? 'ekoaham' : 'normal'
      const updated: KreoVault = { ...vault, brainProvider }
      saveVault(updated)
      return { success: true, brainProvider }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  // ── Get all keys (masked for security) ──────────────────
  ipcMain.handle('kreo-get-keys', async () => {
    const vault = loadVault()
    const mask = (k?: string) => (k ? `${k.slice(0, 8)}...${k.slice(-4)}` : '')
    return {
      gemini1: mask(vault.gemini1),
      gemini2: mask(vault.gemini2),
      gemini3: mask(vault.gemini3),
      gemini4: mask(vault.gemini4),
      groq: mask(vault.groq),
      openrouter: mask(vault.openrouter),
      nvidia1: mask(vault.nvidia1),
      nvidia1Model: vault.nvidia1Model,
      nvidia2: mask(vault.nvidia2),
      nvidia2Model: vault.nvidia2Model,
      ekoaham: mask(vault.ekoaham),
      ekoahamModel: vault.ekoahamModel || 'claude-sonnet-5-5',
      brainProvider: vault.brainProvider === 'ekoaham' ? 'ekoaham' : 'normal',
      geminiKeyCount: getAllGeminiKeys(vault).length
    }
  })

  // ── Model router status ─────────────────────────────────
  ipcMain.handle('kreo-model-status', async () => {
    const vault = loadVault()
    const geminiKeys = getAllGeminiKeys(vault)
    const status = kreoRouter.getModelStatus()
    return {
      ...status,
      geminiKeys: geminiKeys.length,
      hasGroq: !!vault.groq,
      hasOpenRouter: !!vault.openrouter,
      hasNvidia1: !!vault.nvidia1,
      hasNvidia2: !!vault.nvidia2,
      nvidia1Model: vault.nvidia1Model,
      nvidia2Model: vault.nvidia2Model,
      hasEkoaham: !!vault.ekoaham,
      ekoahamModel: vault.ekoahamModel || 'claude-sonnet-5-5',
      brainProvider: vault.brainProvider === 'ekoaham' ? 'ekoaham' : 'normal'
    }
  })

  // ── Full model list ─────────────────────────────────────
  ipcMain.handle('kreo-model-list', async () => {
    const vault = loadVault()
    const baseModels = kreoRouter.getAvailableModels()
    const modelMap = new Map<string, any>()
    for (const m of baseModels) {
      modelMap.set(m.id, { ...m })
    }
    if (vault.nvidia1) {
      modelMap.set('nvidia-minimax', {
        id: 'nvidia-minimax',
        name: 'MiniMax M2.7 (NVIDIA Key 1)',
        provider: 'nvidia',
        model: vault.nvidia1Model || 'minimaxai/minimax-m2.7',
        strengths: ['creative', 'general', 'reasoning'],
        isAvailable: true,
        avgLatencyMs: 900,
        maxTokens: 8192
      })
    }
    if (vault.nvidia2) {
      modelMap.set('nvidia-qwen3-coder', {
        id: 'nvidia-qwen3-coder',
        name: 'Qwen3 Coder 480B (NVIDIA Key 2)',
        provider: 'nvidia',
        model: vault.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct',
        strengths: ['coding', 'math', 'reasoning'],
        isAvailable: true,
        avgLatencyMs: 1200,
        maxTokens: 4096
      })
    }
    return Array.from(modelMap.values())
  })

  // ── Query auto-routed (best model for task) ─────────────
  ipcMain.handle(
    'kreo-query-auto',
    async (_, { prompt, taskType = 'general' }: { prompt: string; taskType: string }) => {
      const vault = loadVault()
      const startTime = Date.now()
      const options: QueryOptions = { signal: AbortSignal.timeout(taskType === 'creative' || taskType === 'coding' ? 120_000 : 60_000) }

      // Priority: Coding → Qwen3 → DeepSeek/Groq → Gemini
      //           General → Groq → Gemini → OpenRouter
      //           Creative → MiniMax → Gemini → OpenRouter
      const isCoding = taskType === 'coding' || prompt.toLowerCase().includes('code')
      const isCreative = taskType === 'creative'

      const tryProviders = async (): Promise<{ content: string; model: string }> => {
        if (vault.brainProvider === 'ekoaham') {
          if (!vault.ekoaham) throw new Error('NO_EKOAHAM_KEY_CONFIGURED')
          initEkoahamClient(vault.ekoaham)
          const targetModel = vault.ekoahamModel || 'claude-sonnet-5-5'
          const res = await queryEkoaham(
            targetModel,
            KREO_SYSTEM_PROMPT,
            prompt,
            isCoding || isCreative ? 4096 : 2048,
            options
          )
          if (res.content) return { content: res.content, model: `${res.model} (EKOAHAM)` }
          throw new Error('EMPTY_EKOAHAM_RESPONSE')
        }

        const errors: string[] = []

        // === CODING PATH ===
        if (isCoding) {
          // 1. Qwen3 Coder 480B (NVIDIA key 2)
          if (vault.nvidia2) {
            try {
              initNvidiaClient(vault.nvidia2)
              const res = await queryNvidia(
                vault.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct',
                KREO_SYSTEM_PROMPT, prompt, 4096, options
              )
              if (res.content) return { content: res.content, model: 'Qwen3 Coder 480B (NVIDIA)' }
            } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`Qwen3: ${e.message}`) }
          }
          // 2. DeepSeek via OpenRouter
          if (vault.openrouter) {
            try {
              initOpenRouter(vault.openrouter)
              const res = await queryOpenRouter(
                'deepseek/deepseek-chat-v3-0324:free', KREO_SYSTEM_PROMPT, prompt, 2048, options
              )
              if (res.content) return { content: res.content, model: 'DeepSeek V3 (OpenRouter)' }
            } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`DeepSeek: ${e.message}`) }
          }
        }

        // === CREATIVE PATH ===
        if (isCreative && vault.nvidia1) {
          try {
            initNvidiaClient(vault.nvidia1)
            const res = await queryNvidia(
              vault.nvidia1Model || 'minimaxai/minimax-m2.7',
              KREO_SYSTEM_PROMPT, prompt, 8192, options
            )
            if (res.content) return { content: res.content, model: 'MiniMax M2.7 (NVIDIA)' }
          } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`MiniMax: ${e.message}`) }
        }

        // === GENERAL PATH (Groq first - fastest) ===
        // 3. Groq Llama 3.3
        if (vault.groq) {
          try {
            const { Groq } = await import('groq-sdk')
            const groq = new Groq({ apiKey: vault.groq, timeout: PROVIDER_TIMEOUT_MS, maxRetries: 0 })
            const completion = await groq.chat.completions.create({
              model: 'llama-3.3-70b-versatile',
              messages: [
                { role: 'system', content: KREO_SYSTEM_PROMPT },
                { role: 'user', content: prompt }
              ],
              max_tokens: 2048
            }, { signal: querySignal(options, 2048) })
            const content = completion.choices[0]?.message?.content || ''
            if (content) return { content, model: 'Llama 3.3 70B (Groq)' }
          } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`Groq: ${e.message}`) }
        }

        // 4. Gemini (4-key rotation)
        const geminiKeys = getAllGeminiKeys(vault)
        if (geminiKeys.length > 0) {
          try {
            const content = await queryGeminiWithRotation(vault, prompt, options)
            if (content) return { content, model: `Gemini 2.5 Flash (${geminiKeys.length}-key pool)` }
          } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`Gemini: ${e.message}`) }
        }

        // 5. OpenRouter (free tier fallback)
        if (vault.openrouter) {
          try {
            initOpenRouter(vault.openrouter)
            const res = await queryOpenRouter(
              'meta-llama/llama-3.1-405b-instruct:free', KREO_SYSTEM_PROMPT, prompt, 2048, options
            )
            if (res.content) return { content: res.content, model: 'Llama 405B (OpenRouter)' }
          } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`OpenRouter: ${e.message}`) }
        }

        // 6. MiniMax as last fallback
        if (vault.nvidia1 && !isCreative) {
          try {
            initNvidiaClient(vault.nvidia1)
            const res = await queryNvidia(
              vault.nvidia1Model || 'minimaxai/minimax-m2.7',
              KREO_SYSTEM_PROMPT, prompt, 8192, options
            )
            if (res.content) return { content: res.content, model: 'MiniMax M2.7 (NVIDIA)' }
          } catch (e: any) { options.signal?.throwIfAborted(); errors.push(`MiniMax: ${e.message}`) }
        }

        throw new Error(`ALL_MODELS_FAILED: ${errors.join(' | ')}`)
      }

      try {
        const result = await tryProviders()
        return {
          success: true,
          content: result.content,
          model: result.model,
          latencyMs: Date.now() - startTime
        }
      } catch (e: any) {
        return { success: false, error: e.message }
      }
    }
  )

  // ── Query specific model by ID ──────────────────────────
  ipcMain.handle(
    'kreo-query-model',
    async (event, { modelId, prompt, requestId, maxTokens: requestedTokens }: { modelId: string; prompt: string; requestId?: string; maxTokens?: number }) => {
      const vault = loadVault()
      const start = Date.now()
      const controller = new AbortController()
      const requestKey = typeof requestId === 'string' && requestId.length <= 128
        ? `${event.sender.id}:${requestId}` : null
      if (requestKey) {
        requests.get(requestKey)?.abort()
        requests.set(requestKey, controller)
      }
      const cancel = () => controller.abort()
      event.sender.once('destroyed', cancel)
      const options: QueryOptions = {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]),
        onChunk: (text) => {
          if (requestKey && !controller.signal.aborted && !event.sender.isDestroyed()) event.sender.send('kreo-query-chunk', { requestId, text })
        }
      }
      const tokenLimit = (fallback: number) => typeof requestedTokens === 'number' && Number.isFinite(requestedTokens)
        ? Math.max(1, Math.min(fallback, Math.floor(requestedTokens))) : fallback

      try {
        // 1. Gemini Models
        if (modelId.startsWith('gemini-') || modelId === 'gemini') {
          const keys = getAllGeminiKeys(vault)
          if (keys.length === 0) {
            return { success: false, error: 'NO_GEMINI_KEY_CONFIGURED' }
          }
          const { GoogleGenAI } = await import('@google/genai')
          const key = getNextGeminiKey(vault)
          const genai = new GoogleGenAI({ apiKey: key })
          const models = kreoRouter.getAvailableModels()
          const m = models.find((x) => x.id === modelId)
          const targetModel = m?.model || (modelId === 'gemini-pro' ? 'gemini-2.0-flash' : 'gemini-2.5-flash')
          const stream = await genai.models.generateContentStream({
            model: targetModel,
            contents: prompt,
            config: { maxOutputTokens: tokenLimit(2048), abortSignal: querySignal(options, 2048), httpOptions: { timeout: PROVIDER_TIMEOUT_MS } }
          })
          let content = ''
          for await (const chunk of stream) {
            const text = chunk.text || ''
            content += text
            if (text) options.onChunk?.(text)
          }
          return {
            success: true,
            content,
            model: m?.name || targetModel,
            latencyMs: Date.now() - start
          }
        }

        // 2. NVIDIA NIM Models
        if (modelId.startsWith('nvidia-')) {
          if (!vault.nvidia1 && !vault.nvidia2) {
            return { success: false, error: 'NO_NVIDIA_KEY_CONFIGURED' }
          }
          let key = vault.nvidia1 || vault.nvidia2!
          let targetModel = 'meta/llama-3.1-405b-instruct'
          let maxTokens = 2048

          if (modelId === 'nvidia-minimax') {
            key = vault.nvidia1 || vault.nvidia2!
            targetModel = vault.nvidia1Model || 'minimaxai/minimax-m2.7'
            maxTokens = 8192
          } else if (modelId === 'nvidia-qwen3-coder') {
            key = vault.nvidia2 || vault.nvidia1!
            targetModel = vault.nvidia2Model || 'qwen/qwen3-coder-480b-a35b-instruct'
            maxTokens = 4096
          } else {
            const models = kreoRouter.getAvailableModels()
            const m = models.find((x) => x.id === modelId)
            if (m) targetModel = m.model
          }

          initNvidiaClient(key)
          const models = kreoRouter.getAvailableModels()
          const m = models.find((x) => x.id === modelId)
          const res = await queryNvidia(targetModel, KREO_SYSTEM_PROMPT, prompt, tokenLimit(maxTokens), options)
          return {
            success: true,
            content: res.content,
            model: m?.name || targetModel,
            latencyMs: Date.now() - start
          }
        }

        // 3. OpenRouter Models
        if (modelId.startsWith('or-') && vault.openrouter) {
          initOpenRouter(vault.openrouter)
          const models = kreoRouter.getAvailableModels()
          const m = models.find((x) => x.id === modelId)
          if (m) {
            const res = await queryOpenRouter(m.model, KREO_SYSTEM_PROMPT, prompt, tokenLimit(2048), options)
            return { success: true, content: res.content, model: m.name, latencyMs: Date.now() - start }
          }
        }

        // 4. Groq Models
        if (modelId.startsWith('groq-') && vault.groq) {
          const { Groq } = await import('groq-sdk')
          const groq = new Groq({ apiKey: vault.groq, timeout: PROVIDER_TIMEOUT_MS, maxRetries: 0 })
          const models = kreoRouter.getAvailableModels()
          const m = models.find((x) => x.id === modelId)
          const targetModel = m?.model || 'llama-3.3-70b-versatile'
          const completion = await groq.chat.completions.create({
            model: targetModel,
            messages: [{ role: 'user', content: prompt }],
            max_tokens: tokenLimit(2048),
            stream: true
          }, { signal: querySignal(options, 2048) })
          let content = ''
          for await (const chunk of completion) {
            const text = chunk.choices[0]?.delta?.content || ''
            content += text
            if (text) options.onChunk?.(text)
          }
          return {
            success: true,
            content,
            model: m?.name || 'Groq',
            latencyMs: Date.now() - start
          }
        }

        // 5. EKOAHAM Cloud Models
        if (modelId.startsWith('ekoaham-') && vault.ekoaham) {
          initEkoahamClient(vault.ekoaham)
          const models = kreoRouter.getAvailableModels()
          const m = models.find((x) => x.id === modelId)
          const targetModel = m?.model || modelId.replace(/^ekoaham-/, '')
          const res = await queryEkoaham(targetModel, KREO_SYSTEM_PROMPT, prompt, tokenLimit(2048), options)
          return { success: true, content: res.content, model: m?.name || targetModel, latencyMs: Date.now() - start }
        }

        return { success: false, error: 'MODEL_NOT_AVAILABLE_OR_NO_KEY' }
      } catch (e: any) {
        return { success: false, error: e.message }
      } finally {
        event.sender.removeListener('destroyed', cancel)
        if (requestKey && requests.get(requestKey) === controller) requests.delete(requestKey)
      }
    }
  )

  // ── Get next Gemini key from rotation pool (for voice AI) ─
  ipcMain.handle('kreo-get-secure-gemini-key', async () => {
    const vault = loadVault()
    const key = getNextGeminiKey(vault)
    const keys = getAllGeminiKeys(vault)
    if (!key) return { key: null, total: 0 }
    return {
      key,
      total: keys.length,
      index: geminiKeyIndex
    }
  })

  // ── Gemini key rotation info ────────────────────────────
  ipcMain.handle('kreo-gemini-rotation', async () => {
    const vault = loadVault()
    const keys = getAllGeminiKeys(vault)
    return {
      totalKeys: keys.length,
      currentIndex: geminiKeyIndex,
      nextKey: geminiKeyIndex % keys.length
    }
  })

  // ── Initialize all clients on app start ────────────────
  const vault = loadVault()
  if (vault.openrouter) initOpenRouter(vault.openrouter)
  if (vault.nvidia1) initNvidiaClient(vault.nvidia1)
  else if (vault.nvidia2) initNvidiaClient(vault.nvidia2)
  if (vault.ekoaham) initEkoahamClient(vault.ekoaham)
  syncRouter(vault)
}
