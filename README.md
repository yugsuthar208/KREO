<div align="center">

<img src="./assets/kreo-hero-banner.png" alt="KREO — The Multi-Agent AI Operating System" width="100%" />

<br />
<br />

# K R E O

### **The Local-First Multi-Agent AI Operating System**

*Speak intent. Route deterministically in sub-millisecond time. Verify real OS, browser, and MCP actions.*

<p>
  <a href="https://github.com/yugsuthar208/KREO/stargazers">
    <img src="https://img.shields.io/github/stars/yugsuthar208/KREO?style=for-the-badge&color=10b981&labelColor=090b10&logo=github&logoColor=white" alt="GitHub Stars" />
  </a>
  <a href="https://github.com/yugsuthar208/KREO/network/members">
    <img src="https://img.shields.io/github/forks/yugsuthar208/KREO?style=for-the-badge&color=06b6d4&labelColor=090b10&logo=git&logoColor=white" alt="GitHub Forks" />
  </a>
  <img src="https://img.shields.io/badge/Version-2.0.0-8b5cf6?style=for-the-badge&labelColor=090b10" alt="Version 2.0.0" />
  <img src="https://img.shields.io/badge/Electron-42-47848F?style=for-the-badge&labelColor=090b10&logo=electron&logoColor=white" alt="Electron 42" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&labelColor=090b10&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/.NET_10-FlaUI_UIA3-512BD4?style=for-the-badge&labelColor=090b10&logo=dotnet&logoColor=white" alt=".NET 10 UIA3" />
  <img src="https://img.shields.io/badge/MCP_SDK-2.3.1-10b981?style=for-the-badge&labelColor=090b10" alt="MCP SDK 2.3.1" />
  <img src="https://img.shields.io/badge/License-MIT_%2F_Apache--2.0_(Non--Commercial)-f59e0b?style=for-the-badge&labelColor=090b10" alt="License" />
</p>

<p>
  <a href="#-why-kreo"><strong>Why KREO</strong></a> ·
  <a href="#%EF%B8%8F-the-neural-cockpit"><strong>Neural Cockpit</strong></a> ·
  <a href="#%EF%B8%8F-system-architecture"><strong>Architecture</strong></a> ·
  <a href="#-core-execution-pillars"><strong>Execution Pillars</strong></a> ·
  <a href="#-verified-benchmarks"><strong>Benchmarks</strong></a> ·
  <a href="#-quick-start"><strong>Quick Start</strong></a> ·
  <a href="#-security--byok-vault"><strong>Security</strong></a>
</p>

</div>

---

## ⚡ Why KREO

Most AI desktop apps are thin chat wrappers: you type a prompt, wait seconds for a cloud planner to guess tool calls, and receive an unverified "Done!" even when nothing actually changed on your machine.

**KREO flips the architecture.** Built as a split-process Electron + TypeScript + `.NET 10` desktop OS layer, KREO separates **intent classification**, **multi-provider reasoning**, **native execution**, and **independent postcondition verification**:

| Traditional AI Wrappers | **KREO v2.0 Neural OS** |
| :--- | :--- |
| Every utterance hits an LLM planner first | **`LocalComplexityGate` routes locally in `0.038 ms` p95** (0 LLM calls for Tier 0–2) |
| Blind mouse clicks & fragile sleeps | **`.NET 10` FlaUI UIA3 MTA worker** over authenticated named pipes with `ValuePattern` readback |
| Separate fake browser profiles only | **`UserChromeBridge` (MV3 Extension + Native Host)** automating live `USER_CHROME` or isolated tabs |
| Hand-rolled JSON-RPC scripts | **Official `@modelcontextprotocol/client` v2.3.1** (stdio & Streamable HTTP + `tools/list_changed`) |
| Optimistic "completed" lies | **Strict Truthful Execution**: dispatch acceptance and verified postconditions are tracked separately |
| Cloud-stored credentials | **100% Local-First BYOK Vault** encrypted via OS Keychain (`Electron safeStorage` / Windows DPAPI) |

> **Core Philosophy:** `Execution > Conversation` · `Deterministic FastPath First` · `Verify Before Claiming Success`

---

## 🖥️ The Neural Cockpit

<div align="center">
  <img src="./assets/kreo-command-deck.png" alt="KREO v2.0 Neural Cockpit Interface" width="100%" />
</div>

Inside the frameless dark-glassmorphic Electron shell (`src/renderer/src/UI/KREO.tsx`), KREO surfaces real-time system telemetry without sacrificing responsiveness:

- **3D Audio-Reactive Neural Sphere (`Sphere.tsx`)**: 3,000-particle Three.js / React Three Fiber WebGL sphere with pre-allocated `useMemo` buffers, capped `dpr={[1, 1.5]}`, and zero per-frame allocations—expanding dynamically to live microphone/voice FFT energy.
- **Multi-Surface OS Views**: Dedicated views for **Dashboard**, **Agents**, **Capabilities Center**, **Workflow & Macro Editor**, **App Launcher**, **Notes**, **Gallery**, **Phone (ADB)**, **Diagnostics**, and **Command Center Settings**.
- **Floating Desktop Widgets & Screen Peeler**: Spawn glassmorphic overlays directly on the desktop, run Tesseract OCR visual extraction, or trigger inline **Ghost Coder** (`Ctrl+Alt+Space`).
- **Biometric Hardware Lock**: Local `face-api.js` facial verification and PIN vault locking (`LockScreen.tsx`) executed directly on local hardware.

---

## 🏗️ System Architecture

<div align="center">
  <img src="./assets/kreo-architecture-blueprint.png" alt="KREO v2.0 Cognitive and Execution Architecture" width="100%" />
</div>

### Parallel Kernel Boot & 4-Tier Execution Routing

At startup, `KreoKernel` (`src/main/core/KreoKernel.ts`) initializes `EventBus`, `PermissionManager`, `LatencyProfiler`, `FastPathExecutionLayer`, and HCI recovery/monitoring, then boots **MemoryEngine**, **ContextEngine**, **ExecutionEngine**, and **AgentFramework** concurrently before mounting desktop control, `PlanningEngine`, and MCP sessions.

When a voice command or text instruction arrives, `FinalizedVoiceDispatcher` and `ExecutionRouter` classify it locally before touching a cloud planner:

```mermaid
flowchart LR
    V["Voice / AudioWorklet<br/>(4096 frames · 256ms PCM)"] --> VAD["Gemini 2.5 Live WS<br/>+ 600ms VAD / Barge-in"]
    VAD --> FVD["FinalizedVoiceDispatcher<br/>(Deduplicated Utterance Claim)"]
    FVD --> LCG{"LocalComplexityGate<br/>(~0.038 ms · 0 LLM calls)"}

    LCG -->|"Tier 0: QA / Chat"| T0["Direct Conversational Reply<br/>(0 Planner Calls)"]
    LCG -->|"Tier 1: Single Action"| T1["Route A: FastPathExecutionLayer<br/>(QuickActionRegistry)"]
    LCG -->|"Tier 2: Exact Sequence"| T2["Route B: TextActionSequenceParser<br/>(500+ Word Exact Dictation)"]
    LCG -->|"Tier 3: Multi-Step"| T3["Route C: FastLocalPlanner<br/>→ Multi-Model Escalation"]

    T1 --> B["Execution Bridges"]
    T2 --> B
    T3 --> B

    B --> W["Windows UIA3 Worker<br/>(.NET 10 + FlaUI Pipe)"]
    B --> C["UserChromeBridge<br/>(MV3 Ext + Native Host)"]
    B --> M["MCPEngine v2<br/>(Stdio & Streamable HTTP)"]
    B --> A["Android ADB & Telephony<br/>+ LanceDB RAG Oracle"]
```

---

## 🧩 Core Execution Pillars

<div align="center">
  <img src="./assets/kreo-capabilities-matrix.png" alt="KREO Core Subsystems Matrix" width="100%" />
</div>

<details>
<summary><strong>1. Real-Time Voice & Vision Pipeline (<code>Kreo-voice-ai.ts</code> · <code>FinalizedVoiceDispatcher.ts</code>)</strong></summary>

- **Buffered AudioWorklet Capture**: Batches `4096` raw audio frames per worklet message (~`256 ms` downsampled 16 kHz PCM frames) to avoid flooding the WebSocket.
- **Voice Activity Detection & Instant Barge-In**: Local pre-speech ring buffer + silence hangover with explicit `audioStreamEnd` signals and `600 ms` provider VAD. When `serverContent.interrupted` fires, local playback nodes flush immediately without wiping the new user transcript.
- **Deterministic Claiming**: `FinalizedVoiceDispatcher` claims actions strictly on `inputTranscription.finished` (with a guarded `turnComplete` fallback), preventing partial-transcript double execution and confirming claimed actions via low-latency local speech synthesis.
- **Live Screen & Camera Vision**: Captures JPEG frames every 2 seconds while the live session is active for visual grounding.

</details>

<details>
<summary><strong>2. Persistent Native Windows UIA3 Worker (<code>native/Kreo.WindowsWorker</code> · <code>WindowsUIAProvider.ts</code>)</strong></summary>

- **Out-of-Process .NET 10 + FlaUI.UIA3 Engine**: Runs on a dedicated windowless MTA thread and is published self-contained to `resources/windows-worker/` outside the Electron ASAR archive.
- **Authenticated Same-User Named Pipe**: Every worker launch enforces a per-launch random credential, correlated bounded frames, deadline supervision, and `HWND`/`PID`-scoped inspection.
- **Safe & Honest Traversal**: Caps retained UIA nodes at `150`, redacts password/sensitive fields, and performs independent `ValuePattern` readback after mutations.

</details>

<details>
<summary><strong>3. Grounded Live Browser Control (<code>chrome-extension/</code> · <code>native-host/</code> · <code>UserChromeBridge.ts</code>)</strong></summary>

- **Dual Session Modes**: Operates either on your live signed-in Chrome session (`USER_CHROME` via loopback port `9333` + MV3 extension + Native Messaging Host) or in `KREO_ISOLATED` Puppeteer Stealth sessions.
- **React & SPA Compatible Input**: Uses native HTML input value setters (`React` controlled state compatible) followed by independent DOM readback—failing explicitly if an application's handler rejects or overwrites the text.
- **Strict Identity & Postconditions**: Pins tab and frame document identities, ignores stale background tab events, rejects ambiguous duplicate targets instead of guessing coordinates, validates HTTP(S) URLs while preserving path/query case (`BrowserNavigation.ts`), and verifies video playback via actual advancing playhead timestamps.

</details>

<details>
<summary><strong>4. Negotiated MCP Engine v2 (<code>MCPEngine.ts</code> · <code>MCPStdioSession.ts</code> · <code>MCPConfiguration.ts</code>)</strong></summary>

- **Official SDK Transport**: Built on `@modelcontextprotocol/client` (`v2.3.1`), supporting persistent `stdio` and `Streamable HTTP` sessions with environment-token authentication.
- **Zero-Trust Configuration Loader**: Reads bounded `mcp/servers.json` snapshots (`<= 1 MiB`), validates `command`/`args`/`env`/`cwd`, connects up to 4 servers concurrently, and isolates server-qualified `server:tool` routing.
- **Live Inventory Coalescing**: Subscribes to `tools/list_changed` notifications—immediately invalidating stale tool availability, coalescing bursts into bounded refreshes, and ensuring removed tools never execute.

</details>

<details>
<summary><strong>5. Multi-Provider Brain & Local Encrypted Vault (<code>src/main/kreo/</code>)</strong></summary>

- **Multi-Provider Mesh**:
  - **Google Gemini**: 4-key rotation pool (`gemini1`–`gemini4`) + Gemini 2.5 Flash Native Audio Live.
  - **Groq**: Ultra-fast Llama 3.3 70B inference routing.
  - **NVIDIA NIM**: Dedicated dual-key model routing (**MiniMax M2.7** & **Qwen3 Coder 480B A35B**).
  - **OpenRouter & EKOAHAM**: Streaming support across 100+ models with client reuse, zero hidden SDK retries, explicit `30s`/`90s` provider deadlines, and request-scoped IPC chunk streaming (`kreo-query-chunk`, `kreo-query-cancel`).
- **OS Keychain Encryption**: Keys are encrypted locally via Electron `safeStorage` (Windows DPAPI / macOS Keychain / Linux Secret Service) into `userData/kreo_secure_vault.json`.

</details>

<details>
<summary><strong>6. Local RAG Oracle, Mobile Telekinesis, Workflows & Document Forge</strong></summary>

- **Vector Memory & Codebase Oracle (`core/memory/`)**: Embedded **LanceDB** vector store + `@xenova/transformers` local embeddings, combining conversation, episodic, semantic, and task memory stores alongside real-time context graphs (`core/context/`).
- **Mobile Telekinesis & Telephony (`logic/adb-manager.ts`, `services/telephony/`)**: Launch/kill Android apps, tap/swipe coordinates, push/pull files, toggle hardware radios, read notifications/battery telemetry, and coordinate call playback.
- **Developer & OS Power Tools**: Localhost public tunneling (**Wormhole** via `untun`), **Tesseract.js** OCR Screen Peeler, **Node Window Manager** spatial window teleporting, **JSON Macro & Workflow Engine** with atomic saves, **Deep Web Research** (`@tavily/core` + `cheerio`), and native document generation (`pdfkit`, `exceljs`, `pptxgenjs`).

</details>

---

## 📊 Verified Benchmarks

All figures below come directly from recorded component/fixture runs in the repository ([Implementation Ledger](docs/codebase/KREO_IMPLEMENTATION.md), [Phase 2 Report](docs/codebase/PHASE2_CONTINUATION_REPORT.md), and [Performance Findings](docs/codebase/PERFORMANCE_FINDINGS.md)). They measure specific subsystems under controlled fixtures—not end-to-end cloud RTT or arbitrary third-party latency.

| Subsystem / Benchmark | Measured Result | Scope & Verification Conditions |
| :--- | :--- | :--- |
| **`LocalComplexityGate` Classification** | **`0.038 ms` p95** | 1,000 warm samples in Vitest; 0 LLM calls, 0 screenshots |
| **Packaged `.NET 10` UIA3 Worker** | **`11.52 ms` p50 · `12.86 ms` p95** | 30 warm samples against owned Windows Forms fixture; `45.16 MB` working set |
| **Chrome Extension DOM Typing + Readback** | **`3.71 ms` p50 · `6.28 ms` p95** | 30 live Chrome MV3 extension actions with independent DOM readback (`7.81 MB` JS heap) |
| **Negotiated MCP Stdio Calls** | **`0.916 ms` p50 · `1.098 ms` p95** | 50 warm sequential calls against owned stdio fixture (`51.87 ms` cold startup) |
| **Official Filesystem MCP Interop (`2026.8.31`)** | **`4.74 ms` p50 · `7.30 ms` p95** | 30 warm reads via `@modelcontextprotocol/client` v2.3.1 -> server SDK v1.32.1 |
| **Live Spoken URL Navigation** | **`166 ms` observed** | Packaged `kreo.exe` -> live user Chrome owned tab with case-preserved path/query |
| **Default Regression & Build Suite** | **238+ tests / 34 suites + clean `build`** | `npm test` + `npm run typecheck` (`node` & `web`) + `electron-vite build` |

---

## 💻 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop & Shell** | Electron 42, `electron-vite` 5, `electron-builder` 26, Node.js, TypeScript 6 (Strict) |
| **Frontend & 3D UI** | React 19, Vite 8, Tailwind CSS v4, Three.js, `@react-three/fiber`, Framer Motion, GSAP, Zustand, ReactFlow, Monaco Editor, Xterm.js, Recharts, Leaflet |
| **AI & Vector Memory** | `@google/genai` (Gemini 2.5 Live), `groq-sdk`, `openai` (NVIDIA NIM / OpenRouter / EKOAHAM), `@huggingface/inference`, `@xenova/transformers`, LanceDB (`vectordb`) |
| **Native OS & Automation** | `.NET 10` + `FlaUI.UIA3` 5.0, `@modelcontextprotocol/client` 2.3.1, Puppeteer + Stealth, `@nut-tree-fork/nut-js`, `node-window-manager`, `tesseract.js`, `face-api.js`, `screenshot-desktop`, `loudness` |
| **Integrations & Docs** | `googleapis`, `@notionhq/client`, `@tavily/core`, `untun`, `pdfkit`, `pdf-parse`, `exceljs`, `pptxgenjs`, `mammoth`, `cheerio` |

---

## 🚀 Quick Start

### Prerequisites
- **OS:** Windows 10 / 11 (`x64`) *(Primary native target; macOS/Linux build targets also configured)*
- **Node.js:** v20+ & `npm`
- **.NET SDK 10.0** *(Required to build/publish the native `Kreo.WindowsWorker` UIA3 binary)*
- **Google Chrome** *(Optional, for live `UserChromeBridge` extension automation)*
- **Android Platform Tools (`adb`)** *(Optional, for Mobile Telekinesis)*

### 1. Clone & Install

```bash
git clone https://github.com/yugsuthar208/KREO.git
cd KREO
npm install
```

### 2. Build the Native Windows UIA3 Worker

```powershell
npm run build:windows-worker
```

### 3. Launch KREO in Development Mode

```bash
npm run dev
```

### 4. Type Check, Test & Package

```bash
# Strict TypeScript checks (Main/Preload + Renderer)
npm run typecheck

# Run regression test suite (excludes live-hardware/network suites)
npm test

# Production Electron bundle
npm run build

# Full Windows installer + self-contained UIA3 worker
npm run build:win
```

<details>
<summary><strong>Chrome Extension Setup (Optional Live Browser Bridge)</strong></summary>

1. Open `chrome://extensions` in Google Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the [`chrome-extension/`](./chrome-extension) directory.
3. Configure the native messaging host manifest in [`native-host/`](./native-host) when pairing native relay transport alongside loopback port `9333`.

</details>

---

## 🔐 Security & BYOK Vault

KREO operates under a **Trusted Operator, Local-First Zero-Trust** security model:

- **Strict IPC Isolation**: Renderer code (`src/renderer/`) never imports `fs`, `path`, or `child_process`. Privileged system actions cross the Electron context bridge via `window.electron.ipcRenderer.invoke()`.
- **Encrypted Key Vault**: API keys (**Gemini 4-Key Pool**, **Groq**, **OpenRouter**, **NVIDIA NIM**, **Tavily**, **Notion**) are configured inside **Settings → API Keys** and encrypted on disk (`userData/kreo_secure_vault.json`) using OS native keychain encryption (`DPAPI` via `safeStorage`).
- **Scoped Native Worker Auth**: The `.NET 10` UIA3 worker listens on a same-user named pipe authenticated with a per-launch cryptographic token and rejects mismatched `PID`/`HWND` targets.

> ⚠️ **Responsible Use**: KREO has deep local OS execution capabilities (terminal commands, file system manipulation, native UIA3 input, ADB device control). Always review automated macro and permission prompts carefully.

---

## 📁 Project Structure

```text
KREO/
├── assets/                          # High-resolution README & brand visual assets
├── build/                           # Installer icons & OS packaging assets
├── chrome-extension/                # MV3 Chrome Extension for UserChromeBridge
├── docs/codebase/                   # Architecture docs, source index, benchmarks & ledgers
├── native/
│   ├── Kreo.WindowsWorker/          # .NET 10 + FlaUI UIA3 persistent named-pipe worker
│   └── Kreo.WindowsEventFixture/    # Native Windows Forms test fixture
├── native-host/                     # Chrome Native Messaging Host bridge
├── resources/                       # App icon, harness specs & published worker target
├── scripts/                         # Build, CPU profiling & codebase index scripts
├── src/
│   ├── main/
│   │   ├── core/                    # KreoKernel, ExecutionRouter, UIA3, Browser, MCP, Memory, HCI
│   │   ├── handlers/                # Electron IPC handler registry
│   │   ├── kreo/                    # Multi-provider router, Gemini pool, Groq, NVIDIA, OpenRouter
│   │   ├── logic/                   # App launcher, ADB manager, ghost control, web agent
│   │   ├── security/                # Vault & lock subsystems
│   │   ├── services/                # Deep RAG, coding tools, telephony, Wormhole tunnel
│   │   └── workflow/                # Atomic JSON workflow & macro manager
│   ├── preload/                     # Context-isolated IPC & diagnostics bridge
│   └── renderer/src/
│       ├── components/              # 3D Neural Sphere, telemetry & telephony widgets
│       ├── services/                # Gemini 2.5 Live audio pipeline & voice dispatcher
│       ├── UI/                      # KREO frameless cockpit & biometric LockScreen
│       ├── views/                   # Dashboard, Agents, Capabilities, Macros, Phone, Diag, Settings
│       └── Widgets/                 # Floating desktop overlay widgets
└── tests/                           # 70+ Vitest unit, integration & live-fixture suites
```

---

## 👨‍💻 Architect

<div align="center">

**Yug Suthar**  
*Systems Architect & Creator of KREO*

[![GitHub](https://img.shields.io/badge/GitHub-yugsuthar208-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/yugsuthar208)

</div>

---

## 📜 License

KREO is dual-licensed under **MIT** ([`LICENSE-MIT`](./LICENSE-MIT)) and **Apache 2.0** ([`LICENSE-APACHE`](./LICENSE-APACHE)) strictly for **personal projects, educational purposes, and non-profit use** (commercial use and paid client/enterprise deployment are prohibited without explicit permission from the author).

---

<div align="center">
  <sub>Built with relentless precision — <strong>KREO v2.0 Neural OS</strong></sub>
</div>
