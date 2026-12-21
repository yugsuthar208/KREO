export interface VoiceExecutionResult {
  handled: boolean
  success: boolean
  verified?: boolean
  message?: string
  error?: string
  tier?: string
}

export interface VoiceDispatchOutcome {
  claimed: boolean
  result?: VoiceExecutionResult
}

/** Dispatch only finalized utterances; concurrent finished/turnComplete events share one run. */
export class FinalizedVoiceDispatcher {
  private readonly pending = new Map<string, Promise<VoiceDispatchOutcome>>()
  private readonly completed = new Map<string, VoiceDispatchOutcome>()
  private generation = 0

  constructor(
    private readonly invoke: (channel: string, payload: unknown) => Promise<unknown>,
    private readonly onClaimed: (commandId: string) => void
  ) {}

  dispatch(
    query: string,
    utteranceId: string,
    commandId: string,
    finalized: boolean
  ): Promise<VoiceDispatchOutcome> {
    if (!finalized || !query.trim()) return Promise.resolve({ claimed: false })
    const existing = this.pending.get(utteranceId)
    if (existing) return existing
    const completed = this.completed.get(utteranceId)
    if (completed) return Promise.resolve(completed)

    const run = this.execute(query, utteranceId, commandId, this.generation)
    this.pending.set(utteranceId, run)
    void run.then(
      (outcome) => {
        // reset() invalidates callbacks from disconnected sessions.
        if (this.pending.get(utteranceId) !== run) return
        this.pending.delete(utteranceId)
        this.completed.set(utteranceId, outcome)
        if (this.completed.size > 64) this.completed.delete(this.completed.keys().next().value!)
      },
      () => {
        if (this.pending.get(utteranceId) === run) this.pending.delete(utteranceId)
      }
    )
    return run
  }

  reset(): void {
    this.generation++
    this.pending.clear()
    this.completed.clear()
  }

  private async execute(
    query: string,
    utteranceId: string,
    commandId: string,
    generation: number
  ): Promise<VoiceDispatchOutcome> {
    const payload = { query, utteranceId, commandId }
    const claim = (await this.invoke('fast-path-claim-check', payload)) as { claimed?: boolean }
    if (!claim?.claimed) return { claimed: false }
    // A reset must not start an action after its asynchronous claim returns.
    if (generation !== this.generation) return { claimed: false }
    this.onClaimed(commandId)
    try {
      const result = (await this.invoke('execution-route-and-run', payload)) as VoiceExecutionResult
      return { claimed: true, result }
    } catch (error) {
      return {
        claimed: true,
        result: {
          handled: true,
          success: false,
          error: error instanceof Error ? error.message : String(error)
        }
      }
    }
  }
}
