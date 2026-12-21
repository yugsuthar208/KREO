/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 8 — FAST LOCAL PLANNER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Generates instant, deterministic multi-step execution graphs for common
 * workflows without invoking an external LLM.
 *
 * Targets:
 *   - Local plan generation in <50ms (typically <2ms)
 *   - Decomposes browser navigation, search-and-select, and multi-app chains
 *   - Detects when open-ended reasoning/comparison is required and cleanly
 *     escalates to the LLM Planner
 *
 * @module FastLocalPlanner
 * @author KREO Neural OS — Phase 8
 */

import crypto from 'crypto'
import type { PlanningGraph, PlanStep } from '../PlanningEngine'

export interface LocalPlanResult {
  canGenerateLocally: boolean
  plan?: PlanningGraph
  generationDurationMs: number
  escalationReason?: string
}

export class FastLocalPlanner {
  private static instance: FastLocalPlanner | null = null

  // Signals that mandate escalation to LLM Planner (Section 8)
  private readonly llmEscalationPatterns: RegExp[] = [
    /\b(compare|choose\s+the\s+best|select\s+the\s+best|decide\s+which|evaluate|analyze|recommend|synthesize|summarize|critique)\b/i,
    /\b(if\s+.+\s+is\s+better|depending\s+on\s+the\s+content|whichever\s+is\s+cheaper)\b/i
  ]

  private constructor() {}

  public static getInstance(): FastLocalPlanner {
    if (!FastLocalPlanner.instance) {
      FastLocalPlanner.instance = new FastLocalPlanner()
    }
    return FastLocalPlanner.instance
  }

  /**
   * Attempts to generate a deterministic multi-step plan locally.
   * Returns immediately if reasoning escalation is required.
   */
  public generatePlan(objective: string, utteranceId?: string, commandId?: string): LocalPlanResult {
    const startTime = performance.now()
    const raw = objective.trim()
    const normalized = raw.toLowerCase()

    // ─── 1. Check for Mandatory LLM Escalation Signals ──────────────────────
    for (const pattern of this.llmEscalationPatterns) {
      if (pattern.test(normalized)) {
        return {
          canGenerateLocally: false,
          generationDurationMs: performance.now() - startTime,
          escalationReason: `Requires open-ended reasoning or comparison matching pattern: ${pattern}`
        }
      }
    }

    // ─── 2. Pattern A: Browser Search and Open/Click Result ─────────────────
    // e.g. "Open Chrome, search YouTube, and open the first result"
    // e.g. "Open Chrome and search YouTube"
    const browserSearchMatch = raw.match(
      /^(?:open|launch)\s+([a-zA-Z0-9_\-]+)(?:,|\s+and)?\s+search\s+(?:for\s+)?(.+?)(?:(?:\s+and|,)?\s+(?:open|click)(?:\s+on)?(?:\s+the)?\s+(?:first|1st|top)\s+result|\s+and\s+open\s+it)?$/i
    )

    if (browserSearchMatch) {
      const browser = browserSearchMatch[1].trim()
      const searchTarget = browserSearchMatch[2].replace(/[,.!]+$/, '').trim()
      const clickFirst = !!browserSearchMatch[3] || normalized.includes('first result') || normalized.includes('open it')

      const planId = crypto.randomUUID()
      const step1Id = crypto.randomUUID()
      const step2Id = crypto.randomUUID()
      const step3Id = crypto.randomUUID()
      const step4Id = crypto.randomUUID()
      const step5Id = crypto.randomUUID()
      const step6Id = crypto.randomUUID()

      const steps: PlanStep[] = [
        {
          id: step1Id,
          description: `Open ${browser}`,
          command: `start ${browser}`,
          actionType: 'launch',
          target: browser,
          dependsOn: [],
          status: 'pending'
        },
        {
          id: step2Id,
          description: `Wait for ${browser} ready and verify focus`,
          actionType: 'wait_ready',
          target: browser,
          dependsOn: [step1Id],
          status: 'pending'
        },
        {
          id: step3Id,
          description: `Perform search for "${searchTarget}"`,
          command: searchTarget.toLowerCase().includes('youtube') ? 'start https://www.youtube.com' : `start https://www.google.com/search?q=${encodeURIComponent(searchTarget)}`,
          actionType: 'navigate',
          target: searchTarget,
          dependsOn: [step2Id],
          status: 'pending'
        }
      ]

      if (clickFirst) {
        steps.push(
          {
            id: step4Id,
            description: `Inspect search result state`,
            actionType: 'inspect',
            target: 'browser_window',
            dependsOn: [step3Id],
            status: 'pending'
          },
          {
            id: step5Id,
            description: `Click first result for "${searchTarget}"`,
            actionType: 'click',
            target: 'first_result',
            dependsOn: [step4Id],
            status: 'pending'
          },
          {
            id: step6Id,
            description: `Verify destination loaded for "${searchTarget}"`,
            actionType: 'verify',
            target: searchTarget,
            dependsOn: [step5Id],
            status: 'pending'
          }
        )
      } else {
        steps.push({
          id: step4Id,
          description: `Verify search results displayed for "${searchTarget}"`,
          actionType: 'verify',
          target: searchTarget,
          dependsOn: [step3Id],
          status: 'pending'
        })
      }

      const plan: PlanningGraph = {
        id: planId,
        objective: raw,
        steps,
        status: 'pending',
        createdAt: Date.now(),
        isLocalDeterministic: true,
        requiresLLMReasoning: false
      }

      return {
        canGenerateLocally: true,
        plan,
        generationDurationMs: performance.now() - startTime
      }
    }

    // ─── 3. Pattern B: Chained Known Sequential Commands ────────────────────
    // e.g. "Open Notepad, then open Calculator, then take a screenshot"
    // e.g. "Open Notepad and type Hello World"
    const sequenceConnectors = /(?:,\s*then\s+|\s+then\s+|;\s*|,\s*and\s+then\s+|\s+and\s+then\s+)/i
    if (sequenceConnectors.test(raw)) {
      const parts = raw.split(sequenceConnectors).map((s) => s.trim()).filter(Boolean)
      if (parts.length >= 2 && parts.length <= 10) {
        const planId = crypto.randomUUID()
        const steps: PlanStep[] = []
        let prevStepId: string | null = null

        for (let i = 0; i < parts.length; i++) {
          const part = parts[i]
          const stepId = crypto.randomUUID()

          // Simple action type inference
          let actionType: PlanStep['actionType'] = 'launch'
          let cmd: string | undefined
          const partNorm = part.toLowerCase()

          if (/^(?:type|write|enter)\s+/i.test(partNorm)) {
            actionType = 'type'
          } else if (/^(?:press|hit)\s+/i.test(partNorm)) {
            actionType = 'key'
          } else if (/^(?:click|tap)\s+/i.test(partNorm)) {
            actionType = 'click'
          } else if (/^take\s+(?:a\s+)?screenshot/i.test(partNorm)) {
            actionType = 'inspect'
            cmd = 'start snippingtool'
          } else if (/^(?:open|launch|start)\s+/i.test(partNorm)) {
            actionType = 'launch'
            const appName = partNorm.replace(/^(?:open|launch|start)\s+/i, '').trim()
            cmd = `start ${appName}`
          } else if (/^(?:close|kill|exit)\s+/i.test(partNorm)) {
            actionType = 'verify'
          }

          steps.push({
            id: stepId,
            description: part,
            command: cmd,
            actionType,
            target: part,
            dependsOn: prevStepId ? [prevStepId] : [],
            status: 'pending'
          })

          prevStepId = stepId
        }

        const plan: PlanningGraph = {
          id: planId,
          objective: raw,
          steps,
          status: 'pending',
          createdAt: Date.now(),
          isLocalDeterministic: true,
          requiresLLMReasoning: false
        }

        return {
          canGenerateLocally: true,
          plan,
          generationDurationMs: performance.now() - startTime
        }
      }
    }

    // Default: could not deterministically construct local template
    return {
      canGenerateLocally: false,
      generationDurationMs: performance.now() - startTime,
      escalationReason: 'No local deterministic pattern matched the complex objective'
    }
  }
}

export const fastLocalPlanner = FastLocalPlanner.getInstance()
export default fastLocalPlanner
