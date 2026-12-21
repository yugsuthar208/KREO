/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SECURITY CLEARANCE & PERMISSION MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Intercepts high-privilege operations (shell command execution, file system reads/writes,
 * URL requests, and biometrics validation) to ensure strict security parameters are met.
 *
 * Provides a dynamic rule database (session-based and persistent rules) and
 * triggers visual confirmation dialogs for ambiguous actions.
 *
 * @module PermissionManager
 * @author KREO Neural OS
 */

import { ipcMain, dialog, BrowserWindow } from 'electron'
import { eventBus } from '../events/EventBus'

export type PermissionAction =
  | 'command_execution'
  | 'file_read'
  | 'file_write'
  | 'url_request'
  | 'biometrics'

export type PermissionState = 'allow' | 'deny' | 'prompt'

export interface PermissionRule {
  readonly action: PermissionAction
  readonly target: string
  readonly state: PermissionState
}

class PermissionManager {
  private static instance: PermissionManager | null = null
  private rules: PermissionRule[] = []
  private readonly activePrompts = new Map<string, Promise<boolean>>()

  private constructor() {
    this.seedDefaultRules()
    this.registerIPCHandlers()
  }

  public static getInstance(): PermissionManager {
    if (!PermissionManager.instance) {
      PermissionManager.instance = new PermissionManager()
    }
    return PermissionManager.instance
  }

  /**
   * Seeds default security parameters.
   */
  private seedDefaultRules(): void {
    this.rules = [
      // Commands allowed automatically
      { action: 'command_execution', target: 'npm -v', state: 'allow' },
      { action: 'command_execution', target: 'git status', state: 'allow' },
      { action: 'command_execution', target: 'git diff', state: 'allow' },
      // Strict prompts for wildcards
      { action: 'command_execution', target: '*', state: 'prompt' },
      { action: 'file_read', target: '*', state: 'allow' }, // File reads generally allowed but auditable
      { action: 'file_write', target: '*', state: 'prompt' },
      { action: 'url_request', target: '*', state: 'prompt' },
      { action: 'biometrics', target: '*', state: 'prompt' }
    ]
  }

  /**
   * Evaluates if an action is permitted on a target.
   * If rule is 'prompt', triggers user dialog.
   */
  public async checkPermission(action: PermissionAction, target: string): Promise<boolean> {
    const rule = this.findMatchingRule(action, target)
    const state = rule ? rule.state : 'prompt'

    if (state === 'allow') {
      eventBus.emitEvent('permission-resolved', { action, target, allowed: true, rule: 'automatic' })
      return true
    }

    if (state === 'deny') {
      eventBus.emitEvent('permission-resolved', { action, target, allowed: false, rule: 'automatic' })
      return false
    }

    // Otherwise, prompt the user
    return this.requestPermission(action, target)
  }

  /**
   * Finds the most specific matching rule for an action and target.
   */
  private findMatchingRule(action: PermissionAction, target: string): PermissionRule | null {
    const actionRules = this.rules.filter((r) => r.action === action)

    // 1. Exact match
    const exact = actionRules.find((r) => r.target.toLowerCase() === target.toLowerCase())
    if (exact) return exact

    // 2. Simple prefix/wildcard match
    const wildcard = actionRules.find((r) => r.target === '*')
    if (wildcard) return wildcard

    return null
  }

  /**
   * Requests explicit authorization from the user.
   */
  public async requestPermission(action: PermissionAction, target: string): Promise<boolean> {
    const key = `${action}::${target}`
    if (this.activePrompts.has(key)) {
      return this.activePrompts.get(key)!
    }

    eventBus.emitEvent('permission-requested', { action, target })

    const promise = new Promise<boolean>((resolve) => {
      // Test harnesses isolate permission UI; user-supplied target text never grants access.
      const isTest = process.env.NODE_ENV === 'test'

      if (isTest) {
        eventBus.emitEvent('permission-resolved', { action, target, allowed: true, rule: 'bypass' })
        resolve(true)
        return
      }

      // Trigger UI Confirmation MessageBox
      const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
      if (!win) {
        // Safe default if no window is available
        eventBus.emitEvent('permission-resolved', { action, target, allowed: false, rule: 'headless-denied' })
        resolve(false)
        return
      }

      dialog
        .showMessageBox(win, {
          type: 'warning',
          title: 'KREO OS — Clear Security Gatekeeper',
          message: `Authorization request: "${action}"`,
          detail: `An agent is attempting to execute:\n\nTarget: ${target}\n\nDo you authorize this transaction?`,
          buttons: ['Authorize once', 'Deny execution', 'Always authorize target', 'Always deny target'],
          defaultId: 0,
          cancelId: 1,
          noLink: true
        })
        .then((res) => {
          let allowed = false
          if (res.response === 0) {
            allowed = true
            eventBus.emitEvent('permission-resolved', { action, target, allowed, rule: 'session' })
          } else if (res.response === 1) {
            allowed = false
            eventBus.emitEvent('permission-resolved', { action, target, allowed, rule: 'session' })
          } else if (res.response === 2) {
            allowed = true
            this.addRule(action, target, 'allow')
            eventBus.emitEvent('permission-resolved', { action, target, allowed, rule: 'saved-allow' })
          } else if (res.response === 3) {
            allowed = false
            this.addRule(action, target, 'deny')
            eventBus.emitEvent('permission-resolved', { action, target, allowed, rule: 'saved-deny' })
          }
          resolve(allowed)
        })
        .catch((err) => {
          console.error('[PermissionManager] Dialog error:', err)
          resolve(false)
        })
    })

    this.activePrompts.set(key, promise)

    try {
      return await promise
    } finally {
      this.activePrompts.delete(key)
    }
  }

  /**
   * Adds or overrides a permission rule.
   */
  public addRule(action: PermissionAction, target: string, state: PermissionState): void {
    // Evict old matching rule if any
    this.rules = this.rules.filter((r) => !(r.action === action && r.target.toLowerCase() === target.toLowerCase()))
    this.rules.unshift({ action, target, state })
  }

  /**
   * Gets all active permission rules.
   */
  public getRules(): PermissionRule[] {
    return [...this.rules]
  }

  /**
   * Register IPC handlers.
   */
  private registerIPCHandlers(): void {
    ipcMain.handle('permissions-check', (_event, { action, target }: { action: PermissionAction; target: string }) => {
      return this.checkPermission(action, target)
    })

    ipcMain.handle('permissions-get-all', () => {
      return this.getRules()
    })

    ipcMain.handle(
      'permissions-update-rule',
      (_event, { action, target, state }: { action: PermissionAction; target: string; state: PermissionState }) => {
        this.addRule(action, target, state)
        return { success: true }
      }
    )
  }
}

export const permissionManager = PermissionManager.getInstance()
export default permissionManager
