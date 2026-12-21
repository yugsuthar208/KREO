/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 6: TEXT & ACTION SEQUENCE PARSER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Deterministically parses natural spoken and text commands into structured
 * action sequences:
 *   - Exact spoken text vs Follow-up key actions (Enter, Tab, Hotkeys)
 *   - Multi-step sequences (Type -> Enter -> Type -> Tab)
 *   - Target application extraction (e.g. "Open Notepad and write...")
 *   - "Write exactly:" / "Write this:" literal-text mode
 *   - Ambiguity rules (e.g. "Write the word enter" -> text 'enter', NOT Enter key)
 *   - Mode 1 (Dictated literal text) vs Mode 2 (Generated text like essays)
 *
 * @module TextActionSequenceParser
 * @author KREO Neural OS - Phase 6
 */

import { StructuredAction, ActionValidator, CANONICAL_KEYS } from './StructuredAction'

export interface ParseResult {
  targetApp?: string
  actions: StructuredAction[]
  isDictated: boolean // true = literal dictated content, false = generated content request
  rawTextSummary?: string
}

export class TextActionSequenceParser {
  /**
   * Main entry point to parse a user utterance.
   */
  public static parse(utterance: string): ParseResult | null {
    if (!utterance || typeof utterance !== 'string') return null
    const trimmed = utterance.trim()
    if (!trimmed) return null

    // ─── 1. TARGET APPLICATION & PREAMBLE EXTRACTION ───────────────────────
    let remaining = trimmed
    let targetApp: string | undefined

    const appPrefixMatch = remaining.match(
      /^(?:open|launch|start)\s+([a-zA-Z0-9_]+(?:\s+[a-zA-Z0-9_]+)?)\s+(?:and\s+(?:then\s+)?|,?\s*(?:then|and)\s+)(.*)$/i
    )
    if (appPrefixMatch) {
      targetApp = appPrefixMatch[1].trim()
      remaining = appPrefixMatch[2].trim()
    }

    // Optional file creation preamble (e.g. "create a file and", "create a new file and")
    const filePreambleMatch = remaining.match(
      /^(?:create|open|make)\s+(?:a\s+)?(?:new\s+)?file\s+(?:and\s+|,?\s*then\s+)(.*)$/i
    )
    if (filePreambleMatch) {
      remaining = filePreambleMatch[1].trim()
    }

    // ─── 2. MODE 2 CHECK: USER-REQUESTED GENERATED TEXT ─────────────────────
    // If the user asks Kreo to generate/compose content (e.g. essay, poem, letter),
    // Kreo must generate the content rather than typing the words "300-word essay".
    const generationRegex =
      /^(?:write|create|compose|generate)\s+(?:an?\s+)?(?:(?:approximately|about|around)\s+)?(?:an?\s+)?(?:\d+[\s-]*(?:word|page|paragraph)?\s+)?(?:essay|story|poem|article|letter|email|summary|code|speech)\b/i
    if (generationRegex.test(remaining)) {
      return {
        targetApp,
        actions: [],
        isDictated: false,
        rawTextSummary: trimmed
      }
    }

    // ─── 3. "WRITE THIS:" / "WRITE EXACTLY:" / "TYPE EXACT TEXT:" MODES ─────
    // Handles multi-line text, verbatim literal text boundaries, and exact text preambles.
    const exactIntroMatch = remaining.match(
      /^(?:write|type|enter)\s*(?::\s*|(?:(?:this\s+)?exact\s+text|this|exactly)\s*:\s*|(?:(?:this\s+)?exact\s+text|exactly)\s+)([\s\S]*)$/i
    )
    if (exactIntroMatch) {
      const content = exactIntroMatch[1]
      return this.parseExactIntroContent(content, targetApp)
    }

    // Check for inline "Type exactly <content>" which treats the rest literally
    const inlineExactMatch = remaining.match(/^(?:type|write|enter)\s+exactly\s+(.*)$/i)
    if (inlineExactMatch) {
      const literal = inlineExactMatch[1].trim()
      return {
        targetApp,
        isDictated: true,
        actions: [{ type: 'type', text: literal, strategy: 'auto' }]
      }
    }

    // ─── 4. AMBIGUITY RULES ─────────────────────────────────────────────────
    // Example: "Write the word enter" -> text = "enter", NOT the Enter key!
    const literalWordMatch = remaining.match(
      /^(?:write|type|enter)\s+(?:the\s+word\s+)?(?:['"]?)(enter|tab|space|delete|escape|backspace)(?:['"]?)\.?$/i
    )
    if (literalWordMatch) {
      return {
        targetApp,
        isDictated: true,
        actions: [{ type: 'type', text: literalWordMatch[1].toLowerCase(), strategy: 'auto' }]
      }
    }

    // Example: "Write: press Enter to continue" -> verbatim text
    const verbatimColonMatch = remaining.match(/^(?:write|type|enter):\s*(press\s+enter\s+to\s+continue.*)$/i)
    if (verbatimColonMatch) {
      return {
        targetApp,
        isDictated: true,
        actions: [{ type: 'type', text: verbatimColonMatch[1], strategy: 'auto' }]
      }
    }

    // ─── 5. STRUCTURED MULTI-ACTION / SEQUENTIAL PARSER ─────────────────────
    const actions = this.parseSequentialUtterance(remaining)
    if (actions && actions.length > 0) {
      return {
        targetApp,
        isDictated: true,
        actions
      }
    }

    return null
  }

  /**
   * Parses content following "Write this:", "Type exact text:", or "Write exactly:".
   * Preserves exact newlines, symbols, and checks for trailing action (e.g. "Then press Enter").
   */
  private static parseExactIntroContent(content: string, targetApp?: string): ParseResult {
    // Check if there is a trailing action separated by newline, comma-then, or "Then press..."
    const trailingActionMatch = content.match(
      /(?:[\r\n]+|,\s*then\s+|\s+then\s+|,\s*and\s+then\s+|\s+and\s+then\s+|,\s*and\s+|\s+and\s+)(?:press|hit)\s+(enter|tab|escape|space)\.?$/i
    )

    if (trailingActionMatch) {
      const literalText = content.slice(0, trailingActionMatch.index).trimEnd()
      const keyName = trailingActionMatch[1].toUpperCase()

      const actions: StructuredAction[] = [
        { type: 'type', text: literalText, strategy: 'auto' },
        { type: 'key', key: keyName }
      ]
      return { targetApp, isDictated: true, actions }
    }

    // No trailing action: entire body is literal text
    return {
      targetApp,
      isDictated: true,
      actions: [{ type: 'type', text: content, strategy: 'auto' }]
    }
  }

  /**
   * Parses sequential commands like:
   * "Type ABCD, press Enter, then type 12345."
   * "Write hello, press Enter, then write world."
   * "Type username, press Tab, type password."
   * "Write test@example.com and press Enter."
   * "Write this text and then press Ctrl+A."
   */
  private static parseSequentialUtterance(text: string): StructuredAction[] | null {
    // Strip trailing period/exclamation if any
    let cleaned = text.trim().replace(/[.!]+$/, '')

    // Split on sequence connectors:
    // e.g. ", then ", " then ", ", and then ", " and then ", ", and ", " and ", or commas separating clauses
    const segmentRegex =
      /(?:,\s*then\s+|\s+then\s+|,\s*and\s+then\s+|\s+and\s+then\s+|,\s*and\s+|\s+and\s+|,\s+)/i

    // Check if the command has key action patterns
    // Quick test if this utterance contains type/write or press/hit
    if (!/^(?:type|write|enter)\s+/i.test(cleaned) && !/^(?:press|hit)\s+/i.test(cleaned)) {
      return null
    }

    const segments = cleaned.split(segmentRegex).map((s) => s.trim()).filter(Boolean)
    if (segments.length === 0) return null

    const actions: StructuredAction[] = []

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]

      // 1. Check for Key Press action
      // e.g. "press Enter", "hit Enter", "press Tab", "press Ctrl+A", "press Ctrl+S"
      const keyMatch = seg.match(/^(?:press|hit)\s+(.*)$/i)
      if (keyMatch) {
        const keyArg = keyMatch[1].trim()
        const keyAction = this.parseKeyOrHotkey(keyArg)
        if (keyAction) {
          actions.push(keyAction)
          continue
        }
      }

      // Standalone key mentions in sequence (e.g. "Enter", "Tab" after comma)
      const standaloneKey = this.parseKeyOrHotkey(seg)
      if (standaloneKey) {
        actions.push(standaloneKey)
        continue
      }

      // 2. Check for Type action
      // e.g. "type ABCD", "write hello world", "enter 12345"
      const typeMatch = seg.match(/^(?:type|write|enter)\s*:\s*(.*)$/i) || seg.match(/^(?:type|write|enter)\s+(.*)$/i)
      if (typeMatch) {
        const textToType = typeMatch[1].trim()
        if (textToType) {
          actions.push({ type: 'type', text: textToType, strategy: 'auto' })
          continue
        }
      }

      // 3. Fallback: If previous action was a key and this is plain text, treat as typing
      if (actions.length > 0 && actions[actions.length - 1].type === 'key') {
        actions.push({ type: 'type', text: seg, strategy: 'auto' })
        continue
      }

      // If a segment cannot be parsed, sequence parser cannot deterministically guarantee it
      return null
    }

    return actions.length > 0 ? actions : null
  }

  /**
   * Helper to parse a key or hotkey string (e.g. "Enter", "Ctrl+A", "Ctrl + V", "Alt+Tab").
   */
  private static parseKeyOrHotkey(keyStr: string): StructuredAction | null {
    const raw = keyStr.toLowerCase().trim().replace(/[.!]+$/, '')

    // Check for hotkey with + or -
    if (raw.includes('+') || raw.includes(' ')) {
      const parts = raw.split(/[+\s]+/).map((p) => p.trim()).filter(Boolean)
      if (parts.length > 1) {
        const normalizedKeys: string[] = []
        for (const p of parts) {
          const canonical = CANONICAL_KEYS[p]
          if (!canonical) return null
          normalizedKeys.push(canonical.toUpperCase())
        }
        return { type: 'hotkey', keys: normalizedKeys }
      }
    }

    // Single key
    const canonical = CANONICAL_KEYS[raw]
    if (canonical) {
      return { type: 'key', key: canonical.toUpperCase() }
    }

    return null
  }
}
