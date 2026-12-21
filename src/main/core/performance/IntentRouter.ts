/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO INTENT ROUTER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Heuristic/Regex-based routing gateway to distinguish between local deterministic
 * tasks and complex AI-required tasks. Ensures that simple queries never hit
 * the Gemini API unnecessarily.
 *
 * @module IntentRouter
 * @author KREO Neural OS
 */

export enum IntentCategory {
  FAST_PATH_DETERMINISTIC = 'FAST_PATH_DETERMINISTIC',
  LOCAL_OS_COMMAND = 'LOCAL_OS_COMMAND',
  AI_COGNITIVE_TASK = 'AI_COGNITIVE_TASK',
  UNKNOWN = 'UNKNOWN'
}

export interface IntentRoute {
  category: IntentCategory
  confidence: number
}

class IntentRouter {
  private static instance: IntentRouter | null = null

  // Regex patterns for local OS commands that might not be in the FastPath alias list
  // but still shouldn't require complex AI reasoning.
  private readonly localOSPatterns: RegExp[] = [
    /^(open|launch|start)\s+(.+)$/i,
    /^(close|kill|stop)\s+(.+)$/i,
    /^(turn on|turn off|toggle)\s+(.+)$/i,
    /^(what is the time|time check|what time is it)/i,
    /^(lock|unlock)\s*(system|computer|screen)/i
  ]

  // Keywords that heavily imply an AI Cognitive Task
  private readonly aiKeywords: string[] = [
    'think',
    'plan',
    'write code',
    'explain',
    'summarize',
    'how to',
    'why',
    'analyze',
    'research'
  ]

  private constructor() {}

  public static getInstance(): IntentRouter {
    if (!IntentRouter.instance) {
      IntentRouter.instance = new IntentRouter()
    }
    return IntentRouter.instance
  }

  /**
   * Evaluates the query to determine its execution route.
   */
  public evaluate(query: string): IntentRoute {
    const normalized = query.trim().toLowerCase()

    // 1. Check for explicit AI cognitive keywords
    for (const keyword of this.aiKeywords) {
      if (normalized.includes(keyword)) {
        return { category: IntentCategory.AI_COGNITIVE_TASK, confidence: 0.9 }
      }
    }

    // 2. Check for Local OS Commands via Regex heuristics
    for (const pattern of this.localOSPatterns) {
      if (pattern.test(normalized)) {
        // If it's a very simple command, we consider it a Local OS command.
        // It might be handled by FastPath if registered, or by a local Shell agent.
        return { category: IntentCategory.LOCAL_OS_COMMAND, confidence: 0.85 }
      }
    }

    // 3. Fallback logic based on length and complexity
    // Short queries are often commands or searches.
    if (normalized.split(' ').length < 4) {
      return { category: IntentCategory.LOCAL_OS_COMMAND, confidence: 0.6 }
    }

    // Default to AI Cognitive Task for complex phrasing
    return { category: IntentCategory.AI_COGNITIVE_TASK, confidence: 0.7 }
  }
}

export const intentRouter = IntentRouter.getInstance()
export default intentRouter
