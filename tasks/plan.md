# Implementation Plan: KREO OS 3-Phase Architecture Upgrade

## Overview
Transforming KREO into a zero-latency, highly capable Agentic OS by implementing a local Fast-Path execution engine, optimizing audio buffering for immediate responsiveness, and integrating advanced IRIS v1.7.0 features like Wake-Word, AI Wallpaper, and Micro-Widgets, culminating in enterprise-grade autonomous document generation and complex workflow orchestration.

## Architecture Decisions
- **Zero-Latency Fast-Path:** Intercept commands at the Speech-to-Text (STT) layer in `Kreo-voice-ai.ts` before hitting the Gemini API to execute known actions instantly.
- **Audio Optimization:** Drastically reduce buffer sizes and Voice Activity Detection (VAD) "hangover" times to bring perceived latency to near-zero.
- **Modular Widgets:** Build interactive elements (Tic-Tac-Toe, Quiz) as distinct React components injected dynamically via the main renderer.
- **Local State Machine:** Implement a LangGraph-style directed acyclic graph (DAG) for complex tool orchestration, keeping the orchestration logic local rather than fully dependent on LLM internal reasoning.

## Task List

### Phase 1: The Zero-Latency Reflex Core & Audio Optimization

- [ ] **Task 1: Optimize Audio Buffer Sizes**
- [ ] **Task 2: Reduce VAD Hangover Delay**
- [ ] **Task 3: Refactor Tool Schema Payload**
- [ ] **Task 4: Build Fast-Path Execution Engine Core**
- [ ] **Task 5: Implement App Dictionary & Routing**
- [ ] **Task 6: Wire Fast-Path to STT Output**

### Checkpoint: Phase 1
- [ ] Audio buffering feels instantaneous (sub-100ms TTFT).
- [ ] Known commands (e.g., "open notepad") execute without Gemini processing.
- [ ] No audio feedback loops or stability regressions.

### Phase 2: Neural OS Experience (Features)

- [ ] **Task 7: Integrate Local Wake-Word Engine**
- [ ] **Task 8: Build AI Wallpaper & ScreenPeeler UI**
- [ ] **Task 9: Implement Tic-Tac-Toe Micro-Widget**
- [ ] **Task 10: Implement Quiz Micro-Widget**
- [ ] **Task 11: Widget State Management**

### Checkpoint: Phase 2
- [ ] KREO responds reliably to "Hey KREO" from the background.
- [ ] Wallpapers update dynamically; ScreenPeeler animations trigger smoothly.
- [ ] Widgets render inline and maintain interactive state.

### Phase 3: Enterprise Power & Orchestration

- [ ] **Task 12: Autonomous PPTX Generation Agent**
- [ ] **Task 13: Autonomous XLSX Generation Agent**
- [ ] **Task 14: Autonomous PDF Report Agent**
- [ ] **Task 15: Deep Spotify/Media Control Integration**
- [ ] **Task 16: Local State Machine (LangGraph) Foundation**
- [ ] **Task 17: Multi-Step Tool Chaining Logic**

### Checkpoint: Phase 3
- [ ] Complex multi-tool requests execute successfully.
- [ ] Valid PPTX/XLSX/PDF files are generated locally on command.
- [ ] Media playback is fully voice-controlled.

## Risks and Mitigations
| Risk | Impact | Mitigation |
|------|--------|------------|
| Fast-Path intercepts wrong commands | High | Implement strict confidence thresholds and specific trigger phrases. |
| Wake-word drains system resources | Med | Use highly optimized ONNX models or C++ bindings (e.g., Porcupine). |
| Complex state machine causes hanging | High | Implement strict timeouts and fallback "abort" commands for all multi-step processes. |

## Open Questions
- Which wake-word engine (Porcupine, PocketSphinx, custom ONNX) provides the best balance of accuracy and low CPU usage on Windows?
- Should the AI Wallpaper engine pull from a local directory or generate on-the-fly via API?
