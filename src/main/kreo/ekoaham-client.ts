/**
 * KREO EKOAHAM Client — OpenAI-compatible client for EKOAHAM Cloud (https://ekoaham.com/v1)
 */

import OpenAI from 'openai'
import { querySignal, PROVIDER_TIMEOUT_MS, type QueryOptions } from './query-options'

let ekoahamClient: OpenAI | null = null

export const EKOAHAM_BASE_URL = 'https://ekoaham.com/v1'

export const EKOAHAM_MODELS = [
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
  'claude-opus-5-5',
  'claude-sonnet-4-6',
  'claude-opus-4-6',
  'claude-fable-5-2',
  'gpt-6-luna'
] as const

export function initEkoahamClient(apiKey: string): OpenAI | null {
  if (!apiKey) return null
  if (ekoahamClient?.apiKey === apiKey) return ekoahamClient
  ekoahamClient = new OpenAI({
    apiKey,
    timeout: PROVIDER_TIMEOUT_MS,
    maxRetries: 0,
    baseURL: EKOAHAM_BASE_URL
  })
  return ekoahamClient
}

export function getEkoahamClient(): OpenAI | null {
  return ekoahamClient
}

export interface EkoahamResponse {
  content: string
  model: string
  tokensUsed: number
  latencyMs: number
}

export async function queryEkoaham(
  model: string,
  systemPrompt: string,
  userMessage: string,
  maxTokens: number = 2048,
  options: QueryOptions = {}
): Promise<EkoahamResponse> {
  const client = getEkoahamClient()
  if (!client) throw new Error('EKOAHAM_NOT_INITIALIZED')

  const start = Date.now()

  const stream = await client.chat.completions.create(
    {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
      ],
      max_tokens: maxTokens,
      temperature: 0.7,
      stream: true
    },
    {
      signal: querySignal(options, maxTokens),
      timeout: maxTokens > 4096 ? 90_000 : PROVIDER_TIMEOUT_MS
    }
  )

  let content = ''
  let tokensUsed = 0
  for await (const chunk of stream) {
    const text = chunk.choices[0]?.delta?.content || ''
    content += text
    if (text) options.onChunk?.(text)
    tokensUsed = chunk.usage?.total_tokens ?? tokensUsed
  }

  return {
    content,
    model,
    tokensUsed,
    latencyMs: Date.now() - start
  }
}
