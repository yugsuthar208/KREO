/**
 * KREO OpenRouter Client — Access to 100+ free AI models via OpenRouter
 * Free models: DeepSeek V3, Llama 3.1, Mistral 7B, Gemma 2, Qwen, etc.
 */

import OpenAI from 'openai'
import { querySignal, PROVIDER_TIMEOUT_MS, type QueryOptions } from './query-options'

let openrouterClient: OpenAI | null = null

export function initOpenRouter(apiKey: string) {
  if (!apiKey) return null
  if (openrouterClient?.apiKey === apiKey) return openrouterClient
  openrouterClient = new OpenAI({
    apiKey,
    timeout: PROVIDER_TIMEOUT_MS,
    maxRetries: 0,
    baseURL: 'https://openrouter.ai/api/v1',
    defaultHeaders: {
      'HTTP-Referer': 'https://kreo.ai',
      'X-Title': 'KREO Multi-Agent OS'
    }
  })
  return openrouterClient
}

export function getOpenRouterClient(): OpenAI | null {
  return openrouterClient
}

export interface OpenRouterResponse {
  content: string
  model: string
  tokensUsed: number
  latencyMs: number
}

export async function queryOpenRouter(
  model: string,
  systemPrompt: string,
  userMessage: string,
  maxTokens: number = 2048,
  options: QueryOptions = {}
): Promise<OpenRouterResponse> {
  const client = getOpenRouterClient()
  if (!client) throw new Error('OPENROUTER_NOT_INITIALIZED')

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
      stream: true,
      stream_options: { include_usage: true }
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

// Free model catalog for OpenRouter
export const OPENROUTER_FREE_MODELS = [
  'deepseek/deepseek-chat-v3-0324:free',
  'meta-llama/llama-3.1-405b-instruct:free',
  'meta-llama/llama-3.1-8b-instruct:free',
  'mistralai/mistral-7b-instruct:free',
  'google/gemma-2-9b-it:free',
  'qwen/qwen2.5-vl-3b-instruct:free',
  'microsoft/phi-3-medium-128k-instruct:free',
  'nousresearch/hermes-3-llama-3.1-405b:free'
] as const
