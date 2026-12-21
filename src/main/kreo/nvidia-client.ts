/**
 * KREO NVIDIA NIM Client — Free access to enterprise AI models via NVIDIA
 * Free models: Llama 3.1 405B, Nemotron-70B, DeepSeek R1, Mistral Large, etc.
 */

import OpenAI from 'openai'
import { querySignal, PROVIDER_TIMEOUT_MS, type QueryOptions } from './query-options'

let nvidiaClient: OpenAI | null = null

export function initNvidiaClient(apiKey: string) {
  if (!apiKey) return null
  if (nvidiaClient?.apiKey === apiKey) return nvidiaClient
  nvidiaClient = new OpenAI({
    apiKey,
    timeout: PROVIDER_TIMEOUT_MS,
    maxRetries: 0,
    baseURL: 'https://integrate.api.nvidia.com/v1'
  })
  return nvidiaClient
}

export function getNvidiaClient(): OpenAI | null {
  return nvidiaClient
}

export interface NvidiaResponse {
  content: string
  model: string
  tokensUsed: number
  latencyMs: number
}

export async function queryNvidia(
  model: string,
  systemPrompt: string,
  userMessage: string,
  maxTokens: number = 2048,
  options: QueryOptions = {}
): Promise<NvidiaResponse> {
  const client = getNvidiaClient()
  if (!client) throw new Error('NVIDIA_NOT_INITIALIZED')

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

  const latencyMs = Date.now() - start

  return { content, model, tokensUsed, latencyMs }
}

// Free tier model catalog for NVIDIA NIM
export const NVIDIA_FREE_MODELS = [
  'meta/llama-3.1-405b-instruct',
  'meta/llama-3.1-70b-instruct',
  'meta/llama-3.1-8b-instruct',
  'nvidia/llama-3.1-nemotron-70b-instruct',
  'deepseek-ai/deepseek-r1',
  'mistralai/mistral-large-2-instruct',
  'microsoft/phi-3-medium-128k-instruct',
  'google/gemma-2-27b-it'
] as const
