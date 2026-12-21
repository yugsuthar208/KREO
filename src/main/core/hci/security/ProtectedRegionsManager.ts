/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PROTECTED REGIONS MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Blocks automation from touching banking, password managers,
 * and system-critical apps/domains.
 *
 * @module ProtectedRegionsManager
 * @author KREO Neural OS
 */

import { ipcMain } from 'electron'

class ProtectedRegionsManager {
  private static instance: ProtectedRegionsManager | null = null

  private protectedApps = new Set<string>([
    'taskmgr', 'regedit', 'cmd', 'powershell',
    'keepass', '1password', 'bitwarden', 'lastpass'
  ])

  private protectedDomains = new Set<string>([
    'sbi.co.in', 'hdfcbank.com', 'icicibank.com', 'axisbank.com',
    'paypal.com', 'bankofamerica.com', 'chase.com', 'wellsfargo.com',
    'irs.gov', 'accounts.google.com', 'login.microsoftonline.com'
  ])

  private constructor() {
    this.registerIPCHandlers()
  }

  public static getInstance(): ProtectedRegionsManager {
    if (!ProtectedRegionsManager.instance) {
      ProtectedRegionsManager.instance = new ProtectedRegionsManager()
    }
    return ProtectedRegionsManager.instance
  }

  public addProtectedApp(processName: string): void {
    this.protectedApps.add(processName.toLowerCase())
  }

  public addProtectedDomain(domain: string): void {
    this.protectedDomains.add(domain.toLowerCase())
  }

  public isProtected(target: string): boolean {
    const lower = target.toLowerCase()
    if ([...this.protectedApps].some(app => lower.includes(app))) return true
    if ([...this.protectedDomains].some(domain => lower.includes(domain))) return true
    return false
  }

  public removeProtectedApp(processName: string): void {
    this.protectedApps.delete(processName.toLowerCase())
  }

  public getProtectedList(): { apps: string[]; domains: string[] } {
    return {
      apps: [...this.protectedApps],
      domains: [...this.protectedDomains]
    }
  }

  private registerIPCHandlers(): void {
    ipcMain.handle('protected-check', (_e, target: string) => this.isProtected(target))
    ipcMain.handle('protected-list', () => this.getProtectedList())
    ipcMain.handle('protected-add-app', (_e, app: string) => this.addProtectedApp(app))
    ipcMain.handle('protected-add-domain', (_e, domain: string) => this.addProtectedDomain(domain))
  }
}

export const protectedRegionsManager = ProtectedRegionsManager.getInstance()
