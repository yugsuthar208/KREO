# KREO latency findings and repair order

Reviewed and implementation updated: 2026-10-05. Source changes and regression checks are recorded below; cloud/voice end-to-end timing has not been measured live.

2026-10-08 universal automation update: [implementation ledger](KREO_IMPLEMENTATION.md) records the current outcome corrections and native/DOM fixture measurements. A packaged persistent UIA3 worker inspected its own fixture at p95 12.86 ms across 30 warm samples; local classification measured around 0.039 ms p95 across 1,000 samples. These are separate component measurements, not voice completion or arbitrary-application latency. Fastpath verification timings now come from actual verifiers rather than invented constants, and unverified dispatch is spoken as unverified.

## Main conclusion

The main avoidable waits were between speech, cloud turn completion, local execution and spoken confirmation. The implementation now dispatches finalized local commands before model turn completion, streams specific-model text output, bounds requests and removes persistence from the action path. Actual speed on the user's hardware/network needs live timestamps.

## Implemented changes

- Finalized input transcription dispatches through FinalizedVoiceDispatcher; partial input stays unclaimed. Concurrent events and backend command identities deduplicate execution; session generations reject stale work. Older endpoints retain a turn-complete fallback, so earlier execution depends on their finalized-transcription support.
- Worklet posts 4096 frames instead of every 128-frame quantum (32 times fewer worklet messages for equivalent captured samples). WebSocket PCM uses approximately 256 ms frames; silence hangover is two frames with pre-speech buffering and explicit audioStreamEnd. Automatic provider VAD uses 600 ms. The message-count reduction is structural, not a measured cloud speedup.
- Local speech synthesis confirms claimed action results without another model generation. Conversation and existing tools remain available. Local voice/language quality depends on installed OS voices.
- Concurrent connect calls share a promise; setupComplete marks readiness; optional context has a 300 ms budget and history is limited to eight recent messages. Slow optional context may be omitted from that session. Reconnect/disconnect release audio resources, cancel timers and reject stale microphone permission results. Hot audio/transcription logging is reduced.
- OpenRouter/NVIDIA stream chunks and reuse clients for unchanged keys; 30 s provider deadlines, 90 s for large output, and zero automatic OpenAI/Groq SDK retries replace default long waits. Auto-routing has 60/120 s total budgets and stops fallback after cancellation/deadline. Transient failures may surface sooner.
- Specific-model Gemini, Groq, NVIDIA and OpenRouter output streams through scoped IPC; final response shape is preserved. Settings model tests display chunks, cap output at 128 tokens and cancel on unmount. Auto-routing still returns complete output to its callers.
- Legacy chat is loaded once, served from memory and persisted asynchronously with serialized atomic file replacement; graceful quit drains queued writes. Voice does not wait for disk. Running-app requests share a pending scan and cache empty results, with a four-second subprocess deadline.

Validation commands/results and tooling limitations are in [Maintenance](MAINTENANCE.md). New focused regressions cover finalized/partial transcript behavior, duplicate events, connection readiness/cancellation, VAD/speech-end frames, delayed microphone permissions, provider chunks, IPC cancellation isolation and concurrent durable history writes. These checks use mocks; they do not certify cloud availability or all physical desktop actions.

## Baseline source facts before these changes

The following table records the initial diagnosis. Read the implementation section above for current behavior; table rows are not unresolved findings unless explicitly retained there.

| Priority | Finding | Evidence | Proposed solution |
| --- | --- | --- | --- |
| 1 | Deterministic voice actions wait for a model turn to finish | Renderer voice service calls `fast-path-claim-check` on input transcription, but calls `execution-route-and-run` only inside the `serverContent.turnComplete` branch. Main's claim handler classifies/claims without execution. Audio suppression stops local playback, not server inference. | Execute once a complete user utterance is finalized, retaining ownership/deduplication and cancellation. Do not execute incomplete partial transcripts. Do not wait for the model response to complete. |
| 2 | Client VAD stops transmitting audio without an explicit stream-end/activity-end signal | `Kreo-voice-ai.ts` sends audio while `isSpeaking`; at speech end it only logs. There is no `audioStreamEnd`, `activityEnd`, or explicit automaticActivityDetection configuration in that file. The one-block hangover is about 64 ms. | Pick a coherent VAD strategy: automatic VAD with appropriate silence/flush behavior, or supported manual activity boundaries. Preserve natural pauses and pre-speech context; test the configured Gemini 2.5 model/protocol. |
| 3 | Text API clients return whole completions | OpenRouter awaits `chat.completions.create` without streaming; NVIDIA explicitly uses `stream: false`. Gemini text paths use `generateContent`, and Groq auto-route returns a complete response over invoke. | Stream provider output through IPC events into the caller UI. This improves time to first visible output; total generation time must be measured separately. |
| 4 | Provider fallback waits on serial calls with no explicit short deadline | `kreo-query-auto` tries providers sequentially. OpenRouter/NVIDIA client construction omits timeout/maxRetries. Installed `node_modules/openai/src/core.ts` defaults to `timeout = 600000` and `maxRetries = 2`. | Give interactive operations explicit request/overall deadlines and abort signals, bound retries, and distinguish retryable failures. Keep longer budgets for intentional long generation. Reuse clients rather than recreating them per request. |
| 5 | Simple completed actions can trigger another cloud generation | After a successful routed action the voice service sends a new `clientContent` instruction asking Gemini to speak the result. | Keep speech accurate but avoid model reasoning just to say a deterministic status: use available direct/local speech or an appropriately measured cloud speech path. |
| 6 | Voice connection waits for optional context and sends a large setup | Before WebSocket construction, connect awaits history, system status, installed apps, running apps, location and personality. Setup declares 80 tools (counted by TypeScript AST) and includes instructions plus serialized history. Location may make a network request with a 2500 ms abort timer on an uncached path; apps have startup caches. | Establish the essential session without blocking on optional context. Cache/summarize context and trim verbose tool/schema descriptions. Separate cold connection latency from latency during an already-open session. |
| 7 | Some system paths block or poll | Legacy chat reads/writes synchronously; saveMessage is awaited before routed execution. WindowsUIAProvider has a conditional synchronous `tasklist` fallback with a 400 ms timeout. App launch verification uses tasklist and adaptive polling. | Move synchronous I/O off the critical path, persist chat without delaying actions, and use current native/cached state before subprocess fallbacks. Preserve real readiness/verification checks. |

## Sources to open for changes

- [Voice/session/utterance/tool handling](../../src/renderer/src/services/Kreo-voice-ai.ts)
- [Main routing and ownership IPC](../../src/main/index.ts)
- [Text multi-provider dispatch](../../src/main/kreo/kreo-multi-model.ts)
- [OpenRouter client](../../src/main/kreo/openrouter-client.ts), [NVIDIA client](../../src/main/kreo/nvidia-client.ts)
- [App launch readiness](../../src/main/logic/app-launcher.ts), [legacy chat persistence](../../src/main/logic/kreo-memory-save.ts), [Windows screen state](../../src/main/core/screen/WindowsUIAProvider.ts)
- [Existing latency profiler](../../src/main/core/performance/LatencyProfiler.ts), [profiling harness](../../scripts/kreo_profiler_harness.ts)

Google's [Live API VAD guidance](https://ai.google.dev/gemini-api/docs/live-api/capabilities#voice-activity-detection-vad) describes audio-stream flushing and automatic/manual activity detection. Current documentation includes newer models; verify the chosen behavior against KREO's configured Gemini 2.5 endpoint before changing it. Missing stream-end handling is a source fact; its actual latency effect remains to be measured.

## Evidence that must not be treated as a current benchmark

`kreo_profile_summary.csv` comes from a mixed real/simulated harness. The harness hardcodes 64 ms VAD, 288/682 ms STT, and 295/895 ms TTS durations and constructs a timeline. Even where local action time is measured, the resulting total is not a direct live voice/API measurement. Model catalog `avgLatencyMs` and system network `latency: 22` values are also constants, not current provider RTT evidence.

Older root audit assertions need rechecking: the current live model is separate from renderer model handoff; speech-end logging is outside the active audio-send branch; app launch uses adaptive polling rather than the historical fixed 1000 ms wait; SmartURLResolver directly routes known sites/searches before an organic fallback. These older failures were not reasserted as current causes.

Sphere already caps DPR and memoizes its Three.js colors; the inspected ComputerVisionLoop uses a placeholder buffer. There is no current measurement proving GPU animation or a continuously running real OCR loop is the primary bottleneck. Cloud load, key quota, internet RTT, machine resources and differences between installed builds and this source remain unmeasured.

## Measurement and implementation sequence

1. Capture monotonic timestamps tied to session/utterance/command IDs: speech end, final transcript, claim, action start, action verified, first provider output/audio and final completion. For text, also capture provider chosen, request start, first token, last token, retries and fallback time. Never log keys or raw personal payloads.
2. Measure cold and warm sessions separately using repeated simple commands, conversation and a multi-step task. Report median/p95 and failures, with actual provider/model and build identity.
3. Fix voice finalization plus execution timing first; verify one utterance cannot execute twice and long dictation/natural pauses remain intact.
4. Add streamed text results, bounded provider deadlines/retries and cancellation; measure first output separately from total response.
5. Remove measured critical-path I/O, context and repeated-verification costs. Optimize UI/background work only if traces show contention.

Relevant regression tests include the new focused latency tests and phase3-ownership, phase5-watchdog-cancellation, phase6-exact-text-action-sequence and phase8-fastpath-routing. See Maintenance for executed checks. No numerical end-to-end speedup is claimed without a live before/after measurement.
