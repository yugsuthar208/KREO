export interface QueryOptions {
  signal?: AbortSignal
  onChunk?: (text: string) => void
}

export const PROVIDER_TIMEOUT_MS = 30_000

export function querySignal(options: QueryOptions, maxTokens: number): AbortSignal {
  return AbortSignal.any([
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(maxTokens > 4096 ? 90_000 : PROVIDER_TIMEOUT_MS)
  ])
}
