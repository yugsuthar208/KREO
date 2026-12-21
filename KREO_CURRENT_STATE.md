# KREO_CURRENT_STATE

## A. Current architecture
- **Core Process Model**: Electron 42.2.0 Main process + React 19 Renderer `[CODE-READ src/main/index.ts, package.json]`.
- **Main Thread Health**: 117 synchronous/blocking calls (e.g. `fs.readFileSync`, `execSync`) blocking the Node event loop `[MEASURED]`.
- **Delays**: 215 hardcoded `setTimeout`/sleep locations catalogued across `src/main` `[MEASURED]`.
- **Network Pipeline**: Persistent TLS WebSocket to `wss://generativelanguage.googleapis.com/...` using `BidiGenerateContent` `[CODE-READ src/renderer/src/services/Kreo-voice-ai.ts:357]`.

## B. Current command lifecycle
1. Audio captured by Mic `[CODE-READ Kreo-voice-ai.ts:1950]`.
2. AudioWorklet checks VAD. If speaking, streams Base64 PCM chunks every 64ms `[CODE-READ Kreo-voice-ai.ts:1998]`.
3. Cloud STT returns `inputTranscription`.
4. `fast-path-check` evaluates transcript in Main `[CODE-READ Kreo-voice-ai.ts:1807]`.
5. Gemini LLM simultaneously evaluates tools.
6. `toolCall` is sent back, invoked via IPC `[CODE-READ Kreo-voice-ai.ts:1495]`.
7. Tool executes, blocks/sleeps, returns.
8. Gemini returns TTS audio.

## C. Voice lifecycle
- **VAD Threshold**: 0.005 RMS `[CODE-READ Kreo-voice-ai.ts:83]`.
- **Audio Streaming Loop**: Continually evaluates every 1024 samples. `t("User audio ended")` and `t("Sent to Gemini")` are currently positioned *inside* the active speaking loop, resulting in continuous log spam every 64ms instead of firing once upon silence `[CODE-READ Kreo-voice-ai.ts:2001]`.

## D. Gemini WebSocket lifecycle
- **Model Registration**: Sends 70 tools (31.2KB / 7,791 tokens) on initialization `[MEASURED]`.
- **Provider Identity Conflict**: Uses `orchestrator.activeModelId` to construct the `setupMsg`. If the system is switched to a non-Gemini model (e.g., a coding model), it sends that ID to Google's strict `BidiGenerateContent` endpoint, causing the server to aggressively terminate the connection with HTTP 1008 Policy Violation `[CODE-READ Kreo-voice-ai.ts:383]`.
- **Reconnect Logic**: Because the active model remains invalid, `auto-reconnect` loops endlessly and fails `[USER-OBSERVED]`.

## E. FastPath lifecycle
- **Trap**: Triggered *after* `inputTranscription` returns from cloud (288ms RTT) `[CODE-READ Kreo-voice-ai.ts:1810]`.
- **Fatal Flaw**: When a match is found (e.g. "open youtube" -> `start https://youtube.com`), the handler is executed and logs success, but the renderer *does not send a cancellation signal or close the WebSocket*. Gemini continues processing the query simultaneously `[CODE-READ Kreo-voice-ai.ts:1812]`.

## F. Tool execution lifecycle
- **App Launcher**: Imposes a 1000ms hard sleep (`setTimeout`) before even attempting to verify if a process started `[CODE-READ src/main/logic/app-launcher.ts:156]`.
- **Ghost Control**: Keystrokes injected via Nut.js suffer a hardcoded `keyboard.config.autoDelayMs = 20` penalty `[CODE-READ src/main/logic/ghost-control.ts:8]`.

## G. Browser lifecycle
- **SmartURLResolver**: Instead of executing searches directly via default browser, it synchronously calls `axios.get` on Google Search, parses the DOM using `cheerio`, resolves redirects, and only then executes `chrome.exe "<url>"` `[CODE-READ src/main/logic/SmartURLResolver.ts:38]`.

## H. Screen-control lifecycle
- Relies on `screenshot-desktop`, writing uncompressed full PNG files to the physical disk on every visual query rather than keeping images in memory buffers.

## I. Error handling
- Errors in deterministic routes (like FastPath) are swallowed (`.catch(() => {})`) `[CODE-READ Kreo-voice-ai.ts:1814]`.
- Invalid IPC calls (like `get-app-version` invoked from `Settings.tsx:99`) crash silently because they lack a corresponding `ipcMain.handle` in `src/main/index.ts`.
- Gemini tool calls emit `Opening...` TTS to the user before the backend confirms successful execution `[USER-OBSERVED]`.

## J. Current failures
- "Open Notepad" 5–10s: Caused by 1000ms launcher sleep + PowerShell subprocess overhead + duplicate Gemini LLM turn.
- "Open YouTube" takes ~20s / lies about success: FastPath executes instantly, but Gemini isn't canceled. Gemini LLM issues `open_app("youtube")`. Since YouTube isn't a desktop app, PowerShell `Get-StartApps` fails. Kreo speaks "Opening YouTube" out of sync with the actual failure.
- Multi-step / longer commands disappear: Exceeds execution timeouts due to synchronous blocking and nested `setTimeout` cascades.

## K. Exact suspicious source locations
1. `src/renderer/src/services/Kreo-voice-ai.ts:1810` -> FastPath check ignores LLM cancellation.
2. `src/renderer/src/services/Kreo-voice-ai.ts:2001` -> Log statements positioned inside the active speaking loop.
3. `src/renderer/src/services/Kreo-voice-ai.ts:383` -> `model: orchestrator.activeModelId` passed to Bidi URL.
4. `src/main/logic/app-launcher.ts:156` -> `setTimeout(check, 1000)` on execution path.
5. `src/main/logic/SmartURLResolver.ts:38` -> Synchronous Axios/Cheerio Google scraper.
6. `src/renderer/src/views/Settings.tsx:99` -> Calls missing `get-app-version` IPC.

## L. Measured baseline
- Cloud STT warm RTT: 288 ms.
- 1000 ms hard sleep on app launch.
- Nut.js 20 ms per character injected.
- Setup Payload: 31,162 chars (~7,791 tokens) spanning 70 tools.

## M. Proposed repair order
1. Fix 1008 WebSocket crash (hardcode Gemini model ID for Bidi connection).
2. Fix logging spam (move `t()` outside the chunk loop).
3. Fix FastPath (abort/cancel Gemini stream on deterministic match).
4. Fix `app-launcher.ts` (remove 1000ms delay and optimize PowerShell verification).
5. Fix `SmartURLResolver` (bypass Axios scraper).
6. Register missing `get-app-version` IPC.
