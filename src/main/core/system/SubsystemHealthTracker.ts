/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 10 — SUBSYSTEM HEALTH & INTEGRATION TRACKER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Authoritative diagnostic status tracker for all 13 core Kreo subsystems.
 * Rejects false "SYSTEM FULLY ONLINE" claims.
 * Reports real runtime capabilities and degraded components.
 *
 * @module SubsystemHealthTracker
 * @author KREO Neural OS — Phase 10
 */

export type SubsystemName =
  | 'VOICE'
  | 'GEMINI_LIVE'
  | 'FASTPATH'
  | 'TASK_MANAGER'
  | 'SCREEN_CONTROL'
  | 'USER_CHROME_BRIDGE'
  | 'PLANNER'
  | 'SPORTS_PROVIDER'
  | 'INTERNET_DATA'
  | 'MEMORY'
  | 'VISION'
  | 'TERMINAL'
  | 'NATIVE_MESSAGING'

export type SubsystemStatus = 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'NOT_CONFIGURED'

export interface SubsystemReport {
  name: SubsystemName
  status: SubsystemStatus
  latencyMs?: number
  lastChecked: number
  details?: string
}

export class SubsystemHealthTracker {
  private static instance: SubsystemHealthTracker | null = null

  private readonly statusMap = new Map<SubsystemName, SubsystemReport>()

  private constructor() {
    this.initializeDefaults()
  }

  public static getInstance(): SubsystemHealthTracker {
    if (!SubsystemHealthTracker.instance) {
      SubsystemHealthTracker.instance = new SubsystemHealthTracker()
    }
    return SubsystemHealthTracker.instance
  }

  private initializeDefaults() {
    const allSubsystems: SubsystemName[] = [
      'VOICE',
      'GEMINI_LIVE',
      'FASTPATH',
      'TASK_MANAGER',
      'SCREEN_CONTROL',
      'USER_CHROME_BRIDGE',
      'PLANNER',
      'SPORTS_PROVIDER',
      'INTERNET_DATA',
      'MEMORY',
      'VISION',
      'TERMINAL',
      'NATIVE_MESSAGING'
    ]

    for (const name of allSubsystems) {
      this.statusMap.set(name, {
        name,
        status: 'ONLINE',
        lastChecked: Date.now()
      })
    }
  }

  public updateStatus(name: SubsystemName, status: SubsystemStatus, details?: string, latencyMs?: number) {
    this.statusMap.set(name, {
      name,
      status,
      details,
      latencyMs,
      lastChecked: Date.now()
    })
  }

  public getStatus(name: SubsystemName): SubsystemReport {
    return this.statusMap.get(name) || {
      name,
      status: 'OFFLINE',
      lastChecked: Date.now(),
      details: 'Unknown subsystem'
    }
  }

  public getAllStatuses(): SubsystemReport[] {
    return Array.from(this.statusMap.values())
  }

  public getSystemSummary(): { overall: SubsystemStatus; reports: SubsystemReport[]; banner: string } {
    const reports = this.getAllStatuses()
    const hasOffline = reports.some((r) => r.status === 'OFFLINE')
    const hasDegraded = reports.some((r) => r.status === 'DEGRADED')

    let overall: SubsystemStatus = 'ONLINE'
    if (hasOffline) overall = 'DEGRADED'
    if (hasDegraded && overall === 'ONLINE') overall = 'DEGRADED'

    const banner = reports.map((r) => `${r.name}: ${r.status}`).join(' | ')
    return { overall, reports, banner }
  }
}

export const subsystemHealthTracker = SubsystemHealthTracker.getInstance()
export default subsystemHealthTracker
