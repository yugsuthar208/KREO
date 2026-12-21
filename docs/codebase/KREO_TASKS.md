# KREO tracked acceptance work packages

Baseline v1 — 2026-10-08. These are coarse, explicitly scoped acceptance packages, not a completion percentage, effort estimate, or exhaustive per-application subtask count. An adapter package can contain many applications. Count changes require a recorded scope change; splitting a package must not silently inflate progress. The source requirement remains authoritative.

Completed packages refer only to the bounded verified slices named below, with evidence in [implementation ledger](KREO_IMPLEMENTATION.md). Every pending package needs its stated scope implemented, appropriate automated and real execution checks, independent postconditions where applicable, relevant benchmarks, review/fixes and regression acceptance. Phase 1 tracked acceptance is complete; Phase 0 live voice acceptance remains open. See PHASE01_IMPLEMENTATION_REPORT.md.

New report convention: after each accepted product task, show that task, actual checks, completed/remaining counts by phase and the next gate. Documentation/bookkeeping updates are not counted as completed product packages.

| Phase | Completed | Remaining | Total |
| --- | ---: | ---: | ---: |
| 0: Execution reliability | 10 | 1 | 11 |
| 1: Universal Windows control | 10 | 0 | 10 |
| 2: Browser automation | 10 | 0 | 10 |
| 3: Application discovery | 0 | 5 | 5 |
| 4: Application knowledge registry | 0 | 6 | 6 |
| 5: Google ecosystem | 0 | 4 | 4 |
| 6: Microsoft ecosystem | 0 | 4 | 4 |
| 7: Communication applications | 0 | 4 | 4 |
| 8: Developer applications | 0 | 4 | 4 |
| 9: Creative applications | 0 | 4 | 4 |
| 10: Social applications | 0 | 4 | 4 |
| 11: Reverse-engineering engine | 0 | 6 | 6 |
| 12: Self-healing adapters | 0 | 5 | 5 |
| 13: Universal fallback engine | 0 | 6 | 6 |
| **Total** | **30** | **53** | **83** |

## Phase 0: Execution reliability

- [x] P0-01: Fast-path/router/voice outcome-truth slice.
- [x] P0-02: Confirmation and unknown-outcome fallback protection slice.
- [x] P0-03: Agent/planner truthful completion slice.
- [x] P0-04: Repeatable fixture/classifier benchmark baseline.
- [x] P0-05: Negotiated persistent MCP stdio transport.
- [x] P0-06: Validated MCP configuration loading and namespace routing.
- [x] P0-07: Dynamic MCP inventory invalidation and stale-call rejection.
- [x] P0-08: Official external stdio interoperability and file-effect proof.
- [x] P0-09: Remaining execution/provider and permission audit: HCI/browser, MCP HTTP/auth, unannounced inventory and resource/fault coverage.
- [x] P0-10: Cancel underlying agent work on timeout; reconcile interrupted mutations.
- [ ] P0-11: Measure and verify live voice-to-action workflows.

## Phase 1: Universal Windows control

- [x] P1-01: Persistent authenticated worker IPC and bounded supervisor.
- [x] P1-02: Read-only UIA inspection and real InvokePattern/readback fixture.
- [x] P1-03: Provider integration/cache-identity regression slice.
- [x] P1-04: Self-contained worker publishing/resource packaging proof.
- [x] P1-05: Production semantic action set and independent postconditions.
- [x] P1-06: UIA events and CacheRequest batching.
- [x] P1-07: Provider hang/crash/cancellation fault matrix.
- [x] P1-08: Strong stale-window/element identity and HWND-reuse rejection.
- [x] P1-09: Office COM/STA execution lane.
- [x] P1-10: Installer and complete packaged Electron runtime validation.

## Phase 2: Browser automation

- [x] P2-01: Grounded DOM typing/click outcome-truth slice.
- [x] P2-02: Google/YouTube outcome honesty and structured launch slice.
- [x] P2-03: Isolated real DOM correctness/performance harness.
- [x] P2-04: Extension/native bridge business-outcome validation.
- [x] P2-05: Session/tab/stale-page identity and browser variants (Chrome/Edge acceptance).
- [x] P2-06: Iframe and cross-context targeting.
- [x] P2-07: General strict selector/target grounding.
- [x] P2-08: Semantic waits and asynchronous framework updates.
- [x] P2-09: Scroll/select/press/media postcondition coverage.
- [x] P2-10: Authorized authenticated application E2E workflows (read-only signed-in YouTube observation).

Accepted 2026-10-10: 103 tests across 11 suites, production build, actual user-profile KREO IPC action effects and signed-in YouTube observation pass. See PHASE2_CONTINUATION_REPORT.md for measured performance, bounded supported scope and the unresolved reused-tab keyboard limitation. Native relay acceptance is real protocol execution; authenticated application acceptance uses the extension transport. Unsupported browsers and arbitrary site-specific business workflows are not implied complete.

## Phase 3: Application discovery

- [ ] P3-01: Inventory installed apps/processes/web applications.
- [ ] P3-02: Detect versions, launch routes and application identity.
- [ ] P3-03: Probe and rank API/SDK/CLI/IPC/COM/DOM/UIA interfaces.
- [ ] P3-04: Safely discover capabilities with evidence/provenance.
- [ ] P3-05: Budget pre-warming and validate discovery routing/performance.

## Phase 4: Application knowledge registry

- [ ] P4-01: SQLite schema and migrations.
- [ ] P4-02: Versioned application/interface/capability records.
- [ ] P4-03: Evidence, selectors and validation-state persistence.
- [ ] P4-04: Adapter quarantine, invalidation and authorized reuse.
- [ ] P4-05: Import/export, backup and retention controls.
- [ ] P4-06: Integration, migration and performance acceptance.

## Phase 5: Google ecosystem

- [ ] P5-01: Define supported application/interface inventory and explicit unsupported routes.
- [ ] P5-02: Implement structured adapters, owner authorization and credential boundaries.
- [ ] P5-03: Verify application workflows with independent business postconditions.
- [ ] P5-04: Benchmark, test recovery/regressions and accept the adapter suite.

## Phase 6: Microsoft ecosystem

- [ ] P6-01: Define supported application/interface inventory and explicit unsupported routes.
- [ ] P6-02: Implement structured adapters, owner authorization and credential boundaries.
- [ ] P6-03: Verify application workflows with independent business postconditions.
- [ ] P6-04: Benchmark, test recovery/regressions and accept the adapter suite.

## Phase 7: Communication applications

- [ ] P7-01: Define supported application/interface inventory and explicit unsupported routes.
- [ ] P7-02: Implement structured adapters, owner authorization and credential boundaries.
- [ ] P7-03: Verify application workflows with independent business postconditions.
- [ ] P7-04: Benchmark, test recovery/regressions and accept the adapter suite.

## Phase 8: Developer applications

- [ ] P8-01: Define supported application/interface inventory and explicit unsupported routes.
- [ ] P8-02: Implement structured adapters, owner authorization and credential boundaries.
- [ ] P8-03: Verify application workflows with independent business postconditions.
- [ ] P8-04: Benchmark, test recovery/regressions and accept the adapter suite.

## Phase 9: Creative applications

- [ ] P9-01: Define supported application/interface inventory and explicit unsupported routes.
- [ ] P9-02: Implement structured adapters, owner authorization and credential boundaries.
- [ ] P9-03: Verify application workflows with independent business postconditions.
- [ ] P9-04: Benchmark, test recovery/regressions and accept the adapter suite.

## Phase 10: Social applications

- [ ] P10-01: Define supported application/interface inventory and explicit unsupported routes.
- [ ] P10-02: Implement structured adapters, owner authorization and credential boundaries.
- [ ] P10-03: Verify application workflows with independent business postconditions.
- [ ] P10-04: Benchmark, test recovery/regressions and accept the adapter suite.

## Phase 11: Reverse-engineering engine

- [ ] P11-01: Discover/inspect unfamiliar application interfaces.
- [ ] P11-02: Identify safe structured interfaces and capabilities.
- [ ] P11-03: Run bounded safe tests with independent evidence.
- [ ] P11-04: Generate constrained adapters and validate before registration.
- [ ] P11-05: Store knowledge and reuse only validated adapters.
- [ ] P11-06: Benchmark accuracy, safety, cost and offline operation.

## Phase 12: Self-healing adapters

- [ ] P12-01: Detect stale adapters and invalidate uncertain knowledge.
- [ ] P12-02: Classify faults and build bounded recovery plans.
- [ ] P12-03: Prevent duplicate side effects through reconciliation.
- [ ] P12-04: Repair/quarantine and independently revalidate adapters.
- [ ] P12-05: Run recovery fault matrix, regressions and benchmarks.

## Phase 13: Universal fallback engine

- [ ] P13-01: Route by deterministic reliability/cost hierarchy.
- [ ] P13-02: Ground keyboard/clipboard execution and verify exact effects.
- [ ] P13-03: Integrate measured OCR capture and text targeting.
- [ ] P13-04: Constrain vision/LLM fallback with confidence and resource limits.
- [ ] P13-05: Enforce ownership/permission and uncertain-outcome reconciliation.
- [ ] P13-06: Verify mixed fallback workflows, regression safety and performance.

## Baseline and changes

- Baseline established after the external stdio interoperability task: 83 packages, 15 accepted, 68 pending. Before that task, the retrospective scoped baseline had 14 accepted and 69 pending. This is a newly defined count baseline, not a claim that a prior numbered backlog already existed.
- P0-08 acceptance covers official filesystem server 2026.8.31, discovered tools, routed Unicode writes/readback, moves and negative allowlist/schema checks. It does not cover every third-party MCP server, HTTP/OAuth, or accounts.
- P1 and P2 accepted packages deliberately describe worker/DOM fixtures and tested integration slices. Broader semantic coverage, authenticated E2E and packaged runtime remain unchecked packages.
- Application inventory packages must assign the requested Google/Microsoft, messaging, email, browser, storage, productivity, meetings, developer, creative and social apps to suitable interfaces/adapters. Unsupported or retired interfaces require evidence and explicit unsupported outcomes. Finance/trading/payment applications remain excluded.
- Next product task: P0-10, cancellation of underlying agent work and reconciliation of interrupted actions. P0-09 and P0-11 remain open.


### Current bounded continuation (2026-10-08)
P0-10 now propagates task cancellation to CLI/HTTP/MCP, prevents late verification/fallback, retains busy leases for unsettled work and quarantines timed-out exact intents in memory. Full adapter cancellation and durable independent reconciliation are still pending. P1-05/P1-08 gained real identity-gated editable value/write-readback; P1-06 gained bounded CacheRequest property batching, with events still pending. P2-09 gained real scroll/select/key postcondition corrections; extension/async/media matrix remains pending. These slices do not change package totals or complete Phases 0–2. See implementation ledger for actual checks, failures/fixes and measurements.

P2-05/P2-07 continuation: real DOM node references now reject stale generations, replacement-position aliasing and cloned-reference clicks. Thirteen owned DOM checks and 66 affected regression checks passed; broad session/frame/extension gates remain pending. Package totals unchanged.

2026-10-10 Phase 2 continuation: Extension bridge now preserves the extension's `verified` bit instead of upgrading successful dispatch; extension clicks report dispatch without claiming a site business outcome, typing reports exact field readback, and scrolling reports an observed offset change. Bridge regressions pass (38 tests/5 suites), extension JavaScript syntax check passes, and the production build passes. The six-suite browser regression attempt passed 37 tests across the five non-DOM suites but the real DOM suite could not launch its browser (Windows process exit 2147483651) and cleanup then encountered a locked Crashpad dump. The extension/native live business-outcome matrix, broad browser/context/framework matrix, and authorized authenticated application E2E remain unverified. Counts remain Phase 2 3 complete / 7 remaining; no Phase 2 package is promoted based on syntax/build success alone.


Independent source/execution audit reopened unsupported Phase 0/1 checkmarks. See PHASE01_INDEPENDENT_AUDIT.md; passing bounded fixtures do not close broader acceptance scopes.

