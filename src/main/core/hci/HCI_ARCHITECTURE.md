# KREO AI OS — Human-Computer Interaction (HCI) Architecture

This directory (`src/main/core/hci/`) contains the Phase 3 Hybrid Cognitive Automation architecture. These engines upgrade KREO from a simple automation script into a persistent, human-like autonomous operating runtime capable of secure, verified desktop interactions.

## 1. Safety, Sandbox, & Boundaries (`/security`)
* **`ExecutionSandbox.ts`**: The execution sandbox. Restricts dangerous commands, filesystem scope, blocks infinite loops, and isolates automation tasks.
* **`AutomationScopeManager.ts`**: Defines the automation boundaries (which apps, folders, monitors, websites KREO is allowed to touch).
* **`AutonomyModeManager.ts`**: Enforces autonomy levels (Level 0: Manual to Level 3: Full Autonomy).
* **`AutonomySafetyManager.ts`**: Emergency kill switch, dangerous action blocking, and execution replay logs.

## 2. State & Control Flow Orchestration (`/state`)
* **`InteractionStateMachine.ts`**: Rigid state machine for the interaction loop (IDLE, OBSERVING, PLANNING, MOVING_CURSOR, TYPING, VERIFYING, RECOVERING, FAILED, PAUSED).
* **`AutonomousInteractionLoop.ts`**: The closed-loop reasoning system orchestrating the state machine.
* **`ExecutionBehaviorProfile.ts`**: System-level toggle between MACHINE MODE (ultra-fast, no delays) and HUMAN MODE (realistic movement, hover pauses).
* **`HumanBehaviorSimulation.ts`**: Generates realistic delays, bezier mouse movements, and adaptive typing (used when in HUMAN MODE).
* **`TaskWatchdog.ts`**: Continuous watchdog detecting stuck loops, frozen automation, and deadlocks.

## 3. Sensing & Hybrid Vision (`/vision`)
* **`NativeUIAccessibilityBridge.ts`**: Primary sensing engine using Windows UI Automation, Electron accessibility tree, and DOM extraction. Fast and reliable.
* **`ScreenDiffEngine.ts`**: Performance optimizer. Analyzes only changed screen regions to avoid continuous full-screen OCR.
* **`UIElementMemory.ts`**: Caches button locations, layouts, and app regions to bypass repeated vision scans.
* **`ComputerVisionLoop.ts`**: The 200–500ms visual loop (Screen Capture → Diff → OCR/UI Detection → Graph Update). Vision is treated as a fallback when Native APIs fail.
* **`DesktopAwarenessEngine.ts`**: Tracks focused apps, open windows, dialogs, and monitor states.
* **`DisplayTopologyManager.ts`**: Maps multi-monitor displays, active monitor tracking, and cursor constraints.

## 4. Desktop Interaction Engines (`/control` & `/ApplicationProfiles`)
* **`MouseControlEngine.ts`**: Smooth cursor control (via `@nut-tree-fork/nut-js`), bezier paths, hover, drag-and-drop.
* **`KeyboardControlEngine.ts`**: Typing simulation, hotkeys (Ctrl+C/V, Alt+Tab), machine-speed vs human-speed.
* **`ScrollControlEngine.ts`**: Adaptive smooth scrolling and viewport tracking.
* **`WindowControlEngine.ts`**: Tiling, resizing, maximizing, and multi-monitor switching.
* **`ApplicationProfiles/*`**: App-specific rulesets (e.g., `ChromeProfile.ts`, `VSCodeProfile.ts`) teaching KREO internal shortcuts and layouts.

## 5. Resilience, Verification & Recovery (`/recovery`)
* **`ActionVerificationEngine.ts`**: Visually or natively verifies that an action succeeded (e.g., did the modal close? did the URL change?).
* **`ActionRecoveryEngine.ts`**: Intelligently changes strategy or retries if a click misses or a load hangs.
* **`StartupRecoveryManager.ts`**: Restores memory, context, and active agents when KREO auto-launches on PC boot.
* **`WorkflowContinuationEngine.ts`**: Saves execution graphs to disk so interrupted tasks resume after a system reboot.
* **`PowerStateManager.ts`**: Manages Sleep, Hibernate, Restart, Shutdown.

## 6. Resource Management (`/system`)
* **`ResourceOptimizationManager.ts`**: Dynamically throttles OCR, frame capture, and agent polling based on system CPU/RAM/GPU and battery levels to prevent overheating and lag.
