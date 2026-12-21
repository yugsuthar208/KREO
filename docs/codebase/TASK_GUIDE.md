# Task navigation and checks

Last reviewed: 2026-10-05. Use paths below before a repository-wide search.

| Task | Start here | Related checks |
| --- | --- | --- |
| Boot, overlay, global shortcuts, lifecycle | `src/main/index.ts`, `core/KreoKernel.ts`, preload, renderer IndexRoot | Node/web typecheck; deliberate Electron smoke check |
| Voice connection, tool schema, audio, interruption | renderer `services/Kreo-voice-ai.ts`, `utils/audioUtils.ts`, ModelOrchestrator, main ownership/routing | `tests/voice_router_pipeline.test.ts`, `phase3-ownership.test.ts` |
| Duplicate commands or model/local races | core `ownership/CommandOwnershipManager.ts`, FastPathExecutionLayer, main IPC, voice service | `phase3-ownership.test.ts`, `phase8-fastpath-routing.test.ts` |
| Exact typing or action sequences | core `actions/`, FastPathExecutionLayer, `logic/ghost-control.ts`, ActiveTaskManager | `phase6-exact-text-action-sequence.test.ts`, `phase4-action-reliability.test.ts` |
| Stop/cancel, stalled work | core `tasks/`, PlanningEngine, HCI TaskWatchdog/recovery | `phase5-watchdog-cancellation.test.ts`, `phase7-final-hardening.test.ts` |
| Planning/performance | core `performance/`, PlanningEngine, LatencyProfiler, profiler scripts | `phase8-fastpath-routing.test.ts`, `phase8-benchmarks.test.ts` |
| Browser tabs, search, Google/YouTube | core `browser/`, `logic/web-agent.ts`, SmartURLResolver, extension/native host | `browser_intelligence.test.ts`, `user_chrome_bridge.test.ts`, `browser-dom-live.test.ts`; inspect live E2E first. The real DOM suite requires a launchable local Chrome/Edge binary; the authenticated user-session E2E also requires the browser extension connection. |
| Screen perception/click/verification | core `screen/`, `vision/`, `hci/`, ScreenControl-handler | `phase7-screen-control.test.ts`, `execution-verification.test.ts` |
| UI views, tabs, widgets, visuals | renderer `UI/KREO.tsx`, IndexRoot, `views/`, `Widgets/`, widget store/layer, Sphere | Web typecheck; visual check; keep R3F allocation/DPR rules |
| Android, calls, contacts | `logic/adb-manager.ts`, `logic/adb/`, Phone view, renderer telephony services | Node/web typecheck; explicit connected-device smoke check |
| Files, apps, terminal, notes, gallery/mail | main `logic/` and corresponding renderer `functions/` | Trace handler/caller in source index; focused regression check |
| Memory/context | core `memory/`, `context/`, legacy memory-save/permanent-memory, renderer kreo-ai-brain | `memory.test.ts`, `validate_phase1.test.ts` |
| Providers/keys/model handoff | main `kreo/`, core models/ModelRouter, renderer ModelOrchestrator, Settings, main secure handlers | Node/web typecheck; avoid printing secrets |
| Capabilities/plugins/SDK/Harness | core `capabilities/`, `harness/`, `sdk/`, CapabilityHandlers, Capabilities views, `resources/harness` | `tests/sdk.test.ts`, `tests/harness-engineering.test.ts` |
| Workflows/macros | core `workflow/`, main workflow-manager, WorkFlowEditor, macro-executor | Relevant engine tests; inspect saved schema before changes |
| Security/sports/internet/health | core `security/`, `sports/`, `internet/`, `system/`, main IPC | `phase10_security_sports_internet.test.ts`; inspect real-host test first |
| Packaging/resources | package scripts, electron-builder.yml, electron.vite.config.ts, build/resources | `npm run build`; packaging only when relevant |

## Practical validation

Universal automation phase status, native worker build instructions, fixture acceptance and outstanding gates are recorded in [KREO implementation ledger](KREO_IMPLEMENTATION.md). New outcome suites cover fastpath/MCP/agent/planner/browser truth; `windows-worker-live` and `browser-dom-live` perform actual native UIA and isolated DOM readback. Review real-host suites before running.

Vitest uses Node, globals, `tests/setup.ts`, and disabled file parallelism. Shared setup mocks Electron and electron-store and directs userData into `mock_data/`; a passing mocked test does not prove behavior on the real desktop. Individual runtime-real/real-host/live tests and profiler harnesses need review before execution. The suite includes chaos, stress, SDK, memory, execution, browser, ownership, cancellation and phased regression coverage.

Run only checks justified by the task. For docs-only changes, validate local links, indexed paths and index regeneration rather than launching an app that automatically connects voice on boot. Type checks/build/lint results must be recorded as observed, never assumed from scripts existing.

## Boundaries to preserve

- Keep system access in main and contract types in preload; follow actual payload and result types on both sides of IPC.
- Follow a command's identity, owner, task state, cancellation, physical execution and verification together.
- Do not report OS actions complete solely because a process was spawned or a model responded.
- Preserve browser user sessions and task-scoped cancellation; inspect USER_CHROME vs isolated routing.
- Preserve exact text when changing the action parser; test long sequences and quoted payloads.
- Read impacted source and callers, then update the corresponding memory notes before finishing.

## Existing inconsistencies to revisit only when relevant

Current source contains permissive Electron settings, loose `any` typing, mixed IRIS/KREO auth keys, multiple legacy/core execution paths, and incomplete generic capability dispatch. The 1024-sample audio discrepancy was addressed in the latency task; see architecture and performance findings. Historical performance counts/latencies in root audit files were not remeasured.

Latency regression coverage: `voice-service-regression`, `voice-latency-regression`, `fastpath-deduplication-regression`, `provider-streaming-regression`, `query-ipc-regression` and `chat-persistence-regression`. `phase8-fastpath-routing` now isolates registered physical action handlers; other desktop/live tests still need inspection. On Windows sandbox temp-cache EPERM, set process TEMP/TMP to an existing workspace scratch directory before running Vitest. The React version is configured explicitly for ESLint 10. The November audit found 1,461 errors and 5,440 warnings across 354 source/test/script files. Production build and regression tests run independently of lint.

MCP session work: `core/harness/MCPStdioSession.ts`, `MCPEngine.ts`, and kernel quit integration. `tests/mcp-session-live.test.ts` launches an owned stdio file-server process and checks independent file effects, negotiation, reuse, stale schemas, unknown outcomes and cleanup. `tests/mcp-outcome-truth.test.ts` covers unavailable/ambiguous/malformed routes. Startup loads validated KREO-owned configurations and negotiates their live inventory; imported host schema directories remain metadata. `tests/mcp-configuration-live.test.ts` proves real configured routing, cached closure-free routing, reload retirement, limits, redaction and replacement serialization. See [MCP configuration guide](MCP_CONFIGURATION.md) for file locations, limits and reload behavior. Do not infer that a third-party application outcome has been verified from a connected transport.

Dynamic MCP inventory: `MCPStdioSession.waitForInventory` handles immediate notification invalidation, one coalesced generation-checked bounded refresh, and failure closure; `MCPEngine` updates capability availability and canonical definitions. `tests/mcp-dynamic-inventory-live.test.ts` uses an owned file-backed live server to verify removal without dispatch, burst coalescing, stale response rejection and refresh timeout. Its polling/delays belong to the fixture, not production routing.

External interoperability: `tests/mcp-reference-server-live.test.ts` launches the official filesystem server, not an owned protocol imitation. Install its pinned verification-only package first: `npm install --prefix .tools/mcp-interop @modelcontextprotocol/server-filesystem@2026.8.31 --save-exact --ignore-scripts --no-audit --no-fund`. Tooling under `.tools/` is excluded from application packaging. Run the named suite with local Node/stdio access; it writes/reads/moves only scratch files, tests allowlist rejection using owned sibling files, and fails rather than silently skipping when the package is missing. Cold server import may require explicit startupTimeoutMs; this does not extend mutation deadlines. Future accepted-task reports must update `KREO_TASKS.md` and include phase-wise completed/remaining counts.

Cancellation/value/postcondition continuation: `tests/execution-cancellation.test.ts` covers deadline context, post-approval cancellation, late-result truth and exact-intent quarantine. `tests/command-cancellation-live.test.ts` launches only an owned shell/Node fixture and requires host process-tree termination permission on this sandbox; independent scratch files distinguish preexisting effects from suppressed late effects. Expanded real MCP suite proves cancellation after one write and session retirement. `WindowsUIAProvider.setElementValue` accepts exact fresh native identity targets; worker mutations/readback require process-start/root/element identity, and inspection batches properties per bounded node with Full-reference CacheRequest. Expanded `windows-worker-live` proves actual Unicode writes/read-only rejection and production-provider readback. Expanded `browser-dom-live` tests scroll movement/boundaries, rejected selection, idless exact options and explicit keyboard postconditions. No entire acceptance phase is complete.

The October native event experiment was superseded by production event support. The current Windows worker live fixture verifies event delivery, provider cache invalidation, stale identity rejection after handle recreation, and independent state readback after a slow operation times out. Run the direct Windows worker test command from the README.

For HTTP MCP authentication/resource boundaries, run tests/mcp-http-live.test.ts with owned loopback access. For HCI truth, start with tests/hci-outcome-truth.test.ts and the real Windows fixture in tests/windows-worker-live.test.ts. Negative mock tests establish refusal behavior; only the native fixture proves actual observation.

Browser stale node references: BrowserActionEngine.ts uses per-node WeakMap references and page/generation cache ownership. Reproduce replacement and clone refusal with tests/browser-dom-live.test.ts in owned Chrome; this does not validate the user's authenticated session.

IntentReconciliationEngine.ts: read-only SHA256 file postcondition reconciliation and bounded atomic durable ledger. Tests/intent-reconciliation-live.test.ts checks real restart/wrong/matching bytes and corrupt state; provider-postcondition-live.test.ts checks actual CLI effects. Main channels: task-get-interrupted-intents, task-reconcile-intent.

Office lane: OfficeAutomationProvider.ts, native OfficeStaLane.cs/OwnedProcessJob.cs; actual tests/office-sta-live.test.ts uses only new owned workbooks and real Excel, including blocked STA cleanup. Native fault transport tests are real owned subprocesses, not UIA business-success substitutes. Native semantic IPC: screen-native-action; Office IPC: office-native-health, office-native-create-workbook. The preload already exposes generic invoke; renderer imports remain free of filesystem/process APIs.

Phase 2 continuation: BrowserActionEngine.click polls an independent postcondition after one dispatch; real delayed-effect fixture and browser truth regressions passed 20 checks (browser-async-click-green.log). Full bounded async-wait acceptance now passes; see PHASE2_CONTINUATION_REPORT.md and the final 2026-10-10 checkpoint.

Phase 2 browser checks: browser-extension-live runs actual unpacked Chrome/Edge APIs in an owned profile/port; KREO_BROWSER_TEST_EXECUTABLE chooses the executable and KREO_BROWSER_TEST_HEADFUL=1 exercises visible Chrome. browser-native-relay-live uses actual native-host framing with an owned port. browser-dom-live includes real React controlled state, cross-origin frames, decoded recorded media and bounded semantic waits. Atomic browser-action supports explicit newTab navigation and USER_CHROME closeTab with an explicit tabId; ElementQuery supports frameId/documentId for extension document targeting. See PHASE2_CONTINUATION_REPORT.md for actual checks and limits.


Website command routing: BrowserNavigation.ts resolves supported spoken navigation through BrowserIntentParser and validates absolute HTTP(S) destinations before any provider dispatch. UserChromeBridge and DefaultChromeLauncher validate destinations independently. BrowserTaskEngine UNKNOWN uses Google discovery, never raw-utterance navigation. tests/browser-navigation.test.ts covers commands, URL casing, invalid protocols, no-dispatch refusal and unfamiliar-site discovery.

Workflow storage and exact name lookup are covered by tests/workflow-persistence.test.ts. The default test suite separates Windows, browser, Office and other named live integration tests. Archived one-off migration scripts live locally in scratch/legacy-patches and are excluded from packages.
