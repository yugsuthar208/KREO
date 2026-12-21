/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO KEYBOARD CONTROL ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Typing simulation, hotkeys (Ctrl+C/V, Alt+Tab), machine-speed vs human-speed.
 *
 * @module KeyboardControlEngine
 * @author KREO Neural OS
 */

import { humanBehaviorSimulation } from '../state/HumanBehaviorSimulation'
import { executionBehaviorProfile, ExecutionMode } from '../state/ExecutionBehaviorProfile'

const keyboard = {
  type: async (text: string) => {},
  pressKey: async (...keys: any[]) => {},
  releaseKey: async (...keys: any[]) => {}
}

class KeyboardControlEngine {
  private static instance: KeyboardControlEngine | null = null
  
  private constructor() {}

  public static getInstance(): KeyboardControlEngine {
    if (!KeyboardControlEngine.instance) {
      KeyboardControlEngine.instance = new KeyboardControlEngine()
    }
    return KeyboardControlEngine.instance
  }

  public async typeText(text: string) {
    if (executionBehaviorProfile.getMode() === ExecutionMode.MACHINE) {
      console.log(`[KeyboardControlEngine] Instantly typing: "${text}"`)
      await keyboard.type(text) // Paste or rapid type
    } else {
      console.log(`[KeyboardControlEngine] Human typing: "${text}"`)
      for (const char of text) {
        await keyboard.type(char)
        await humanBehaviorSimulation.typingDelay()
      }
    }
  }

  public async executeShortcut(shortcut: string) {
    console.log(`[KeyboardControlEngine] Executing shortcut: ${shortcut}`)
    // e.g. "Ctrl+C" -> parse and press
    const keys = shortcut.split('+')
    await keyboard.pressKey(...keys)
    await keyboard.releaseKey(...keys)
  }
}

export const keyboardControlEngine = KeyboardControlEngine.getInstance()
