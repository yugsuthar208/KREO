## Task 1: Optimize Audio Buffer Sizes

**Description:** Reduce the WebRTC audio buffer size in `Kreo-voice-ai.ts` to minimize the delay before audio is sent to Gemini.

**Acceptance criteria:**
- [ ] Buffer size is reduced from 4096 samples to 1024 or 512 samples.
- [ ] Audio transmission remains stable without dropping frames or causing static.

**Verification:**
- [ ] Manual check: Speak into the microphone; verify in console that audio chunks are emitted more frequently.
- [ ] Build succeeds: `npm run build`

**Dependencies:** None

**Files likely touched:**
- `src/renderer/src/services/Kreo-voice-ai.ts`

**Estimated scope:** Small: 1 file

---

## Task 2: Reduce VAD Hangover Delay

**Description:** Adjust the Voice Activity Detection (VAD) logic to shrink the silence timeout (hangover) from >1000ms to ~250ms, allowing faster turn-taking.

**Acceptance criteria:**
- [ ] KREO detects the end of user speech within 300ms of actual silence.
- [ ] Does not cut off speech prematurely during natural pauses.

**Verification:**
- [ ] Manual check: Speak a sentence, pause briefly, and ensure KREO responds almost immediately after the pause.

**Dependencies:** None

**Files likely touched:**
- `src/renderer/src/services/Kreo-voice-ai.ts`

**Estimated scope:** Small: 1 file

---

## Task 3: Refactor Tool Schema Payload

**Description:** Group and prune the 67 tool schemas sent to Gemini on initialization to reduce payload size and Time-To-First-Token (TTFT).

**Acceptance criteria:**
- [ ] Only essential, core tool schemas are sent unconditionally.
- [ ] Domain-specific tools (e.g., document generation) are lazy-loaded or grouped under parent intent tools.

**Verification:**
- [ ] Manual check: Monitor network payload size during initialization; verify it is significantly smaller.

**Dependencies:** None

**Files likely touched:**
- `src/main/core/agents/ToolRegistry.ts`
- `src/main/core/agents/AgentOrchestrator.ts`

**Estimated scope:** Medium: 3-4 files

---

## Task 4: Build Fast-Path Execution Engine Core

**Description:** Establish the interception logic in the main process to handle immediate execution requests bypassing Gemini.

**Acceptance criteria:**
- [ ] IPC channel `fast-path-execute` is established and secure.
- [ ] Engine can execute a raw shell command or spawn a process asynchronously.

**Verification:**
- [ ] Tests pass: Verify IPC handlers register correctly.

**Dependencies:** None

**Files likely touched:**
- `src/main/core/performance/FastPathExecutionLayer.ts`
- `src/main/index.ts`

**Estimated scope:** Medium: 2-3 files

---

## Task 5: Implement App Dictionary & Routing

**Description:** Create a robust dictionary mapping natural language phrases to specific executable paths or system commands.

**Acceptance criteria:**
- [ ] Dictionary contains mappings for at least 20 common Windows apps and system commands (mute, sleep).
- [ ] Fuzzy matching or regex matching is implemented to handle variations (e.g., "open notepad", "start notepad").

**Verification:**
- [ ] Manual check: Call the dictionary matching function with test strings and ensure correct routes are returned.

**Dependencies:** Task 4

**Files likely touched:**
- `src/main/logic/app-launcher.ts`
- `src/main/core/performance/QuickActionRegistry.ts`

**Estimated scope:** Medium: 2 files

---

## Task 6: Wire Fast-Path to STT Output

**Description:** Connect the real-time speech transcripts from the frontend directly to the Fast-Path Engine.

**Acceptance criteria:**
- [ ] Frontend STT transcripts are scanned against the Fast-Path dictionary locally.
- [ ] If a match occurs, the action is executed via IPC and the audio stream to Gemini is aborted for that turn to prevent duplicate actions.

**Verification:**
- [ ] Manual check: Say "Open Notepad". Notepad should open instantly, and Gemini should not respond to the prompt.

**Dependencies:** Task 4, Task 5

**Files likely touched:**
- `src/renderer/src/services/Kreo-voice-ai.ts`
- `src/preload/index.ts`

**Estimated scope:** Large: 4-5 files

---

## Checkpoint: Phase 1
- [ ] All tests pass
- [ ] Application builds without errors
- [ ] Zero-latency commands work end-to-end
- [ ] Review with human before proceeding

---

## Task 7: Integrate Local Wake-Word Engine

**Description:** Implement an offline wake-word listener to activate KREO without clicking.

**Acceptance criteria:**
- [ ] Integrates a library like `@picovoice/porcupine-web-react`.
- [ ] Saying "Hey KREO" triggers the main listening state and visual indicators.

**Verification:**
- [ ] Manual check: Keep hands off keyboard/mouse, say "Hey KREO", verify the UI switches to active listening.

**Dependencies:** None

**Files likely touched:**
- `src/renderer/src/services/WakeWordManager.ts`
- `src/renderer/src/IndexRoot.tsx`

**Estimated scope:** Large: 4-5 files

---

## Task 8: Build AI Wallpaper & ScreenPeeler UI

**Description:** Implement visual hooks for dynamic wallpapers and screen overlays.

**Acceptance criteria:**
- [ ] Wallpaper component renders behind the main UI.
- [ ] ScreenPeeler animation triggers when KREO analyzes the screen.

**Verification:**
- [ ] Manual check: Trigger a screen analysis and observe the Peeler animation.

**Dependencies:** None

**Files likely touched:**
- `src/renderer/src/views/Dashboard.tsx`
- `src/renderer/src/components/ScreenPeeler.tsx`

**Estimated scope:** Medium: 3 files

---

## Task 9: Implement Tic-Tac-Toe Micro-Widget

**Description:** Build the interactive Tic-Tac-Toe component.

**Acceptance criteria:**
- [ ] Playable 3x3 grid component.
- [ ] Can be triggered via voice command or Gemini tool call.

**Verification:**
- [ ] Manual check: Play a game against the AI or local state.

**Dependencies:** None

**Files likely touched:**
- `src/renderer/src/components/widgets/TicTacToe.tsx`

**Estimated scope:** Medium: 2 files

---

## Task 10: Implement Quiz Micro-Widget

**Description:** Build the interactive Quiz component.

**Acceptance criteria:**
- [ ] Displays questions, multiple-choice answers, and tracks score.
- [ ] Gemini can feed JSON questions into the widget.

**Verification:**
- [ ] Manual check: Ask KREO for a trivia quiz, verify widget appears and functions.

**Dependencies:** None

**Files likely touched:**
- `src/renderer/src/components/widgets/QuizWidget.tsx`

**Estimated scope:** Medium: 2 files

---

## Task 11: Widget State Management

**Description:** Implement a global state manager to handle dynamic mounting/unmounting of widgets.

**Acceptance criteria:**
- [ ] Widgets can be rendered dynamically based on an active `widgetState` object.
- [ ] Smooth entry/exit animations (Framer Motion).

**Verification:**
- [ ] Manual check: Trigger multiple widgets sequentially and ensure they transition correctly.

**Dependencies:** Task 9, Task 10

**Files likely touched:**
- `src/renderer/src/hooks/useWidgetStore.ts`
- `src/renderer/src/views/Dashboard.tsx`

**Estimated scope:** Medium: 3 files

---

## Checkpoint: Phase 2
- [ ] Wake-word functions reliably
- [ ] Widgets render and animate correctly
- [ ] Review with human before proceeding

---

## Task 12: Autonomous PPTX Generation Agent

**Description:** Create a tool handler to generate PowerPoint files.

**Acceptance criteria:**
- [ ] Integrates `pptxgenjs`.
- [ ] Gemini can provide an array of slides (title, bullets) and KREO saves a `.pptx` file.

**Verification:**
- [ ] Manual check: Command "Make a presentation about AI", verify PPTX file is saved to Documents.

**Dependencies:** None

**Files likely touched:**
- `src/main/core/tools/DocumentGenerators.ts`

**Estimated scope:** Medium: 2 files

---

## Task 13: Autonomous XLSX Generation Agent

**Description:** Create a tool handler to generate Excel files.

**Acceptance criteria:**
- [ ] Integrates `exceljs`.
- [ ] Gemini can provide JSON row data and KREO saves a `.xlsx` file.

**Verification:**
- [ ] Manual check: Command "Create a spreadsheet of top 5 tech companies", verify XLSX is saved.

**Dependencies:** None

**Files likely touched:**
- `src/main/core/tools/DocumentGenerators.ts`

**Estimated scope:** Medium: 2 files

---

## Task 14: Autonomous PDF Report Agent

**Description:** Create a tool handler to generate PDF files.

**Acceptance criteria:**
- [ ] Integrates `pdfkit` or similar.
- [ ] Gemini can provide markdown/text and KREO saves a formatted `.pdf` file.

**Verification:**
- [ ] Manual check: Command "Write a report on quantum computing as a PDF", verify PDF is saved.

**Dependencies:** None

**Files likely touched:**
- `src/main/core/tools/DocumentGenerators.ts`

**Estimated scope:** Medium: 2 files

---

## Task 15: Deep Spotify/Media Control Integration

**Description:** Implement media control hooks.

**Acceptance criteria:**
- [ ] Can pause, play, skip, and change volume via OS-level media keys or Spotify API.
- [ ] Commands route through the Fast-Path engine for zero latency.

**Verification:**
- [ ] Manual check: Play music, say "Hey KREO, skip song", verify song skips instantly.

**Dependencies:** Task 6

**Files likely touched:**
- `src/main/core/system/MediaControls.ts`
- `src/main/logic/app-launcher.ts`

**Estimated scope:** Medium: 3 files

---

## Task 16: Local State Machine (LangGraph) Foundation

**Description:** Build the core state machine for multi-step agentic workflows.

**Acceptance criteria:**
- [ ] Define states (e.g., `RESEARCHING`, `DRAFTING`, `REVIEWING`).
- [ ] Ability to transition between states locally based on tool outputs.

**Verification:**
- [ ] Tests pass: Verify state transitions execute correctly in isolation.

**Dependencies:** None

**Files likely touched:**
- `src/main/core/agents/StateMachine.ts`

**Estimated scope:** Large: 4 files

---

## Task 17: Multi-Step Tool Chaining Logic

**Description:** Connect Gemini's tool outputs to the state machine to allow autonomous looping.

**Acceptance criteria:**
- [ ] If a task requires multiple tools (e.g., search web -> read file -> write PDF), KREO executes them sequentially without prompting the user in between.
- [ ] Includes safeguards to prevent infinite loops (max iterations).

**Verification:**
- [ ] Manual check: Command a complex task requiring 3 distinct tools; verify KREO completes it autonomously.

**Dependencies:** Task 16

**Files likely touched:**
- `src/main/core/agents/AgentOrchestrator.ts`

**Estimated scope:** Large: 4 files

---

## Checkpoint: Complete
- [ ] All acceptance criteria met
- [ ] Full end-to-end testing of Phase 1, 2, and 3
- [ ] Ready for review
