# IRIS / KREO codebase memory

Last reviewed: 2026-11-21. This is the starting point for future tasks.

This repository contains an Electron desktop assistant with a React interface, Gemini live voice, local command execution, browser and Android control, memory, workflows, and generated widgets/documents. The package and running UI use **KREO**; older instructions and some storage keys use **IRIS**.

## Read order

1. Read this page and the root `Agents.md`.
2. Use [Architecture](ARCHITECTURE.md) for runtime flows and boundaries.
3. Use [Task navigation](TASK_GUIDE.md) to find the relevant implementation and tests.
4. Search [Source index](SOURCE_INDEX.md) for file paths, local dependencies, exported symbols, and literal IPC channels.
5. Consult [Maintenance log](MAINTENANCE.md) for recent changes and validation limits.
6. Read the actual files involved and their callers before editing. These notes reduce full scans; they do not replace checking current code.

At task start, assess relevant available skills and read only the ones needed. [Skill catalog](SKILLS.md) records the user's imported skill collection, aliases and compatibility limits. This selection rule is also saved globally in `C:/Users/yugsu/.codex/AGENTS.md`.

For API, voice-response or action-speed issues, start with [Performance findings](PERFORMANCE_FINDINGS.md). It records implemented latency improvements separately from the baseline diagnosis and simulated/historical timing values. Latest automation/configuration validation: 238 tests across 34 suites and the production build pass; owned native/DOM/MCP fixtures are distinguished from unmeasured account and full voice end-to-end performance in the implementation ledger.

## Scope and confidence

For the finalized universal automation implementation, start with [Implementation ledger](KREO_IMPLEMENTATION.md). [Tracked work packages](KREO_TASKS.md) defines stable phase-wise completed/remaining counts and the after-task report convention. It distinguishes validated native/DOM slices from incomplete phases and records real fixture evidence separately from mocked regressions.

The initial review inventories application source, tests, scripts, Chrome extension, native host, and project configuration. Architecture notes come from tracing entry points and key services; the source index is mechanically extracted from all text source files in those areas. It is a navigation map, not a claim that every feature has been exercised or every implementation fully audited.

Generated builds (`out/`, `dist/`), dependencies (`node_modules/`), browser profiles (`mock_data/`), recordings, model weights, and scratch artifacts are not architecture sources. Do not scan them for ordinary tasks. Never copy `.env`, vault contents, credentials, or user data into these notes.

Existing `KREO_CURRENT_STATE.md`, `KREO_FAILURE_MAP.md`, `KREO_AUDIT.md`, `tasks/`, and architecture documents under `src/main/core/` contain useful history. Recheck their assertions against source: some recorded voice/model/routing failures describe earlier code.

## Working rules

- After **every task**, update the affected guide and append a concise entry to `MAINTENANCE.md`, including verification performed or why none was needed. Record no-change analysis tasks too.
- Regenerate `SOURCE_INDEX.md` when files, imports, exported symbols, or IPC channels change: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/update-codebase-index.ps1`.
- Keep implementation facts separate from intended guarantees, historical measurements, and unverified behavior.
- If source contradicts these notes, source wins; correct the note in the same task.
- Keep updates proportional to the change. Avoid duplicating full source or keeping fragile line numbers.

## Useful commands

| Purpose | Command |
| --- | --- |
| Desktop development | `npm run dev` |
| Main/preload type check | `npm run typecheck:node` |
| Renderer type check | `npm run typecheck:web` |
| Both type checks | `npm run typecheck` |
| Lint | `npm run lint` |
| Default regression tests | `npm test` |
| Windows worker fixture and fault tests | `npm run test:windows-worker` after `npm run build:windows-worker` |
| Targeted tests | `npx vitest run tests/<name>.test.ts` |
| Production build | `npm run build` |
| Windows installer | `npm run build:win` |
| Refresh navigation index | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/update-codebase-index.ps1` |

`npm test` runs the regression suites. It excludes named live suites, real-host suites, and the live voice routing pipeline. Run integration suites explicitly for their prerequisites and side effects. The checkout has no Git metadata.


Latest Phase 0/1 completion review: [independent source/execution audit](PHASE01_INDEPENDENT_AUDIT.md). Follow-up implementation and installed execution evidence: [Phase 0/1 report](PHASE01_IMPLEMENTATION_REPORT.md). Phase 1 tracked acceptance is complete; Phase 0 has one live voice gate remaining.



Latest Phase 2 acceptance: 10 completed / 0 remaining tracked packages; 103 tests / 11 suites, production build, final package integrity and actual packaged KREO-to-user-Chrome effects plus signed-in YouTube read-only observation pass. See PHASE2_CONTINUATION_REPORT.md for the supported scope and reused-tab keyboard limitation.
