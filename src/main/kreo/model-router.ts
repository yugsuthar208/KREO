/**
 * KREO Model Router — Intelligent free-model routing engine
 * Supports: Gemini, Groq, OpenRouter (free tier), NVIDIA NIM (free)
 */

export interface ModelConfig {
  id: string
  name: string
  provider: 'gemini' | 'groq' | 'openrouter' | 'nvidia' | 'ekoaham'
  model: string
  baseURL?: string
  strengths: string[]
  isAvailable: boolean
  avgLatencyMs: number
  maxTokens: number
}

export interface RoutingContext {
  taskType: 'coding' | 'reasoning' | 'speed' | 'creative' | 'analysis' | 'general'
  urgency: 'low' | 'normal' | 'high'
  contextLength: number
  preferOffline?: boolean
}

// Free model catalog
export const FREE_MODELS: ModelConfig[] = [
  {
    id: 'gemini-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    strengths: ['reasoning', 'analysis', 'long-context', 'multimodal'],
    isAvailable: false,
    avgLatencyMs: 800,
    maxTokens: 1000000
  },
  {
    id: 'gemini-pro',
    name: 'Gemini 2.0 Flash',
    provider: 'gemini',
    model: 'gemini-2.0-flash',
    strengths: ['general', 'creative', 'fast'],
    isAvailable: false,
    avgLatencyMs: 600,
    maxTokens: 128000
  },
  {
    id: 'groq-llama',
    name: 'Llama 3.3 70B (Groq)',
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    strengths: ['speed', 'general', 'coding'],
    isAvailable: false,
    avgLatencyMs: 200,
    maxTokens: 128000
  },
  {
    id: 'groq-deepseek',
    name: 'DeepSeek R1 (Groq)',
    provider: 'groq',
    model: 'deepseek-r1-distill-llama-70b',
    strengths: ['coding', 'reasoning', 'math'],
    isAvailable: false,
    avgLatencyMs: 300,
    maxTokens: 128000
  },
  {
    id: 'or-deepseek-free',
    name: 'DeepSeek V3 Free (OpenRouter)',
    provider: 'openrouter',
    model: 'deepseek/deepseek-chat-v3-0324:free',
    baseURL: 'https://openrouter.ai/api/v1',
    strengths: ['coding', 'reasoning', 'analysis'],
    isAvailable: false,
    avgLatencyMs: 1200,
    maxTokens: 163840
  },
  {
    id: 'or-llama-free',
    name: 'Llama 3.1 405B Free (OpenRouter)',
    provider: 'openrouter',
    model: 'meta-llama/llama-3.1-405b-instruct:free',
    baseURL: 'https://openrouter.ai/api/v1',
    strengths: ['reasoning', 'general', 'creative'],
    isAvailable: false,
    avgLatencyMs: 1500,
    maxTokens: 131072
  },
  {
    id: 'or-mistral-free',
    name: 'Mistral 7B Free (OpenRouter)',
    provider: 'openrouter',
    model: 'mistralai/mistral-7b-instruct:free',
    baseURL: 'https://openrouter.ai/api/v1',
    strengths: ['speed', 'general'],
    isAvailable: false,
    avgLatencyMs: 800,
    maxTokens: 32768
  },
  {
    id: 'nvidia-llama',
    name: 'Llama 3.1 405B (NVIDIA)',
    provider: 'nvidia',
    model: 'meta/llama-3.1-405b-instruct',
    baseURL: 'https://integrate.api.nvidia.com/v1',
    strengths: ['reasoning', 'analysis', 'general'],
    isAvailable: false,
    avgLatencyMs: 1000,
    maxTokens: 131072
  },
  {
    id: 'nvidia-nemotron',
    name: 'Nemotron-70B (NVIDIA)',
    provider: 'nvidia',
    model: 'nvidia/llama-3.1-nemotron-70b-instruct',
    baseURL: 'https://integrate.api.nvidia.com/v1',
    strengths: ['reasoning', 'creative', 'analysis'],
    isAvailable: false,
    avgLatencyMs: 900,
    maxTokens: 131072
  },
  {
    id: 'nvidia-deepseek',
    name: 'DeepSeek R1 (NVIDIA)',
    provider: 'nvidia',
    model: 'deepseek-ai/deepseek-r1',
    baseURL: 'https://integrate.api.nvidia.com/v1',
    strengths: ['coding', 'math', 'reasoning'],
    isAvailable: false,
    avgLatencyMs: 1100,
    maxTokens: 163840
  },
  {
    id: 'nvidia-minimax',
    name: 'MiniMax M2.7 (NVIDIA Key 1)',
    provider: 'nvidia',
    model: 'minimaxai/minimax-m2.7',
    baseURL: 'https://integrate.api.nvidia.com/v1',
    strengths: ['creative', 'general', 'reasoning', 'long-context'],
    isAvailable: false,
    avgLatencyMs: 900,
    maxTokens: 8192
  },
  {
    id: 'nvidia-qwen3-coder',
    name: 'Qwen3 Coder 480B (NVIDIA Key 2)',
    provider: 'nvidia',
    model: 'qwen/qwen3-coder-480b-a35b-instruct',
    baseURL: 'https://integrate.api.nvidia.com/v1',
    strengths: ['coding', 'math', 'reasoning', 'analysis'],
    isAvailable: false,
    avgLatencyMs: 1200,
    maxTokens: 4096
  },
  {
    id: 'ekoaham-claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5 (EKOAHAM)',
    provider: 'ekoaham',
    model: 'claude-sonnet-5-5',
    baseURL: 'https://ekoaham.com/v1',
    strengths: ['reasoning', 'coding', 'creative', 'general'],
    isAvailable: false,
    avgLatencyMs: 700,
    maxTokens: 8192
  },
  {
    id: 'ekoaham-claude-haiku-5-5',
    name: 'Claude Haiku 5.5 (EKOAHAM)',
    provider: 'ekoaham',
    model: 'claude-haiku-5-5',
    baseURL: 'https://ekoaham.com/v1',
    strengths: ['speed', 'general', 'coding'],
    isAvailable: false,
    avgLatencyMs: 350,
    maxTokens: 8192
  },
  {
    id: 'ekoaham-claude-opus-5-5',
    name: 'Claude Opus 5.5 (EKOAHAM)',
    provider: 'ekoaham',
    model: 'claude-opus-5-5',
    baseURL: 'https://ekoaham.com/v1',
    strengths: ['reasoning', 'coding', 'analysis'],
    isAvailable: false,
    avgLatencyMs: 1100,
    maxTokens: 8192
  },
  {
    id: 'ekoaham-gpt-6-luna',
    name: 'GPT-6 Luna (EKOAHAM)',
    provider: 'ekoaham',
    model: 'gpt-6-luna',
    baseURL: 'https://ekoaham.com/v1',
    strengths: ['reasoning', 'creative', 'general'],
    isAvailable: false,
    avgLatencyMs: 800,
    maxTokens: 8192
  }
]

export class KreoModelRouter {
  private models: ModelConfig[] = [...FREE_MODELS]

  updateAvailability(geminiKey: string, groqKey: string, openrouterKey: string, nvidiaKey: string, ekoahamKey: string = '') {
    this.models = this.models.map((m) => ({
      ...m,
      isAvailable:
        (m.provider === 'gemini' && !!geminiKey) ||
        (m.provider === 'groq' && !!groqKey) ||
        (m.provider === 'openrouter' && !!openrouterKey) ||
        (m.provider === 'nvidia' && !!nvidiaKey) ||
        (m.provider === 'ekoaham' && !!ekoahamKey)
    }))
  }

  getAvailableModels(): ModelConfig[] {
    return this.models.filter((m) => m.isAvailable)
  }

  route(context: RoutingContext): ModelConfig[] {
    const available = this.getAvailableModels()
    if (available.length === 0) return []

    // Priority scoring
    const scored = available.map((m) => {
      let score = 0

      if (context.taskType === 'coding') {
        if (m.id === 'nvidia-qwen3-coder') score += 50  // 480B dedicated coder — TOP
        if (m.id === 'groq-deepseek') score += 35
        if (m.id === 'or-deepseek-free') score += 30
        if (m.id === 'nvidia-deepseek') score += 25
        if (m.strengths.includes('coding')) score += 15
      } else if (context.taskType === 'creative') {
        if (m.id === 'nvidia-minimax') score += 45  // MiniMax M2.7 — TOP for creative
        if (m.id === 'nvidia-nemotron') score += 25
        if (m.id === 'gemini-flash') score += 20
        if (m.strengths.includes('creative')) score += 15
      } else if (context.taskType === 'speed') {
        if (m.provider === 'groq') score += 40
        score -= m.avgLatencyMs / 100
      } else if (context.taskType === 'reasoning') {
        if (m.id === 'nvidia-qwen3-coder') score += 30  // strong reasoner
        if (m.id === 'gemini-flash') score += 28
        if (m.id === 'nvidia-nemotron') score += 25
        if (m.strengths.includes('reasoning')) score += 15
      } else if (context.taskType === 'analysis') {
        if (m.id === 'gemini-flash') score += 30
        if (m.id === 'nvidia-qwen3-coder') score += 25
        if (m.id === 'or-llama-free') score += 20
      } else {
        // general — Groq is fastest, then Gemini
        if (m.provider === 'groq') score += 25
        if (m.id === 'gemini-flash') score += 20
        if (m.id === 'nvidia-minimax') score += 15  // MiniMax is solid for general
      }

      // Urgency modifier
      if (context.urgency === 'high') score -= m.avgLatencyMs / 50

      // Context length
      if (context.contextLength > 50000 && m.maxTokens < 100000) score -= 20

      return { model: m, score }
    })

    return scored
      .sort((a, b) => b.score - a.score)
      .map((s) => s.model)
  }

  getBestModel(context: RoutingContext): ModelConfig | null {
    const ranked = this.route(context)
    return ranked[0] || null
  }

  getFallbackChain(primary: ModelConfig): ModelConfig[] {
    const available = this.getAvailableModels()
    return available.filter((m) => m.id !== primary.id).slice(0, 3)
  }

  getModelStatus(): { total: number; available: number; providers: string[] } {
    const avail = this.getAvailableModels()
    const providers = [...new Set(avail.map((m) => m.provider))]
    return { total: this.models.length, available: avail.length, providers }
  }
}

export const kreoRouter = new KreoModelRouter()
