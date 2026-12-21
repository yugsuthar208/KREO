/**
 * ExecutionOrchestrator — KREO Execution Subsystem
 *
 * Central coordinator for multi-step command execution with automatic
 * error recovery. Registers all IPC handlers for both the Execution Engine
 * and Vision Engine subsystems.
 *
 * Exports singleton + registerExecutionEngine() for main process bootstrap.
 */

import { ipcMain } from 'electron'

import { shellExecutionEngine } from './ShellExecutionEngine'
import { retryRecoveryEngine } from './RetryRecoveryEngine'
import { screenCaptureEngine } from '../vision/ScreenCaptureEngine'
import { ocrProcessor } from '../vision/OCRProcessor'
import { errorDetectionEngine } from '../vision/ErrorDetectionEngine'
import { uiElementDetector } from '../vision/UIElementDetector'

import type { ExecutionResult } from './ShellExecutionEngine'

// ─── Types ───────────────────────────────────────────────────────────────────

/** A single step in a multi-command workflow */
interface WorkflowStep {
  readonly command: string
  readonly cwd?: string
  readonly description: string
  readonly continueOnError?: boolean
}

/** Result of an individual step within a workflow */
interface StepResult {
  readonly step: WorkflowStep
  readonly result: ExecutionResult
}

/** Complete workflow execution result */
interface WorkflowResult {
  readonly steps: StepResult[]
  readonly overallSuccess: boolean
  readonly totalDuration: number
}

// ─── Engine ──────────────────────────────────────────────────────────────────

class ExecutionOrchestrator {
  private initialized = false

  // ─── Lifecycle ─────────────────────────────────────────────────────────

  /**
   * Boots up the orchestrator and all child engines.
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    console.log('[ExecutionOrchestrator] INITIALIZING SUBSYSTEMS...')

    // Pre-warm OCR worker in background (non-blocking)
    ocrProcessor.initialize().catch((err) => {
      console.warn(`[ExecutionOrchestrator] OCR pre-warm failed (non-critical): ${err.message}`)
    })

    this.initialized = true
    console.log('[ExecutionOrchestrator] ALL SUBSYSTEMS ONLINE')
  }

  // ─── Single Command Execution ──────────────────────────────────────────

  /**
   * Executes a single command with automatic failure analysis and recovery.
   * If the command fails, the retry/recovery engine attempts to fix and re-run.
   * @param command Shell command to execute
   * @param cwd Optional working directory
   * @param timeout Optional timeout in ms
   * @returns Execution result (may be the recovery result if original failed)
   */
  async executeSingle(
    command: string,
    cwd?: string,
    timeout?: number
  ): Promise<ExecutionResult> {
    try {
      const result = await shellExecutionEngine.execute(command, cwd, timeout)

      if (result.success) return result

      // Attempt auto-recovery
      console.log('[ExecutionOrchestrator] Command failed — analyzing for recovery...')
      const strategy = await retryRecoveryEngine.analyzeFailure(result)

      if (strategy) {
        console.log(
          `[ExecutionOrchestrator] Recovery strategy: ${strategy.type} — "${strategy.description}"`
        )

        const recoveryResult = await retryRecoveryEngine.executeRecovery(strategy, cwd)

        if (recoveryResult.success && strategy.type !== 'retry') {
          // Recovery succeeded — now retry the original command
          console.log('[ExecutionOrchestrator] Recovery succeeded — retrying original command...')
          return shellExecutionEngine.execute(command, cwd, timeout)
        }

        // If it was a simple retry, the recovery result IS the retry
        return recoveryResult
      }

      // No recovery available — return original failure
      return result
    } catch (error: any) {
      const msg = error?.message || 'Unknown execution error'
      console.error(`[ExecutionOrchestrator] executeSingle failed: ${msg}`)

      return {
        stdout: '',
        stderr: msg,
        exitCode: -1,
        duration: 0,
        success: false,
        command
      }
    }
  }

  // ─── Workflow Execution ────────────────────────────────────────────────

  /**
   * Executes a sequence of workflow steps in order.
   * Supports `continueOnError` per step to control pipeline behavior.
   * Each step gets automatic recovery attempts on failure.
   * @param steps Ordered array of workflow steps
   * @returns Complete workflow result with per-step outcomes
   */
  async executeWorkflow(steps: WorkflowStep[]): Promise<WorkflowResult> {
    const startTime = Date.now()
    const stepResults: StepResult[] = []
    let overallSuccess = true

    // Reset recovery counters for a fresh workflow
    retryRecoveryEngine.resetCounters()

    console.log(
      `[ExecutionOrchestrator] WORKFLOW STARTED — ${steps.length} step(s)`
    )

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]

      console.log(
        `[ExecutionOrchestrator] Step ${i + 1}/${steps.length}: ${step.description}`
      )

      const result = await this.executeSingle(step.command, step.cwd)

      stepResults.push({ step, result })

      if (!result.success) {
        overallSuccess = false

        if (!step.continueOnError) {
          console.error(
            `[ExecutionOrchestrator] Step ${i + 1} FAILED (halting workflow): ${step.description}`
          )
          break
        }

        console.warn(
          `[ExecutionOrchestrator] Step ${i + 1} FAILED (continuing): ${step.description}`
        )
      } else {
        console.log(`[ExecutionOrchestrator] Step ${i + 1} COMPLETED`)
      }
    }

    const totalDuration = Date.now() - startTime

    console.log(
      `[ExecutionOrchestrator] WORKFLOW ${overallSuccess ? 'COMPLETED' : 'FAILED'} — ` +
        `${stepResults.length}/${steps.length} steps executed in ${totalDuration}ms`
    )

    return { steps: stepResults, overallSuccess, totalDuration }
  }

  // ─── IPC Registration ─────────────────────────────────────────────────

  /**
   * Registers all IPC handlers for the Execution Engine and Vision Engine.
   * Call once during app.whenReady() bootstrap.
   */
  registerIPCHandlers(): void {
    // ─── Execution Handlers ────────────────────────────────────────────

    ipcMain.handle('exec-run-command', async (_event, { command, cwd, timeout }) => {
      try {
        return await this.executeSingle(command, cwd, timeout)
      } catch (error: any) {
        return {
          stdout: '',
          stderr: error?.message || 'IPC execution error',
          exitCode: -1,
          duration: 0,
          success: false,
          command: command || ''
        }
      }
    })

    ipcMain.handle('exec-run-workflow', async (_event, { steps }) => {
      try {
        return await this.executeWorkflow(steps || [])
      } catch (error: any) {
        return {
          steps: [],
          overallSuccess: false,
          totalDuration: 0,
          error: error?.message || 'IPC workflow error'
        }
      }
    })

    ipcMain.handle('exec-get-running', async () => {
      try {
        return shellExecutionEngine.getRunningProcesses()
      } catch (error: any) {
        return []
      }
    })

    ipcMain.handle('exec-kill-process', async (_event, { pid }) => {
      try {
        return shellExecutionEngine.killProcess(pid)
      } catch (error: any) {
        return false
      }
    })

    ipcMain.handle('exec-analyze-error', async (_event, { result }) => {
      try {
        return await retryRecoveryEngine.analyzeFailure(result)
      } catch (error: any) {
        return null
      }
    })

    // ─── Vision Handlers ───────────────────────────────────────────────

    ipcMain.handle('vision-capture-screen', async () => {
      try {
        const buffer = await screenCaptureEngine.captureScreen()
        // Return as base64 for IPC transport (Buffers don't serialize well over IPC)
        return {
          success: true,
          data: buffer.toString('base64'),
          timestamp: Date.now()
        }
      } catch (error: any) {
        return {
          success: false,
          error: error?.message || 'Screen capture failed',
          data: null,
          timestamp: Date.now()
        }
      }
    })

    ipcMain.handle('vision-ocr-screen', async () => {
      try {
        // Capture screen first
        const buffer = await screenCaptureEngine.captureScreen()
        // Run OCR
        const ocrResult = await ocrProcessor.extractText(buffer)
        return { success: true, ...ocrResult }
      } catch (error: any) {
        return {
          success: false,
          error: error?.message || 'OCR failed',
          text: '',
          confidence: 0,
          blocks: []
        }
      }
    })

    ipcMain.handle('vision-detect-errors', async () => {
      try {
        const buffer = await screenCaptureEngine.captureScreen()
        const analysis = await errorDetectionEngine.analyzeScreen(buffer)
        return { success: true, ...analysis }
      } catch (error: any) {
        return {
          success: false,
          error: error?.message || 'Error detection failed',
          hasErrors: false,
          errors: [],
          rawText: ''
        }
      }
    })

    ipcMain.handle('vision-find-element', async (_event, { description }) => {
      try {
        // Capture → OCR → Detect Elements → Find
        const buffer = await screenCaptureEngine.captureScreen()
        const ocrResult = await ocrProcessor.extractText(buffer)
        const elements = uiElementDetector.detectElements(ocrResult)
        const found = uiElementDetector.findElement(elements, description)

        return {
          success: true,
          element: found,
          totalElements: elements.length
        }
      } catch (error: any) {
        return {
          success: false,
          error: error?.message || 'Element search failed',
          element: null,
          totalElements: 0
        }
      }
    })

    console.log('[ExecutionOrchestrator] ALL IPC HANDLERS REGISTERED')
  }
}

// ─── Singleton & Registration ────────────────────────────────────────────────

export const executionOrchestrator = new ExecutionOrchestrator()

/**
 * Bootstrap function for the main process.
 * Initializes the orchestrator and registers all IPC handlers.
 * Call in app.whenReady() block.
 */
export function registerExecutionEngine(): void {
  executionOrchestrator.initialize().catch((err) => {
    console.error(`[registerExecutionEngine] Initialization error: ${err.message}`)
  })
  executionOrchestrator.registerIPCHandlers()
  console.log('[registerExecutionEngine] EXECUTION ENGINE ONLINE')
}

export default ExecutionOrchestrator
export type { WorkflowStep, WorkflowResult, StepResult }
