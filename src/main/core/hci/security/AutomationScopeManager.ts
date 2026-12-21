/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AUTOMATION SCOPE MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Defines automation boundaries (which apps, folders, monitors, websites KREO 
 * is allowed to touch).
 *
 * @module AutomationScopeManager
 * @author KREO Neural OS
 */

export interface ScopeBoundaries {
  allowedApps: string[]
  blockedApps: string[]
  allowedDomains: string[]
  blockedDomains: string[]
  allowedMonitors: number[] // Monitor indices
}

class AutomationScopeManager {
  private static instance: AutomationScopeManager | null = null
  
  private scope: ScopeBoundaries = {
    allowedApps: ['*'], // Default allow all, refine as needed
    blockedApps: ['Taskmgr.exe', 'regedit.exe', 'cmd.exe', 'powershell.exe'], // Critical system tools
    allowedDomains: ['*'],
    blockedDomains: ['*banking*', '*crypto*'], // Sensible defaults
    allowedMonitors: [0] // Default to primary monitor only for safety
  }

  private constructor() {}

  public static getInstance(): AutomationScopeManager {
    if (!AutomationScopeManager.instance) {
      AutomationScopeManager.instance = new AutomationScopeManager()
    }
    return AutomationScopeManager.instance
  }

  public updateScope(newScope: Partial<ScopeBoundaries>) {
    this.scope = { ...this.scope, ...newScope }
  }

  public isAppAllowed(executableName: string): boolean {
    const lowerName = executableName.toLowerCase()
    
    for (const blocked of this.scope.blockedApps) {
      if (blocked === '*' || lowerName.includes(blocked.toLowerCase())) return false
    }

    for (const allowed of this.scope.allowedApps) {
      if (allowed === '*' || lowerName.includes(allowed.toLowerCase())) return true
    }

    return false
  }

  public isDomainAllowed(url: string): boolean {
    const lowerUrl = url.toLowerCase()

    for (const blocked of this.scope.blockedDomains) {
      const pattern = blocked.replace(/\*/g, '.*')
      if (new RegExp(pattern).test(lowerUrl)) return false
    }

    return true
  }

  public isMonitorAllowed(monitorIndex: number): boolean {
    return this.scope.allowedMonitors.includes(monitorIndex)
  }
}

export const automationScopeManager = AutomationScopeManager.getInstance()
