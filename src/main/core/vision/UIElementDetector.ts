/**
 * UIElementDetector — KREO Vision Subsystem
 *
 * Classifies OCR text blocks into UI element types (button, label, input, link)
 * using heuristic analysis of text content, bounding box dimensions, and patterns.
 * Provides fuzzy text matching for finding elements by natural language description.
 */

import type { OCRResult, OCRBlock, BoundingBox } from './OCRProcessor'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Classified UI element types */
type UIElementType = 'button' | 'label' | 'input' | 'link' | 'unknown'

/** A detected UI element with classification metadata */
interface UIElement {
  readonly type: UIElementType
  readonly text: string
  readonly bbox: BoundingBox
  readonly confidence: number
}

// ─── Classification Constants ────────────────────────────────────────────────

/** Max character count for short-text elements (buttons, small labels) */
const SHORT_TEXT_THRESHOLD = 20

/** Max bbox height for button-like elements (pixels at capture resolution) */
const BUTTON_MAX_HEIGHT = 80

/** Min bbox width for input-like elements (pixels) */
const INPUT_MIN_WIDTH = 100

/** Patterns that strongly indicate a link */
const LINK_PATTERNS: RegExp[] = [
  /https?:\/\//i,
  /www\./i,
  /\.com\b/i,
  /\.org\b/i,
  /\.net\b/i,
  /\.io\b/i,
  /\.dev\b/i,
  /mailto:/i,
  /[a-z0-9]+\.[a-z]{2,}/i
]

/** Patterns that strongly indicate a button */
const BUTTON_PATTERNS: RegExp[] = [
  /^(ok|cancel|submit|save|delete|close|open|apply|confirm|yes|no|next|back|continue|retry|skip|done|send|install|update|download|upload|browse|search|login|logout|sign\s*(in|up|out)|register|subscribe|accept|decline|dismiss|allow|deny|enable|disable|start|stop|pause|resume|reset|clear|add|remove|edit|create|new|copy|paste|cut|undo|redo|refresh|reload|run|build|deploy|test|debug)$/i,
  /^(click|tap|press)\s+/i,
  /^\S{1,12}$/  // Very short single-word text
]

/** Patterns for input field placeholders / labels */
const INPUT_PATTERNS: RegExp[] = [
  /^(enter|type|search|email|password|username|phone|name|address|url|filter|find)/i,
  /\.{3}$/,  // Ends with ellipsis
  /\|$/,     // Ends with cursor-like character
  /^placeholder/i
]

// ─── Engine ──────────────────────────────────────────────────────────────────

class UIElementDetector {
  // ─── Detection ─────────────────────────────────────────────────────────

  /**
   * Processes OCR blocks to identify and classify UI elements.
   * Each block is classified as button, label, input, link, or unknown
   * based on text content, length, and bounding box dimensions.
   * @param ocrResult The OCR result containing text blocks
   * @returns Array of classified UI elements
   */
  detectElements(ocrResult: OCRResult): UIElement[] {
    const elements: UIElement[] = []

    for (const block of ocrResult.blocks) {
      const text = block.text.trim()
      if (text.length === 0) continue

      const elementType = this.classifyElement(text, block.bbox)

      elements.push({
        type: elementType,
        text,
        bbox: block.bbox,
        confidence: block.confidence
      })
    }

    return elements
  }

  /**
   * Finds a UI element matching a natural language description using fuzzy matching.
   * Returns the best match or null if no element scores above the minimum threshold.
   * @param elements Array of detected UI elements
   * @param description Natural language description of the target element
   * @returns Best matching element or null
   */
  findElement(elements: UIElement[], description: string): UIElement | null {
    if (elements.length === 0 || !description.trim()) return null

    const normalizedDesc = description.toLowerCase().trim()

    let bestMatch: UIElement | null = null
    let bestScore = 0
    const minThreshold = 0.3

    for (const element of elements) {
      const score = this.fuzzyMatchScore(element.text, normalizedDesc)

      if (score > bestScore && score >= minThreshold) {
        bestScore = score
        bestMatch = element
      }
    }

    return bestMatch
  }

  /**
   * Calculates the center-point click coordinates for a UI element,
   * normalized to actual screen dimensions.
   * @param element The target UI element
   * @param screenWidth Current screen width in pixels
   * @param screenHeight Current screen height in pixels
   * @returns Center coordinates for click targeting
   */
  getClickCoordinates(
    element: UIElement,
    screenWidth: number,
    screenHeight: number
  ): { x: number; y: number } {
    // Calculate center of the bounding box
    const centerX = element.bbox.x + element.bbox.width / 2
    const centerY = element.bbox.y + element.bbox.height / 2

    // The bbox coordinates are in capture-resolution space (1280x720 default).
    // Scale to actual screen dimensions.
    const CAPTURE_WIDTH = 1280
    const CAPTURE_HEIGHT = 720

    const scaleX = screenWidth / CAPTURE_WIDTH
    const scaleY = screenHeight / CAPTURE_HEIGHT

    return {
      x: Math.round(centerX * scaleX),
      y: Math.round(centerY * scaleY)
    }
  }

  // ─── Classification Logic ─────────────────────────────────────────────

  /**
   * Classifies a text block into a UI element type using heuristics.
   */
  private classifyElement(text: string, bbox: BoundingBox): UIElementType {
    // 1. Check for link patterns first (highest confidence)
    if (this.matchesAnyPattern(text, LINK_PATTERNS)) {
      return 'link'
    }

    // 2. Check for explicit button patterns
    if (this.matchesAnyPattern(text, BUTTON_PATTERNS)) {
      return 'button'
    }

    // 3. Check for input patterns
    if (this.matchesAnyPattern(text, INPUT_PATTERNS)) {
      return 'input'
    }

    // 4. Heuristic: short text in a compact bounding box = button
    const isShortText = text.length <= SHORT_TEXT_THRESHOLD
    const isCompactBox = bbox.height > 0 && bbox.height <= BUTTON_MAX_HEIGHT
    const isNotMultiline = !text.includes('\n')

    if (isShortText && isCompactBox && isNotMultiline) {
      // Additional check: if it looks like a single action word
      const wordCount = text.split(/\s+/).length
      if (wordCount <= 3) {
        return 'button'
      }
    }

    // 5. Heuristic: wide empty-looking box might be an input field
    if (bbox.width >= INPUT_MIN_WIDTH && text.length < 5 && bbox.height <= 50) {
      return 'input'
    }

    // 6. Long text = label
    if (text.length > SHORT_TEXT_THRESHOLD) {
      return 'label'
    }

    // 7. Default: if we have reasonable bbox data, make a best guess
    if (bbox.width > 0 && bbox.height > 0) {
      const aspectRatio = bbox.width / bbox.height

      // Very wide and short = likely a text label or breadcrumb
      if (aspectRatio > 6) return 'label'

      // Roughly square or slightly wider = button-like
      if (aspectRatio >= 1.5 && aspectRatio <= 5 && bbox.height <= BUTTON_MAX_HEIGHT) {
        return 'button'
      }
    }

    return 'unknown'
  }

  /**
   * Tests if a text string matches any pattern in an array of regexes.
   */
  private matchesAnyPattern(text: string, patterns: RegExp[]): boolean {
    return patterns.some((pattern) => pattern.test(text))
  }

  // ─── Fuzzy Matching ───────────────────────────────────────────────────

  /**
   * Computes a fuzzy match score between element text and a search description.
   * Combines exact substring matching, token overlap, and Levenshtein distance.
   * @returns Score from 0.0 (no match) to 1.0 (perfect match)
   */
  private fuzzyMatchScore(elementText: string, description: string): number {
    const a = elementText.toLowerCase().trim()
    const b = description.toLowerCase().trim()

    // Perfect match
    if (a === b) return 1.0

    // Exact substring containment
    if (a.includes(b)) return 0.9
    if (b.includes(a)) return 0.85

    // Token overlap scoring
    const tokensA = new Set(a.split(/\s+/))
    const tokensB = new Set(b.split(/\s+/))

    let overlapCount = 0
    for (const token of tokensB) {
      if (tokensA.has(token)) overlapCount++
      // Partial token match
      else {
        for (const tokenA of tokensA) {
          if (tokenA.includes(token) || token.includes(tokenA)) {
            overlapCount += 0.5
            break
          }
        }
      }
    }

    const tokenScore = tokensB.size > 0 ? overlapCount / tokensB.size : 0

    // Levenshtein distance for short strings
    let editScore = 0
    if (a.length < 50 && b.length < 50) {
      const distance = this.levenshteinDistance(a, b)
      const maxLen = Math.max(a.length, b.length)
      editScore = maxLen > 0 ? 1 - distance / maxLen : 0
    }

    // Weighted combination
    return Math.max(tokenScore * 0.7 + editScore * 0.3, editScore, tokenScore * 0.6)
  }

  /**
   * Computes the Levenshtein (edit) distance between two strings.
   * Uses dynamic programming with O(min(m,n)) space optimization.
   */
  private levenshteinDistance(a: string, b: string): number {
    if (a.length === 0) return b.length
    if (b.length === 0) return a.length

    // Ensure a is the shorter string for space optimization
    if (a.length > b.length) [a, b] = [b, a]

    const aLen = a.length
    const bLen = b.length
    let prevRow = new Array(aLen + 1)
    let currRow = new Array(aLen + 1)

    for (let i = 0; i <= aLen; i++) prevRow[i] = i

    for (let j = 1; j <= bLen; j++) {
      currRow[0] = j

      for (let i = 1; i <= aLen; i++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1
        currRow[i] = Math.min(
          currRow[i - 1] + 1,       // insertion
          prevRow[i] + 1,            // deletion
          prevRow[i - 1] + cost      // substitution
        )
      }

      ;[prevRow, currRow] = [currRow, prevRow]
    }

    return prevRow[aLen]
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const uiElementDetector = new UIElementDetector()
export default UIElementDetector
export type { UIElement, UIElementType }
