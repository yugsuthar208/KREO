/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO FAST PATH EXECUTION LAYER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Ultra-fast reflex system for deterministic actions.
 * Intercepts raw input from the user (voice/text). If matched with a known reflex
 * action:
 *   1. Claims command ownership (FASTPATH_CLAIMED)
 *   2. Signals cancellation/interruption of conflicting Gemini turn
 *   3. Suppresses any later duplicate Gemini tool calls
 *   4. Executes FastPath
 *   5. Verifies outcome
 *   6. Completes ownership record (COMPLETED/FAILED) with metrics
 *
 * @module FastPathExecutionLayer
 * @author KREO Neural OS - Phase 3
 */

import { quickActionRegistry, QuickAction } from './QuickActionRegistry'
import { commandOwnershipManager } from '../ownership/CommandOwnershipManager'
import { TextActionSequenceParser } from '../actions/TextActionSequenceParser'

export interface FastPathExecutionResult {
  handled: boolean
  success: boolean
  verified?: boolean
  verificationLatencyMs?: number
  actionId?: string
  commandId: string
  utteranceId: string
  latencyMs?: number
  error?: string
  message?: string
}

class FastPathExecutionLayer {
  private static instance: FastPathExecutionLayer | null = null
  private readonly inFlight = new Map<string, Promise<FastPathExecutionResult>>()

  private constructor() {}

  public static getInstance(): FastPathExecutionLayer {
    if (!FastPathExecutionLayer.instance) {
      FastPathExecutionLayer.instance = new FastPathExecutionLayer()
    }
    return FastPathExecutionLayer.instance
  }

  /**
   * Executes a deterministic action with strict command ownership enforcement.
   *
   * Flow:
   * 1. Detect deterministic match (single action or exact text action sequence).
   * 2. Claim ownership (FASTPATH_CLAIMED).
   * 3. Invoke onClaimed callback (to interrupt conflicting Gemini turn).
   * 4. Suppress later duplicate Gemini tool calls (handled by CommandOwnershipManager).
   * 5. Execute FastPath handler.
   * 6. Verify result & mark complete with metrics.
   */
  public executeWithOwnership(
    query: string,
    utteranceId?: string,
    commandId?: string,
    onClaimed?: () => Promise<void> | void
  ): Promise<FastPathExecutionResult> {
    const uId = utteranceId || commandOwnershipManager.generateId('utt')
    const cId = commandId || commandOwnershipManager.generateId('cmd')
    const record = commandOwnershipManager.getCommandByUtterance(uId) || commandOwnershipManager.getCommand(cId)
    const executionId = record?.commandId || cId
    const existing = this.inFlight.get(executionId)
    if (existing) return existing
    if (record?.owner === 'FASTPATH' && record.finalStatus) {
      return Promise.resolve({
        handled: true,
        success: record.finalStatus === 'COMPLETED',
        verified: record.result?.verified === true,
        verificationLatencyMs: record.result?.verificationLatencyMs,
        commandId: record.commandId,
        utteranceId: uId,
        actionId: record.actionId,
        message: record.result?.message,
        error: record.error
      })
    }
    const run = this.executeCommand(query, uId, cId, onClaimed)
    this.inFlight.set(executionId, run)
    void run.finally(() => {
      if (this.inFlight.get(executionId) === run) this.inFlight.delete(executionId)
    }).catch(() => {})
    return run
  }

  private async executeCommand(
    query: string,
    utteranceId?: string,
    commandId?: string,
    onClaimed?: () => Promise<void> | void
  ): Promise<FastPathExecutionResult> {
    const uId = utteranceId || commandOwnershipManager.generateId('utt')
    const cId = commandId || commandOwnershipManager.generateId('cmd')

    // Find deterministic action in registry
    let action: QuickAction | undefined = quickActionRegistry.findActionByAlias(query)

    // Check for deterministic text & action sequence (Phase 6)
    if (!action) {
      const parsed = TextActionSequenceParser.parse(query)
      if (parsed && parsed.isDictated && parsed.actions.length > 0) {
        action = {
          id: 'execute_sequence',
          description: `Execute deterministic sequence (${parsed.actions.length} action(s))`,
          aliases: [query],
          handler: async () => {
            if (parsed.targetApp) {
              const { ActionTargetClassifier } = await import('../../logic/ActionTargetClassifier')
              const { launchNativeApp } = await import('../../logic/app-launcher')
              const cls = ActionTargetClassifier.classify(parsed.targetApp)
              await launchNativeApp(
                cls.target || parsed.targetApp,
                cls.appCommand || `start ${parsed.targetApp}`,
                cls.processName || `${parsed.targetApp.toLowerCase()}.exe`
              )
              await new Promise((r) => setTimeout(r, 600))
            }
            const { executeCancellableSequence } = await import('../../logic/ghost-control')
            const res = await executeCancellableSequence(parsed.actions, undefined, parsed.targetApp)
            return res.success
          }
        }
      }
    }

    // Check for single UI click (e.g. "Click Submit", "Click OK", "Click Cancel")
    if (!action) {
      const clickMatch = query.trim().match(/^(?:click|tap)(?:\s+on)?(?:\s+the)?\s+([a-zA-Z0-9_\-\s]{1,30})\.?$/i)
      if (clickMatch && !/\b(?:and|then|after|if)\b/i.test(clickMatch[1])) {
        const targetElement = clickMatch[1].trim()
        action = {
          id: `click_${targetElement.toLowerCase().replace(/\s+/g, '_')}`,
          description: `Click element "${targetElement}"`,
          aliases: [query],
          handler: async () => {
            const { nativeUIAccessibilityBridge } = await import('../hci/vision/NativeUIAccessibilityBridge')
            const { windowsUIAProvider } = await import('../screen/WindowsUIAProvider')
            const { actionVerificationEngine } = await import('../hci/recovery/ActionVerificationEngine')
            const element = await nativeUIAccessibilityBridge.findElementByName(targetElement)
            if (!element || !element.pid || !element.hwnd || !element.identity || !element.automationId) {
              return { success: false, verified: false, error: 'ELEMENT_NOT_FOUND_OR_INCOMPLETE_IDENTITY' }
            }
            const treeBefore = await nativeUIAccessibilityBridge.getActiveWindowUITree(false) || undefined
            const res = await windowsUIAProvider.invokeElement({ 
              hwnd: element.hwnd, 
              pid: element.pid, 
              automationId: element.automationId, 
              identity: element.identity 
            })
            if (!res.success) return { success: false, verified: false, error: res.error || 'INVOCATION_FAILED' }
            // Independent postcondition verification for click
            const verified = await actionVerificationEngine.verifyClickSuccess(targetElement, treeBefore)
            return { success: true, verified, error: verified ? undefined : 'POSTCONDITION_NOT_ESTABLISHED' }
          }
        }
      }
    }

    // Check for semantic typing (e.g. "type hello into search", "set username to bob")
    if (!action) {
      const typeMatch = query.trim().match(/^(?:type|set)\s+(?:\"([^\"]+)\"|'([^']+)'|([^\s]+))\s+(?:into|in|to)\s+(?:\s+the)?\s*([a-zA-Z0-9_\-\s]{1,30})\.?$/i)
      if (typeMatch) {
        const textToType = typeMatch[1] || typeMatch[2] || typeMatch[3]
        const targetElement = (typeMatch[4] || '').trim()
        action = {
          id: `set_${targetElement.toLowerCase().replace(/\s+/g, '_')}`,
          description: `Set element "${targetElement}" to "${textToType}"`,
          aliases: [query],
          handler: async () => {
            const { nativeUIAccessibilityBridge } = await import('../hci/vision/NativeUIAccessibilityBridge')
            const { windowsUIAProvider } = await import('../screen/WindowsUIAProvider')
            const element = await nativeUIAccessibilityBridge.findElementByName(targetElement)
            if (!element || !element.pid || !element.hwnd || !element.identity || !element.automationId) {
              return { success: false, verified: false, error: 'ELEMENT_NOT_FOUND_OR_INCOMPLETE_IDENTITY' }
            }
            const res = await windowsUIAProvider.setElementValue({ 
              hwnd: element.hwnd, 
              pid: element.pid, 
              automationId: element.automationId, 
              identity: element.identity 
            }, textToType)
            return { success: res.success, verified: res.verified, error: res.error }
          }
        }
      }
    }

    let actionResultMessage: string | undefined

    // Check for browser deterministic intent (Phase 9)
    if (!action) {
      const { browserIntentParser } = await import('../browser/BrowserIntentParser')
      const { BrowserIntentCategory } = await import('../browser/BrowserTypes')
      const intent = browserIntentParser.parse(query)
      if (intent && intent.category !== BrowserIntentCategory.UNKNOWN) {
        action = {
          id: `browser_${intent.category.toLowerCase()}`,
          description: `Browser ${intent.category}: ${intent.rawQuery}`,
          aliases: [query],
          handler: async () => {
            const { browserTaskEngine } = await import('../browser/BrowserTaskEngine')
            const res = await browserTaskEngine.execute(intent, { utteranceId: uId, commandId: cId })
            actionResultMessage = res.message
            return { success: res.success, verified: res.success && res.verified, message: res.message }
          }
        }
      }
    }

    // Check for Phase 10 Authoritative Global Automation Kill Switch
    if (!action) {
      const { activeTaskManager } = await import('../tasks/ActiveTaskManager')
      if (activeTaskManager.isGlobalStopCommand(query)) {
        action = {
          id: 'stop_all_processes',
          description: 'Authoritative Global Automation Stop',
          aliases: [query],
          handler: async () => {
            const count = activeTaskManager.stopAllKreoAutomation('User commanded global stop')
            actionResultMessage = `Stopped ${count} active automation task(s).`
            return true
          }
        }
      }
    }

    // Check for Phase 10 Live Sports Query
    if (!action) {
      const { sportsIntentParser } = await import('../sports/SportsIntentParser')
      const sIntent = sportsIntentParser.parse(query)
      if (sIntent) {
        action = {
          id: 'sports_query',
          description: `Live Sports: ${sIntent.sport} (${sIntent.category})`,
          aliases: [query],
          handler: async () => {
            const { sportsDataProvider } = await import('../sports/SportsDataProvider')
            const sRes = await sportsDataProvider.getSportsData(sIntent)
            actionResultMessage = sRes.summary
            return sRes.success
          }
        }
      }
    }

    // Check for Phase 10 Universal Internet Data Query (Single-action only, reject multi-step intents)
    if (!action && !/\b(and\s+then|then|after\s+that|and)\b/i.test(query)) {
      const { internetQueryRouter } = await import('../internet/InternetQueryRouter')
      const { InternetSubCategory } = await import('../internet/InternetTypes')
      const iQuery = internetQueryRouter.route(query)
      if (iQuery && iQuery.subCategory !== InternetSubCategory.RESEARCH) {
        action = {
          id: 'internet_query',
          description: `Internet Data: ${iQuery.category} (${iQuery.subCategory})`,
          aliases: [query],
          handler: async () => {
            const { internetDataProvider } = await import('../internet/InternetDataProvider')
            const iRes = await internetDataProvider.fetch(iQuery)
            actionResultMessage = iRes.summary
            return iRes.success
          }
        }
      }
    }

    if (!action) {
      return {
        handled: false,
        success: false,
        commandId: cId,
        utteranceId: uId,
        error: 'NO_DETERMINISTIC_ACTION_MATCHED'
      }
    }

    console.log(`[FastPath] ⚡ Deterministic match found: ${action.id} for "${query}" (cmd: ${cId}, utt: ${uId})`)

    // STEP 1: Claim ownership before executing anything!
    const claim = commandOwnershipManager.claimCommand(cId, uId, 'FASTPATH', action.id, query)
    if (!claim.success) {
      console.warn(`[FastPath] 🚫 Execution blocked by ownership conflict: ${claim.reason}`)
      return {
        handled: false,
        success: false,
        actionId: action.id,
        commandId: cId,
        utteranceId: uId,
        error: claim.reason
      }
    }

    console.log('[FASTPATH] LOCAL_ROUTE_CLAIMED')

    // STEP 2: Interrupt/cancel conflicting Gemini turn via callback
    if (onClaimed) {
      try {
        await onClaimed()
      } catch (err) {
        console.warn('[FastPath] onClaimed callback warning:', err)
      }
    }

    // STEP 3: Suppress later duplicate Gemini tool calls:
    // Any Gemini tool call for this utteranceId/commandId will now be intercepted
    // by commandOwnershipManager.shouldSuppressGeminiTool!

    // STEP 4: Execute FastPath
    commandOwnershipManager.markExecutionStart(cId)
    const startTime = Date.now()
    let success = false
    let verified = false
    let verificationLatencyMs: number | undefined
    let executionError: string | undefined

    try {
      const outcome = await action.handler()
      success = typeof outcome === 'boolean' ? outcome : outcome.success
      verified = typeof outcome !== 'boolean' && success && outcome.verified === true
      if (typeof outcome !== 'boolean') {
        verificationLatencyMs = outcome.verificationLatencyMs
        actionResultMessage = outcome.message || actionResultMessage
        executionError = outcome.error
      }
      if (success && action.verify) {
        const verificationStart = performance.now()
        try {
          const evidence = await action.verify()
          verified = evidence.verified === true && evidence.method.trim().length > 0
        } catch {
          verified = false
          executionError = 'VERIFICATION_FAILED: Action outcome could not be established; do not retry blindly.'
        }
        verificationLatencyMs = performance.now() - verificationStart
      }
      const latency = Date.now() - startTime

      // STEP 5: Verify where appropriate
      if (success) {
        console.log(`[FastPath] ⚡ Executed ${action.id} in ${latency}ms (Success: true)`)
      } else {
        console.warn(`[FastPath] ⚠️ Handler for ${action.id} returned false in ${latency}ms`)
        executionError ||= 'Handler returned false'
      }

      // STEP 6: Complete
      commandOwnershipManager.markExecutionEnd(cId, success, {
        latencyMs: latency,
        verified,
        verificationLatencyMs,
        message: actionResultMessage || action.description
      }, executionError)
      console.log('[FASTPATH] LOCAL_ROUTE_COMPLETED')

      return {
        handled: true,
        success,
        verified,
        verificationLatencyMs,
        actionId: action.id,
        commandId: cId,
        utteranceId: uId,
        latencyMs: latency,
        message: actionResultMessage || action.description,
        error: executionError
      }
    } catch (err: any) {
      const latency = Date.now() - startTime
      executionError = err?.message || String(err)
      console.error(`[FastPath] ❌ Error executing ${action.id}:`, err)

      commandOwnershipManager.markExecutionEnd(cId, false, { latencyMs: latency }, executionError)

      return {
        handled: true,
        success: false,
        verified: false,
        actionId: action.id,
        commandId: cId,
        utteranceId: uId,
        latencyMs: latency,
        message: actionResultMessage,
        error: executionError
      }
    }
  }

  /**
   * Attempts to execute a raw user query instantly if it maps to a known Quick Action.
   * Maintains backward compatibility for existing callers while enforcing ownership.
   *
   * @param query The raw user text/voice input
   * @param utteranceId Optional utterance ID
   * @param commandId Optional command ID
   * @returns boolean true if the action was handled by the fast path, false otherwise.
   */
  public async executeIfDeterministic(
    query: string,
    utteranceId?: string,
    commandId?: string
  ): Promise<boolean> {
    const result = await this.executeWithOwnership(query, utteranceId, commandId)
    return result.handled && result.success
  }

  /**
   * Boot sequence for the FastPath engine.
   */
  public async boot(): Promise<void> {
    console.log('[FastPath] ⚡ Execution Layer initialized with Command Ownership protection.')
  }
}

export const fastPathExecutionLayer = FastPathExecutionLayer.getInstance()
export default fastPathExecutionLayer
