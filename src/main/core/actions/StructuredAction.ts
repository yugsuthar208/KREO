/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 6: STRUCTURED ACTION DATA MODEL & VALIDATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Defines structured representations for exact text input and keyboard sequences:
 *   - TypeAction: literal text typing (with high-speed adaptive strategy)
 *   - KeyAction: atomic key presses (Enter, Tab, Escape, etc.)
 *   - HotkeyAction: modifier combos (Ctrl+C, Ctrl+V, Ctrl+A, Alt+Tab, etc.)
 *   - WaitAction: bounded micro-pauses
 *   - PasteAction: direct clipboard paste
 *   - ClickAction: mouse click actions
 *
 * Strict validation guarantees no arbitrary or malformed keys reach the OS.
 *
 * @module StructuredAction
 * @author KREO Neural OS - Phase 6
 */

export type ActionType = 'type' | 'key' | 'hotkey' | 'wait' | 'paste' | 'click'

export interface TypeAction {
  type: 'type'
  text: string
  strategy?: 'auto' | 'direct' | 'clipboard' | 'fast'
}

export interface KeyAction {
  type: 'key'
  key: string
}

export interface HotkeyAction {
  type: 'hotkey'
  keys: string[]
}

export interface WaitAction {
  type: 'wait'
  ms: number
}

export interface PasteAction {
  type: 'paste'
  text: string
}

export interface ClickAction {
  type: 'click'
  button?: 'left' | 'right' | 'middle'
}

export type StructuredAction =
  | TypeAction
  | KeyAction
  | HotkeyAction
  | WaitAction
  | PasteAction
  | ClickAction

export interface ActionSequencePayload {
  targetApp?: string
  actions: StructuredAction[]
  taskId?: string
}

/**
 * Standard canonical keyboard actions recognized by Kreo
 */
export const CANONICAL_KEYS: Record<string, string> = {
  // Navigation & Control
  enter: 'enter',
  return: 'enter',
  tab: 'tab',
  escape: 'escape',
  esc: 'escape',
  backspace: 'backspace',
  delete: 'delete',
  del: 'delete',
  space: 'space',
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
  
  // Modifiers
  ctrl: 'ctrl',
  control: 'control',
  alt: 'alt',
  shift: 'shift',
  win: 'win',
  super: 'win',
  cmd: 'win',
  command: 'win',

  // Function Keys
  f1: 'f1',
  f2: 'f2',
  f3: 'f3',
  f4: 'f4',
  f5: 'f5',
  f6: 'f6',
  f7: 'f7',
  f8: 'f8',
  f9: 'f9',
  f10: 'f10',
  f11: 'f11',
  f12: 'f12'
}

// Add letters a-z and numbers 0-9 to canonical keys
for (let i = 97; i <= 122; i++) {
  const char = String.fromCharCode(i)
  CANONICAL_KEYS[char] = char
}
for (let i = 0; i <= 9; i++) {
  const num = String(i)
  CANONICAL_KEYS[num] = num
}

export class ActionValidator {
  /**
   * Validates a single action object.
   */
  public static validateAction(action: any): { valid: boolean; error?: string; normalized?: StructuredAction } {
    if (!action || typeof action !== 'object') {
      return { valid: false, error: 'Action must be a non-null object' }
    }

    const type = String(action.type || '').toLowerCase().trim()
    if (!type) {
      return { valid: false, error: 'Action type is required' }
    }

    switch (type) {
      case 'type': {
        if (typeof action.text !== 'string') {
          return { valid: false, error: 'Type action requires a string "text" property' }
        }
        return {
          valid: true,
          normalized: {
            type: 'type',
            text: action.text,
            strategy: action.strategy || 'auto'
          }
        }
      }

      case 'key': {
        if (!action.key || typeof action.key !== 'string') {
          return { valid: false, error: 'Key action requires a string "key" property' }
        }
        const rawKey = action.key.toLowerCase().trim()
        const canonical = CANONICAL_KEYS[rawKey]
        if (!canonical) {
          return { valid: false, error: `Unsupported or invalid key: "${action.key}"` }
        }
        return {
          valid: true,
          normalized: {
            type: 'key',
            key: canonical.toUpperCase()
          }
        }
      }

      case 'hotkey': {
        let keys: string[] = []
        if (Array.isArray(action.keys)) {
          keys = action.keys
        } else if (typeof action.key === 'string') {
          keys = action.key.split(/[+\s]+/).filter(Boolean)
        } else {
          return { valid: false, error: 'Hotkey action requires a string "key" or string[] "keys"' }
        }

        if (keys.length === 0) {
          return { valid: false, error: 'Hotkey must specify at least one key' }
        }

        const normalizedKeys: string[] = []
        for (const k of keys) {
          const raw = String(k).toLowerCase().trim()
          const canonical = CANONICAL_KEYS[raw]
          if (!canonical) {
            return { valid: false, error: `Unsupported key in hotkey: "${k}"` }
          }
          normalizedKeys.push(canonical.toUpperCase())
        }

        return {
          valid: true,
          normalized: {
            type: 'hotkey',
            keys: normalizedKeys
          }
        }
      }

      case 'wait': {
        const ms = Number(action.ms)
        if (isNaN(ms) || ms < 0 || ms > 60000) {
          return { valid: false, error: 'Wait action ms must be a valid number between 0 and 60000' }
        }
        return {
          valid: true,
          normalized: {
            type: 'wait',
            ms
          }
        }
      }

      case 'paste': {
        if (typeof action.text !== 'string') {
          return { valid: false, error: 'Paste action requires a string "text" property' }
        }
        return {
          valid: true,
          normalized: {
            type: 'paste',
            text: action.text
          }
        }
      }

      case 'click': {
        const button = String(action.button || 'left').toLowerCase()
        if (button !== 'left' && button !== 'right' && button !== 'middle') {
          return { valid: false, error: 'Click button must be left, right, or middle' }
        }
        return {
          valid: true,
          normalized: {
            type: 'click',
            button: button as 'left' | 'right' | 'middle'
          }
        }
      }

      // Legacy compatibility: press -> key/hotkey
      case 'press': {
        if (!action.key || typeof action.key !== 'string') {
          return { valid: false, error: 'Press action requires a string "key" property' }
        }
        if (action.modifiers && Array.isArray(action.modifiers) && action.modifiers.length > 0) {
          return ActionValidator.validateAction({
            type: 'hotkey',
            keys: [...action.modifiers, action.key]
          })
        }
        return ActionValidator.validateAction({
          type: 'key',
          key: action.key
        })
      }

      default:
        return { valid: false, error: `Unknown action type: "${type}"` }
    }
  }

  /**
   * Validates an entire array of actions.
   */
  public static validateSequence(actions: any[]): {
    valid: boolean
    error?: string
    normalized?: StructuredAction[]
  } {
    if (!Array.isArray(actions) || actions.length === 0) {
      return { valid: false, error: 'Action sequence must be a non-empty array' }
    }

    const normalized: StructuredAction[] = []
    for (let i = 0; i < actions.length; i++) {
      const res = ActionValidator.validateAction(actions[i])
      if (!res.valid) {
        return {
          valid: false,
          error: `Action at index ${i} is invalid: ${res.error}`
        }
      }
      normalized.push(res.normalized!)
    }

    return { valid: true, normalized }
  }
}
