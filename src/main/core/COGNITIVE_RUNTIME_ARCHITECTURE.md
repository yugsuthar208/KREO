# KREO AI OS — Universal Cognitive Operating Runtime
## What Was Built (Complete File Reference)

This document lists every file created during the implementation of the **Universal Cognitive Operating Runtime Architecture** across all 8 phases. All files are production-ready TypeScript singletons wired into `IRISKernel.ts`.

---

## Phase 1 — Universal Application Cognition Layer
**Directory:** `src/main/core/application-runtime/`

| File | Purpose |
|------|---------|
| [ApplicationCognitionRuntime.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/ApplicationCognitionRuntime.ts) | Central hub — `clickButton("Search")` instead of coordinates |
| [ApplicationStateTracker.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/ApplicationStateTracker.ts) | Polls OS for active app, window title, focused process |
| [ApplicationProfileRegistry.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/ApplicationProfileRegistry.ts) | Built-in profiles: Chrome, Explorer, VSCode, Discord, Settings |
| [WindowGraphRuntime.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/WindowGraphRuntime.ts) | Realtime OS window map with z-index, focus, and workflow attachment |
| [InteractionContinuityEngine.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/InteractionContinuityEngine.ts) | **CRITICAL** — Fixes JioHotstar bug. Continues workflows instead of restarting |
| [UniversalActionResolver.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/UniversalActionResolver.ts) | Maps natural language → typed `OSAction` (checks workflow continuity first) |
| [UIElementResolver.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/UIElementResolver.ts) | Cascading resolver: UIStateMemory → Accessibility → DOM → OCR |
| [UIStateMemory.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/application-runtime/UIStateMemory.ts) | 5-minute TTL cache of known button/menu locations |

---

## Phase 2 — Accessibility-First Control System
**Directory:** `src/main/core/accessibility/`

| File | Purpose |
|------|---------|
| [WindowsAccessibilityRuntime.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/accessibility/WindowsAccessibilityRuntime.ts) | PowerShell UIA bridge — extracts full Windows accessibility tree |
| [AccessibilityTreeParser.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/accessibility/AccessibilityTreeParser.ts) | Converts raw UIA nodes → typed `SemanticElement[]` with role mapping |
| [SemanticUIQueryEngine.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/accessibility/SemanticUIQueryEngine.ts) | `findButton()`, `findInput()`, `findTab()`, `findLink()` fuzzy API |
| [AccessibilityActionExecutor.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/accessibility/AccessibilityActionExecutor.ts) | UIA InvokePattern clicks/types — no cursor movement needed |

---

## Phase 3 — Browser Cognition Runtime
**Directory:** `src/main/core/browser-runtime/`

| File | Purpose |
|------|---------|
| [BrowserAutomationKernel.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/browser-runtime/BrowserAutomationKernel.ts) | Top-level browser orchestrator — auto-connects Chrome CDP, `searchGoogle()`, `clickNthResult()` |
| [BrowserSessionMemory.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/browser-runtime/BrowserSessionMemory.ts) | Persists URL, tabs, navigation history, interaction log, active goal |
| [DOMActionResolver.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/browser-runtime/DOMActionResolver.ts) | CDP WebSocket bridge — `clickNthResult()`, `clickByText()`, `fillInput()`, `extractSearchResults()` |
| [BrowserProfileManager.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/browser-runtime/BrowserProfileManager.ts) | Reads Chrome profile directory, launches `chrome.exe --profile-directory="Profile 2"` |
| [NavigationStateTracker.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/browser-runtime/NavigationStateTracker.ts) | Tracks URL, domain, depth, redirect chain with handler subscription |

---

## Phase 4 — Goal-Oriented Execution System
**Directory:** `src/main/core/goal-runtime/`

| File | Purpose |
|------|---------|
| [GoalExecutionRuntime.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/goal-runtime/GoalExecutionRuntime.ts) | Creates goals, executes step chains, routes to correct engine, handles failures |
| [SequentialActionPlanner.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/goal-runtime/SequentialActionPlanner.ts) | Decomposes NL goals into ordered `ActionStep[]` with dependency chains |
| [WorkflowGoalMemory.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/goal-runtime/WorkflowGoalMemory.ts) | Per-file JSON goal persistence with 24h TTL and pending resume |
| [ActionConfidenceEngine.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/goal-runtime/ActionConfidenceEngine.ts) | Scores each action 0–1 → recommends execute/confirm/retry/fallback/abort |

---

## Phase 7 — Safety & Stability
**Directories:** `src/main/core/hci/security/` & `src/main/core/system/`

| File | Purpose |
|------|---------|
| [FocusLockManager.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/hci/security/FocusLockManager.ts) | Locks UI input focus during automation. 60-second auto-release safety valve |
| [ProtectedRegionsManager.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/hci/security/ProtectedRegionsManager.ts) | Blocks banking domains, password managers, system-critical apps |
| [AutomationScheduler.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/system/AutomationScheduler.ts) | Priority queue preventing conflicting automations (critical tasks jump queue) |
| [AutomationTransactionLog.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/system/AutomationTransactionLog.ts) | JSONL append-log of every action with failure filtering and export |

---

## Modified Files

| File | What Changed |
|------|-------------|
| [IRISKernel.ts](file:///c:/Users/yugsu/Downloads/IRIS-AI-main/IRIS-AI-main/src/main/core/IRISKernel.ts) | Added 5 new boot engine blocks: `CognitiveRuntime_Accessibility`, `CognitiveRuntime_Application`, `CognitiveRuntime_Browser`, `CognitiveRuntime_Goals`, `CognitiveRuntime_Safety` |

---

## Complete File Count

| Phase | Files Created |
|-------|-------------|
| Phase 1 — App Cognition | 8 files |
| Phase 2 — Accessibility | 4 files |
| Phase 3 — Browser Runtime | 5 files |
| Phase 4 — Goal Execution | 4 files |
| Phase 7 — Safety | 4 files |
| **Total** | **25 new files** |

---

## The JioHotstar Fix — How It Works

```
User: "Open JioHotstar"
  → UniversalActionResolver: No active workflow → resolve fresh
  → GoalExecutionRuntime: Create goal + plan:
       Step 1: Open Chrome
       Step 2: Search Google for JioHotstar  ← sets active workflow
       Step 3: Click first result            ← pending

User: "Open first result"
  → UniversalActionResolver checks InteractionContinuityEngine FIRST
  → matchIntentToWorkflow("open first result") → TRUE (matches Step 3)
  → Returns ContinueWorkflow action
  → GoalExecutionRuntime.executeStep: DOMActionResolver.clickNthResult(1)
  → JioHotstar opens ✅  — No restart, no OCR, no coordinates
```

---

## Boot Sequence in IRISKernel

```
BOOT ORDER:
  1. EventBus
  2. PermissionManager
  3. LatencyProfiler
  4. FastPathExecutionLayer
  4a. HCI_Subsystems (Phase 2 HCI)
  4b. CognitiveRuntime_Accessibility  ← NEW
  4c. CognitiveRuntime_Application    ← NEW
  4d. CognitiveRuntime_Browser        ← NEW
  4e. CognitiveRuntime_Goals          ← NEW
  4f. CognitiveRuntime_Safety         ← NEW
  5.  MemoryEngine + ContextEngine + ExecutionEngine + AgentFramework (PARALLEL)
  6.  DesktopControlEngine
  7.  PlanningEngine
```
