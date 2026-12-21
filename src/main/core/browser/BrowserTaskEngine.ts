/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — BROWSER TASK EXECUTION ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * High-performance orchestrator for web automation and browser intelligence.
 * Coordinates:
 *   - BrowserIntentParser (<5ms deterministic classification)
 *   - BrowserConnectionManager (dedicated CDP port 9222 / host Chrome profile)
 *   - BrowserActionEngine (grounded DOM + accessibility state + atomic actions)
 *   - Specialized Adapters (YouTubeAdapter for 0-click playback, GoogleAdapter)
 *   - ActiveTaskManager integration (instant cancellation on "STOP" command)
 *
 * Guarantees:
 *   - Verification before declaring success
 *   - No fake completions (never stop at search results when asked to play)
 *   - Sub-10ms deterministic routing for TIER_1 and TIER_2 browser tasks
 *   - Real AbortSignal listening for mid-task cancellation
 *
 * @module BrowserTaskEngine
 * @author KREO Neural OS — Phase 9
 */

import { browserActionEngine } from './BrowserActionEngine'
import { browserConnectionManager } from './BrowserConnectionManager'
import { browserIntentParser } from './BrowserIntentParser'
import { youTubeAdapter } from './adapters/YouTubeAdapter'
import { googleAdapter } from './adapters/GoogleAdapter'
import {
  BrowserActionResult,
  BrowserFailureReason,
  BrowserIntentCategory,
  ParsedBrowserIntent
} from './BrowserTypes'
import { activeTaskManager } from '../tasks/ActiveTaskManager'

export interface BrowserTaskExecutionOptions {
  utteranceId?: string
  commandId?: string
  timeoutMs?: number
}

export class BrowserTaskEngine {
  private static instance: BrowserTaskEngine | null = null

  private constructor() {}

  public static getInstance(): BrowserTaskEngine {
    if (!BrowserTaskEngine.instance) {
      BrowserTaskEngine.instance = new BrowserTaskEngine()
    }
    return BrowserTaskEngine.instance
  }

  /**
   * Main entry point: Executes a user query or pre-parsed browser intent.
   */
  public async execute(
    queryOrIntent: string | ParsedBrowserIntent,
    options?: BrowserTaskExecutionOptions
  ): Promise<BrowserActionResult> {
    const startTime = Date.now()

    // 1. Resolve Intent
    const intent: ParsedBrowserIntent =
      typeof queryOrIntent === 'string'
        ? browserIntentParser.parse(queryOrIntent)
        : queryOrIntent

    console.log('[BROWSER] TASK_START')
    console.log(
      `[WEB] TASK_START: Category="${intent.category}", Raw="${intent.rawQuery.substring(0, 60)}" (confidence: ${intent.confidence})`
    )

    // 2. Register with ActiveTaskManager for real cancellation support
    const taskTarget = intent.targetUrl || intent.searchQuery || intent.category
    const task = activeTaskManager.createTask({
      type: 'BROWSER',
      target: taskTarget,
      currentAction: `Executing ${intent.category}: ${intent.rawQuery.substring(0, 40)}`,
      cancellable: true,
      maxDurationMs: options?.timeoutMs || 30000,
      utteranceId: options?.utteranceId,
      commandId: options?.commandId
    })

    activeTaskManager.startTask(task.taskId)

    // Check cancellation helper
    const checkCancelled = (): boolean => {
      return task.abortController.signal.aborted || task.cancellationRequested
    }

    try {
      if (checkCancelled()) {
        activeTaskManager.cancelTask(task.taskId, 'Cancelled before execution start')
        return {
          success: false,
          action: intent.category.toLowerCase(),
          durationMs: Date.now() - startTime,
          verified: false,
          message: 'Task cancelled by user before execution.',
          failureReason: BrowserFailureReason.CANCELLED
        }
      }

      let result: BrowserActionResult

      // ───────────────────────────────────────────────────────────────────────
      // DISPATCH BY INTENT CATEGORY
      // ───────────────────────────────────────────────────────────────────────
      switch (intent.category) {
        case BrowserIntentCategory.PLAY_MEDIA: {
          activeTaskManager.updateProgress(task.taskId, 20, 'Opening media / YouTube...')

          if (intent.mediaAction === 'pause' || intent.mediaAction === 'resume') {
            result = await browserActionEngine.playMedia()
          } else {
            // Full YouTube direct playback pipeline
            result = await youTubeAdapter.play({
              query: intent.searchQuery || intent.rawQuery,
              songTitle: intent.songOrVideoTitle,
              artist: intent.artist,
              isGenericMusic: intent.isGenericMusicRequest,
              isSadSong: /\bsad\b/i.test(intent.rawQuery)
            })
          }
          break
        }

        case BrowserIntentCategory.SEARCH: {
          activeTaskManager.updateProgress(task.taskId, 25, `Searching ${intent.searchEngine || 'Google'}...`)

          if (intent.searchEngine === 'youtube') {
            const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(intent.searchQuery || intent.rawQuery)}`
            result = await browserActionEngine.navigate(ytSearchUrl, 'youtube.com')
          } else {
            result = await googleAdapter.execute({
              query: intent.searchQuery || intent.rawQuery,
              showOptionsOnly: intent.showOptionsOnly ?? true
            })
          }
          break
        }

        case BrowserIntentCategory.OPEN_RESULT: {
          activeTaskManager.updateProgress(task.taskId, 30, 'Opening search result...')

          if (intent.searchQuery) {
            // Open result for a given search query directly on Google
            result = await googleAdapter.execute({
              query: intent.searchQuery,
              openFirstResult: true,
              resultIndex: intent.resultIndex ?? 0
            })
          } else {
            // Open result from currently active search page
            const state = await browserActionEngine.getState()
            const results = state.searchResults || []
            const targetIdx = intent.resultIndex ?? 0

            if (results[targetIdx]) {
              result = await browserActionEngine.navigate(results[targetIdx].url)
              result.message = `Opened result #${targetIdx + 1}: ${results[targetIdx].title}`
            } else if (results.length > 0) {
              result = await browserActionEngine.navigate(results[0].url)
              result.message = `Requested index not found; opened top result: ${results[0].title}`
            } else {
              result = {
                success: false,
                action: 'open_result',
                durationMs: Date.now() - startTime,
                verified: false,
                message: 'No search results available on the active page to open.',
                failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND
              }
            }
          }
          break
        }

        case BrowserIntentCategory.NAVIGATE: {
          activeTaskManager.updateProgress(task.taskId, 25, `Navigating to ${intent.targetUrl}...`)
          const url = intent.targetUrl || 'https://google.com'
          result = await browserActionEngine.navigate(url, intent.domain)
          break
        }

        case BrowserIntentCategory.CLICK: {
          activeTaskManager.updateProgress(task.taskId, 30, `Clicking "${intent.targetElementText}"...`)
          result = await browserActionEngine.click({
            text: intent.targetElementText,
            role: intent.targetElementRole
          })
          break
        }

        case BrowserIntentCategory.TYPE: {
          activeTaskManager.updateProgress(task.taskId, 30, `Typing text...`)
          result = await browserActionEngine.type(
            {
              text: intent.targetElementText,
              role: intent.targetElementRole || 'textbox'
            },
            intent.exactTextToType || ''
          )
          break
        }

        case BrowserIntentCategory.SELECT: {
          activeTaskManager.updateProgress(task.taskId, 30, `Selecting "${intent.selectOption}"...`)
          result = await browserActionEngine.select(
            {
              text: intent.targetElementText,
              role: 'combobox'
            },
            intent.selectOption || ''
          )
          break
        }

        case BrowserIntentCategory.SCROLL: {
          activeTaskManager.updateProgress(task.taskId, 40, `Scrolling ${intent.scrollDirection}...`)
          result = await browserActionEngine.scroll(
            intent.scrollDirection || 'down',
            intent.scrollAmount || 500
          )
          break
        }

        case BrowserIntentCategory.PAGE_INSPECTION: {
          activeTaskManager.updateProgress(task.taskId, 50, 'Inspecting page...')
          const state = await browserActionEngine.getState(true)
          const clickableSummary = state.elements
            .filter((e) => e.clickable)
            .slice(0, 10)
            .map((e) => `[${e.role}] "${e.text || e.ariaLabel || e.id}"`)
            .join(', ')

          result = {
            success: true,
            action: 'page_inspection',
            durationMs: Date.now() - startTime,
            verified: true,
            message: `Page: "${state.title}" (${state.url})\nInteractive items: ${state.elements.length} elements detected. ${clickableSummary}`,
            data: {
              url: state.url,
              title: state.title,
              domain: state.domain,
              media: state.mediaState,
              searchResultsCount: state.searchResults?.length || 0
            }
          }
          break
        }

        case BrowserIntentCategory.FIND: {
          activeTaskManager.updateProgress(task.taskId, 40, `Finding "${intent.targetElementText}"...`)
          const state = await browserActionEngine.getState(true)
          const searchText = (intent.targetElementText || '').toLowerCase()
          const matched = state.elements.filter((e) =>
            (e.text || '').toLowerCase().includes(searchText) ||
            (e.ariaLabel || '').toLowerCase().includes(searchText)
          )

          if (matched.length > 0) {
            result = {
              success: true,
              action: 'find_element',
              durationMs: Date.now() - startTime,
              verified: true,
              message: `Found ${matched.length} element(s) matching "${intent.targetElementText}": ${matched.map((m) => `[${m.role}] "${m.text || m.ariaLabel}"`).slice(0, 5).join('; ')}`,
              data: matched.slice(0, 5)
            }
          } else {
            result = {
              success: false,
              action: 'find_element',
              durationMs: Date.now() - startTime,
              verified: false,
              message: `Could not find any element matching "${intent.targetElementText}" on this page.`,
              failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND
            }
          }
          break
        }

        case BrowserIntentCategory.MULTI_STEP_WEB_TASK: {
          activeTaskManager.updateProgress(task.taskId, 10, 'Executing multi-step web task...')
          if (!intent.steps || intent.steps.length === 0) {
            result = {
              success: false,
              action: 'multi_step',
              durationMs: Date.now() - startTime,
              verified: false,
              message: 'No steps defined for multi-step task.',
              failureReason: BrowserFailureReason.ACTION_FAILED
            }
            break
          }

          let lastStepResult: BrowserActionResult = {
            success: true,
            action: 'init',
            durationMs: 0,
            verified: true,
            message: 'Started'
          }

          for (let i = 0; i < intent.steps.length; i++) {
            if (checkCancelled()) {
              throw new Error('Cancelled during multi-step execution')
            }

            const step = intent.steps[i]
            activeTaskManager.updateProgress(
              task.taskId,
              Math.round(((i + 1) / intent.steps.length) * 100),
              `Step ${i + 1}/${intent.steps.length}: ${step.category}`
            )

            lastStepResult = await this.execute(step, options)
            if (!lastStepResult.success || !lastStepResult.verified) {
              result = {
                success: false,
                action: `multi_step_failed_at_${i + 1}`,
                durationMs: Date.now() - startTime,
                verified: false,
                message: `Failed at step ${i + 1} (${step.category}): ${lastStepResult.message}`,
                failureReason: lastStepResult.failureReason
              }
              break
            }
          }

          result = lastStepResult
          break
        }

        default: {
          // Unknown website names need discovery, not relative navigation.
          result = await googleAdapter.execute({
            query: intent.rawQuery,
            showOptionsOnly: true
          })
          break
        }
      }

      // ───────────────────────────────────────────────────────────────────────
      // FINALIZE TASK RECORD
      // ───────────────────────────────────────────────────────────────────────
      if (checkCancelled()) {
        activeTaskManager.cancelTask(task.taskId, 'Cancelled by user')
        return {
          success: false,
          action: intent.category.toLowerCase(),
          durationMs: Date.now() - startTime,
          verified: false,
          message: 'Task cancelled by user.',
          failureReason: BrowserFailureReason.CANCELLED
        }
      }

      if (result.success && result.verified) {
        console.log('[BROWSER] TASK_VERIFIED')
        activeTaskManager.completeTask(task.taskId, result.message)
        console.log(`[WEB] TASK_COMPLETED: ${intent.category} verified in ${Date.now() - startTime}ms.`)
      } else {
        activeTaskManager.failTask(task.taskId, result.message)
        console.warn(`[WEB] TASK_FAILED: ${intent.category} reason: ${result.failureReason} message: "${result.message}"`)
      }

      return result
    } catch (err: any) {
      if (checkCancelled()) {
        activeTaskManager.cancelTask(task.taskId, 'Task was cancelled')
        return {
          success: false,
          action: intent.category.toLowerCase(),
          durationMs: Date.now() - startTime,
          verified: false,
          message: 'Task cancelled by user.',
          failureReason: BrowserFailureReason.CANCELLED
        }
      }

      activeTaskManager.failTask(task.taskId, err?.message || String(err))
      console.error('[WEB] TASK_EXCEPTION:', err)

      return {
        success: false,
        action: intent.category.toLowerCase(),
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Browser execution error: ${err?.message || err}`,
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Quick status of the browser engine.
   */
  public async getStatus() {
    return {
      connected: browserConnectionManager.isConnected(),
      state: browserConnectionManager.getLifecycleState(),
      activePage: browserActionEngine.getActivePage() !== null,
      cachedState: browserActionEngine.getCachedState()
    }
  }
}

export const browserTaskEngine = BrowserTaskEngine.getInstance()
