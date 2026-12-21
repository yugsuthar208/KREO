/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 8 — LOCAL COMPLEXITY GATE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Fast deterministic local complexity and intent classifier.
 * Sits directly between voice transcript and execution routing.
 *
 * Targets:
 *   - Sub-10ms classification latency (typically <1ms, zero LLM calls)
 *   - Tiered execution routing:
 *       TIER 0: Conversational / Simple QA -> Route directly (No Planner)
 *       TIER 1: Single deterministic action -> Route A FastPath (No Planner)
 *       TIER 2: Known structured action sequence -> Route B Sequence (No Planner)
 *       TIER 3: Complex multi-step task -> Route C Planner (Local Plan -> LLM Escalation)
 *   - Long input != Complex task: 500+ word exact text routed without planner
 *
 * @module LocalComplexityGate
 * @author KREO Neural OS — Phase 8
 */

import { quickActionRegistry } from './QuickActionRegistry'
import { TextActionSequenceParser } from '../actions/TextActionSequenceParser'
import { browserIntentParser } from '../browser/BrowserIntentParser'
import { BrowserIntentCategory } from '../browser/BrowserTypes'
import { activeTaskManager } from '../tasks/ActiveTaskManager'
import { sportsIntentParser } from '../sports/SportsIntentParser'
import { internetQueryRouter } from '../internet/InternetQueryRouter'
import { InternetCategory, InternetSubCategory } from '../internet/InternetTypes'

export enum ExecutionTier {
  TIER_0_CONVERSATIONAL = 'TIER_0_CONVERSATIONAL',
  TIER_1_DIRECT_ACTION = 'TIER_1_DIRECT_ACTION',
  TIER_2_ACTION_SEQUENCE = 'TIER_2_ACTION_SEQUENCE',
  TIER_3_COMPLEX_TASK = 'TIER_3_COMPLEX_TASK'
}

export enum ExecutionRoute {
  ROUTE_A_FASTPATH = 'ROUTE_A_FASTPATH',
  ROUTE_B_SEQUENCE = 'ROUTE_B_SEQUENCE',
  ROUTE_C_PLANNER = 'ROUTE_C_PLANNER',
  ROUTE_CONVERSATIONAL = 'ROUTE_CONVERSATIONAL'
}

export interface ComplexitySignal {
  name: string
  description: string
  matchedPattern?: string
}

export interface ComplexityClassification {
  tier: ExecutionTier
  route: ExecutionRoute
  confidence: number
  classificationDurationMs: number
  requiresPlanner: boolean
  isLongDictatedText: boolean
  signals: ComplexitySignal[]
  actionId?: string
  targetApp?: string
  normalizedQuery: string
  rawQuery: string
}

export class LocalComplexityGate {
  private static instance: LocalComplexityGate | null = null

  // ─── Regex Patterns for Complexity Signals (Section 4) ────────────────────
  private readonly conditionalPatterns: RegExp[] = [
    /\b(if|unless|depending\s+on|whether|otherwise|in\s+case|provided\s+that)\b/i
  ]

  private readonly iterationPatterns: RegExp[] = [
    /\b(for\s+each|every|each|all(?:\s+of)?|loop|repeat\s+until|iterate)\b/i
  ]

  private readonly reasoningDecisionPatterns: RegExp[] = [
    /\b(compare|choose\s+the\s+best|decide|select\s+which|find\s+the\s+cheapest|recommend|evaluate|synthesize|summarize)\b/i
  ]

  private readonly informationGatheringPatterns: RegExp[] = [
    /\b(research|find\s+information|search\s+.+\s+and\s+(?:summarize|tell\s+me|compare|choose))\b/i
  ]

  private readonly crossAppWorkflowPatterns: RegExp[] = [
    /\bcopy\s+.+\s+from\s+.+\s+and\s+paste\s+into\b/i,
    /\bextract\s+.+\s+from\s+.+\s+and\s+send\s+to\b/i
  ]

  // Conversational / Pure QA patterns (Section 6 - Tier 0)
  private readonly mathPatterns: RegExp[] = [
    /^(?:what\s+is|what's|calculate|how\s+much\s+is)\s+[\d\s+\-*/x%^().=]+[?]?$/i
  ]

  private readonly conversationalPatterns: RegExp[] = [
    /^(?:hello|hi|hey|good\s+morning|good\s+evening|how\s+are\s+you|who\s+are\s+you|tell\s+me\s+a\s+joke|thank\s+you|thanks)\b/i,
    /^(?:what\s+is|who\s+is|where\s+is|why\s+is|how\s+does)\s+(?!the\s+time|the\s+date|notepad|chrome|calculator)[a-zA-Z0-9\s]+[?]?$/i
  ]

  private constructor() {}

  public static getInstance(): LocalComplexityGate {
    if (!LocalComplexityGate.instance) {
      LocalComplexityGate.instance = new LocalComplexityGate()
    }
    return LocalComplexityGate.instance
  }

  /**
   * Fast, local deterministic classification of user query.
   * Target execution time: <10-30ms (typically <1ms).
   */
  public classify(query: string): ComplexityClassification {
    const startTime = performance.now()

    if (!query || typeof query !== 'string') {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_0_CONVERSATIONAL,
        route: ExecutionRoute.ROUTE_CONVERSATIONAL,
        confidence: 1.0,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{ name: 'EMPTY_INPUT', description: 'Query was empty or invalid' }],
        normalizedQuery: '',
        rawQuery: query || ''
      }
    }

    const raw = query.trim()
    const normalized = raw.toLowerCase()
    const detectedSignals: ComplexitySignal[] = []

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 1: LONG INPUT != COMPLEX TASK (Section 3)
    // ─────────────────────────────────────────────────────────────────────────
    // Dictated text or exact typing, even if 300, 500, or 700+ words, is TIER 2
    // and must NOT activate the planner.
    const isExactTextIntroduction = /^(?:write|type|enter)\s*(?::\s*|(?:(?:this\s+)?exact\s+text|this|exactly)\s*:\s*|(?:(?:this\s+)?exact\s+text|exactly)\s+)/i.test(raw)
    const isDirectTyping = /^(?:type|write|enter)\s+/i.test(raw)
    const wordCount = raw.split(/\s+/).filter(Boolean).length

    if (isExactTextIntroduction || (isDirectTyping && wordCount > 25)) {
      // Check if it's purely dictated text without conditional/decision branches
      let hasComplexBranch = false
      for (const pattern of this.conditionalPatterns) {
        if (pattern.test(raw.substring(0, 100))) {
          hasComplexBranch = true
          break
        }
      }

      if (!hasComplexBranch) {
        const parsedSeq = TextActionSequenceParser.parse(raw)
        if (parsedSeq && parsedSeq.isDictated) {
          const duration = performance.now() - startTime
          return {
            tier: ExecutionTier.TIER_2_ACTION_SEQUENCE,
            route: ExecutionRoute.ROUTE_B_SEQUENCE,
            confidence: 0.98,
            classificationDurationMs: duration,
            requiresPlanner: false,
            isLongDictatedText: wordCount >= 50,
            signals: [{
              name: 'LONG_EXACT_TEXT',
              description: `Direct dictated text (${wordCount} words) routed to exact-text pipeline without planner.`
            }],
            targetApp: parsedSeq.targetApp,
            normalizedQuery: normalized,
            rawQuery: raw
          }
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 2: TIER 0 — CONVERSATIONAL / SIMPLE QA (Section 6)
    // ─────────────────────────────────────────────────────────────────────────
    for (const pattern of this.mathPatterns) {
      if (pattern.test(raw)) {
        const duration = performance.now() - startTime
        return {
          tier: ExecutionTier.TIER_0_CONVERSATIONAL,
          route: ExecutionRoute.ROUTE_CONVERSATIONAL,
          confidence: 0.99,
          classificationDurationMs: duration,
          requiresPlanner: false,
          isLongDictatedText: false,
          signals: [{ name: 'SIMPLE_MATH_QA', description: 'Pure computational/math question' }],
          normalizedQuery: normalized,
          rawQuery: raw
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 3: TIER 1 — SINGLE DETERMINISTIC FASTPATH ACTION (Section 2 & 6)
    // ─────────────────────────────────────────────────────────────────────────
    // Phase 10: Authoritative Global Automation Kill Switch Check
    if (activeTaskManager.isGlobalStopCommand(raw)) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: 1.0,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{
          name: 'GLOBAL_KILL_SWITCH',
          description: 'Global stop command intercepted at gateway'
        }],
        actionId: 'stop_all_processes',
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // Phase 10: Live Sports Intent Check (Sub-millisecond local routing)
    const sportsIntent = sportsIntentParser.parse(raw)
    if (sportsIntent) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: sportsIntent.confidence,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{
          name: 'LIVE_SPORTS_QUERY',
          description: `Sports intent: ${sportsIntent.sport} (${sportsIntent.category})`
        }],
        actionId: 'sports_query',
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // Check known aliases in QuickActionRegistry
    const directAction = quickActionRegistry.findActionByAlias(raw)
    if (directAction) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: 0.99,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{
          name: 'FASTPATH_MATCH',
          description: `Direct reflex action matched: ${directAction.id}`
        }],
        actionId: directAction.id,
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // Check single key press (e.g. "Press Enter", "Press Tab", "Hit Escape")
    const singleKeyMatch = normalized.match(/^(?:press|hit)\s+(enter|tab|escape|space|backspace|delete|up|down|left|right)\.?$/i)
    if (singleKeyMatch) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: 0.98,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{ name: 'SINGLE_KEY_PRESS', description: `Key: ${singleKeyMatch[1]}` }],
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // Check single short text type (e.g. "Type ABCD", "Type 1234")
    const singleTypeMatch = raw.match(/^(?:type|write|enter)\s+([a-zA-Z0-9_\-\s]{1,30})\.?$/i)
    if (singleTypeMatch && !/\b(?:and|then|after|if)\b/i.test(singleTypeMatch[1])) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: 0.95,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{ name: 'SINGLE_TYPE_ACTION', description: `Type text: ${singleTypeMatch[1]}` }],
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // Check single UI click (e.g. "Click Submit", "Click OK", "Click Cancel", "Click Save")
    const singleClickMatch = raw.match(/^(?:click|tap)(?:\s+on)?(?:\s+the)?\s+([a-zA-Z0-9_\-\s]{1,30})\.?$/i)
    if (singleClickMatch && !/\b(?:and|then|after|if)\b/i.test(singleClickMatch[1])) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: 0.95,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{ name: 'SINGLE_UI_CLICK', description: `Click element: ${singleClickMatch[1].trim()}` }],
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // Check single scroll (e.g. "Scroll down", "Scroll up")
    if (/^scroll\s+(?:down|up|niche|upar)\.?$/i.test(normalized)) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_1_DIRECT_ACTION,
        route: ExecutionRoute.ROUTE_A_FASTPATH,
        confidence: 0.99,
        classificationDurationMs: duration,
        requiresPlanner: false,
        isLongDictatedText: false,
        signals: [{ name: 'SINGLE_SCROLL', description: 'Window scroll action' }],
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 3B: BROWSER DETERMINISTIC INTENTS (TIER 1 / TIER 2)
    // ─────────────────────────────────────────────────────────────────────────
    let hasReasoningOrConditional = false
    for (const pattern of [...this.conditionalPatterns, ...this.iterationPatterns, ...this.reasoningDecisionPatterns]) {
      if (pattern.test(normalized)) {
        hasReasoningOrConditional = true
        break
      }
    }

    if (!hasReasoningOrConditional) {
      const browserIntent = browserIntentParser.parse(raw)
      if (browserIntent && browserIntent.category !== BrowserIntentCategory.UNKNOWN) {
        const isMultiStepOrOpenResult =
          browserIntent.category === BrowserIntentCategory.OPEN_RESULT ||
          browserIntent.category === BrowserIntentCategory.MULTI_STEP_WEB_TASK

        const duration = performance.now() - startTime
        return {
          tier: isMultiStepOrOpenResult ? ExecutionTier.TIER_2_ACTION_SEQUENCE : ExecutionTier.TIER_1_DIRECT_ACTION,
          route: isMultiStepOrOpenResult ? ExecutionRoute.ROUTE_B_SEQUENCE : ExecutionRoute.ROUTE_A_FASTPATH,
          confidence: browserIntent.confidence,
          classificationDurationMs: duration,
          requiresPlanner: false,
          isLongDictatedText: false,
          signals: [{
            name: `BROWSER_${browserIntent.category}`,
            description: `Browser deterministic intent detected: ${browserIntent.category}`
          }],
          actionId: `browser_${browserIntent.category.toLowerCase()}`,
          targetApp: 'chrome',
          normalizedQuery: normalized,
          rawQuery: raw
        }
      }

      // Phase 10: Universal Internet Data Query (Weather, Crypto, Stock, Exchange Rate, Version)
      const internetQuery = internetQueryRouter.route(raw)
      if (internetQuery && internetQuery.subCategory !== InternetSubCategory.RESEARCH) {
        const duration = performance.now() - startTime
        return {
          tier: ExecutionTier.TIER_1_DIRECT_ACTION,
          route: ExecutionRoute.ROUTE_A_FASTPATH,
          confidence: internetQuery.confidence,
          classificationDurationMs: duration,
          requiresPlanner: false,
          isLongDictatedText: false,
          signals: [{
            name: 'INTERNET_DATA_QUERY',
            description: `Current Internet fact lookup: ${internetQuery.subCategory}`
          }],
          actionId: 'internet_query',
          normalizedQuery: normalized,
          rawQuery: raw
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 4: TIER 2 — KNOWN STRUCTURED ACTION SEQUENCE (Section 6)
    // ─────────────────────────────────────────────────────────────────────────
    // Multi-action deterministic sequences (e.g. "Type ABCD and press Enter",
    // "Open Notepad and type hello world", "Type username, press Tab, type password")
    const parsedSequence = TextActionSequenceParser.parse(raw)
    if (parsedSequence && parsedSequence.isDictated && parsedSequence.actions.length > 0) {
      // Check if it contains reasoning words that would elevate it to Tier 3
      let hasReasoning = false
      for (const pattern of this.reasoningDecisionPatterns) {
        if (pattern.test(normalized)) {
          hasReasoning = true
          break
        }
      }

      if (!hasReasoning) {
        const duration = performance.now() - startTime
        return {
          tier: ExecutionTier.TIER_2_ACTION_SEQUENCE,
          route: ExecutionRoute.ROUTE_B_SEQUENCE,
          confidence: 0.95,
          classificationDurationMs: duration,
          requiresPlanner: false,
          isLongDictatedText: wordCount >= 50,
          signals: [{
            name: 'STRUCTURED_ACTION_SEQUENCE',
            description: `Phase 6 sequence parsed: ${parsedSequence.actions.length} action(s)`
          }],
          targetApp: parsedSequence.targetApp,
          normalizedQuery: normalized,
          rawQuery: raw
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 5: TIER 3 — COMPLEX TASK DETECTION (Section 4 & 6)
    // ─────────────────────────────────────────────────────────────────────────
    // Evaluate complexity signals

    // 1. Conditional logic
    for (const pattern of this.conditionalPatterns) {
      if (pattern.test(normalized)) {
        detectedSignals.push({
          name: 'CONDITIONAL_LOGIC',
          description: 'Contains branch or conditional operator',
          matchedPattern: String(pattern)
        })
      }
    }

    // 2. Iteration logic
    for (const pattern of this.iterationPatterns) {
      if (pattern.test(normalized)) {
        detectedSignals.push({
          name: 'ITERATION',
          description: 'Contains loop or iteration keyword',
          matchedPattern: String(pattern)
        })
      }
    }

    // 3. Reasoning / comparison / decision
    for (const pattern of this.reasoningDecisionPatterns) {
      if (pattern.test(normalized)) {
        detectedSignals.push({
          name: 'REASONING_DECISION',
          description: 'Requires comparison, judgment or synthesis',
          matchedPattern: String(pattern)
        })
      }
    }

    // 4. Information gathering + action
    for (const pattern of this.informationGatheringPatterns) {
      if (pattern.test(normalized)) {
        detectedSignals.push({
          name: 'INFO_GATHERING',
          description: 'Requires observation or search followed by dependent action',
          matchedPattern: String(pattern)
        })
      }
    }

    // 5. Cross-application workflow
    for (const pattern of this.crossAppWorkflowPatterns) {
      if (pattern.test(normalized)) {
        detectedSignals.push({
          name: 'CROSS_APP_WORKFLOW',
          description: 'Multi-app data transfer workflow',
          matchedPattern: String(pattern)
        })
      }
    }

    // 6. Explicit multi-step sequencing (e.g. "then", "and then", "after that", "next", "finally")
    const sequencingMatch = normalized.match(/\b(and\s+then|then|after\s+that|next|finally|first\s+.+\s+then)\b/i)
    if (sequencingMatch) {
      detectedSignals.push({
        name: 'EXPLICIT_SEQUENCING',
        description: `Explicit sequential transition: "${sequencingMatch[1]}"`
      })
    }

    // 7. Multi-verb action chains not handled by Tier 1 or Tier 2
    // Example: "Open Chrome, search YouTube, and open the first result"
    const actionVerbs = normalized.match(/\b(open|launch|start|search|find|click|select|press|type|write|download|upload|save|close|check)\b/gi) || []
    if (actionVerbs.length >= 2) {
      detectedSignals.push({
        name: 'MULTIPLE_INDEPENDENT_VERBS',
        description: `Found ${actionVerbs.length} action verbs: ${actionVerbs.join(', ')}`
      })
    }

    // If any strong complexity signal is detected, route to TIER 3
    if (detectedSignals.length > 0) {
      const duration = performance.now() - startTime
      return {
        tier: ExecutionTier.TIER_3_COMPLEX_TASK,
        route: ExecutionRoute.ROUTE_C_PLANNER,
        confidence: 0.92,
        classificationDurationMs: duration,
        requiresPlanner: true,
        isLongDictatedText: false,
        signals: detectedSignals,
        normalizedQuery: normalized,
        rawQuery: raw
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RULE 6: FALLBACK CONVERSATIONAL CHECK
    // ─────────────────────────────────────────────────────────────────────────
    for (const pattern of this.conversationalPatterns) {
      if (pattern.test(normalized)) {
        const duration = performance.now() - startTime
        return {
          tier: ExecutionTier.TIER_0_CONVERSATIONAL,
          route: ExecutionRoute.ROUTE_CONVERSATIONAL,
          confidence: 0.85,
          classificationDurationMs: duration,
          requiresPlanner: false,
          isLongDictatedText: false,
          signals: [{ name: 'CONVERSATIONAL_QUESTION', description: 'General conversational query' }],
          normalizedQuery: normalized,
          rawQuery: raw
        }
      }
    }

    // Default: for simple short queries without complex signals, default to direct action / non-planner
    const duration = performance.now() - startTime
    return {
      tier: ExecutionTier.TIER_0_CONVERSATIONAL,
      route: ExecutionRoute.ROUTE_CONVERSATIONAL,
      confidence: 0.7,
      classificationDurationMs: duration,
      requiresPlanner: false,
      isLongDictatedText: false,
      signals: [{ name: 'DEFAULT_CONVERSATIONAL', description: 'No complexity signals present' }],
      normalizedQuery: normalized,
      rawQuery: raw
    }
  }
}

export const localComplexityGate = LocalComplexityGate.getInstance()
export default localComplexityGate
