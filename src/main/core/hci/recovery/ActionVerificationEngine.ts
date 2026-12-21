/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO ACTION VERIFICATION ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Visually or natively verifies that an action succeeded 
 * (e.g., did the modal close? did the URL change?).
 *
 * @module ActionVerificationEngine
 * @author KREO Neural OS
 */

import { nativeUIAccessibilityBridge, type UIElementNode } from '../vision/NativeUIAccessibilityBridge'

class ActionVerificationEngine {
  private static instance: ActionVerificationEngine | null = null
  
  private constructor() {}

  public static getInstance(): ActionVerificationEngine {
    if (!ActionVerificationEngine.instance) {
      ActionVerificationEngine.instance = new ActionVerificationEngine()
    }
    return ActionVerificationEngine.instance
  }

  public async verifyClickSuccess(expectedElementToDisappear?: string, before?: UIElementNode): Promise<boolean> {
    if (!expectedElementToDisappear?.trim() || !before?.windowIdentity) return false
    const name = expectedElementToDisappear.trim().toLowerCase()
    const count = (node: UIElementNode): number => Number(node.name.trim().toLowerCase() === name)
      + node.children.reduce((total, child) => total + count(child), 0)
    if (count(before) !== 1) return false
    const after = await nativeUIAccessibilityBridge.getActiveWindowUITree(true)
    // A bounded tree cannot prove absence. Providers must explicitly establish completeness.
    return Boolean(after?.observationComplete && after.windowIdentity === before.windowIdentity && count(after) === 0)
  }
}

export const actionVerificationEngine = ActionVerificationEngine.getInstance()
