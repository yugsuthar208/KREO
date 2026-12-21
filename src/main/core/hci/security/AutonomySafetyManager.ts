/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AUTONOMY SAFETY MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Emergency kill switch, dangerous action blocking, and execution replay logs.
 *
 * @module AutonomySafetyManager
 * @author KREO Neural OS
 */

import { eventBus } from '../../events/EventBus'

class AutonomySafetyManager {
  private static instance: AutonomySafetyManager | null = null
  
  private isEmergencyStopped: boolean = false
  private isPaused: boolean = false
  private actionLog: any[] = []

  private constructor() {
    // Listen for global panic shortcuts or commands
    eventBus.subscribe('safety-trigger', (msg) => {
       if (msg.payload?.action === 'emergency-stop') {
         this.triggerEmergencyStop(msg.payload?.reason || 'External panic signal')
       }
    })
  }

  public static getInstance(): AutonomySafetyManager {
    if (!AutonomySafetyManager.instance) {
      AutonomySafetyManager.instance = new AutonomySafetyManager()
    }
    return AutonomySafetyManager.instance
  }

  public triggerEmergencyStop(reason: string) {
    console.warn(`[AutonomySafetyManager] 🚨 EMERGENCY STOP TRIGGERED: ${reason}`)
    this.isEmergencyStopped = true
    this.isPaused = true
    // Emit global kill signal to stop all active loops
    eventBus.emitEvent('system-emergency-stop', { timestamp: Date.now(), reason })
  }

  public pauseAutomation() {
    this.isPaused = true
    eventBus.emitEvent('system-automation-paused', { timestamp: Date.now() })
  }

  public resumeAutomation() {
    if (this.isEmergencyStopped) {
      console.warn('[AutonomySafetyManager] Cannot resume: System is in EMERGENCY STOP state.')
      return
    }
    this.isPaused = false
    eventBus.emitEvent('system-automation-resumed', { timestamp: Date.now() })
  }

  public isSystemHalted(): boolean {
    return this.isEmergencyStopped || this.isPaused
  }

  public logAction(action: any) {
    this.actionLog.push({ ...action, timestamp: Date.now() })
    if (this.actionLog.length > 500) {
      this.actionLog.shift()
    }
  }

  public getActionReplayLog() {
    return [...this.actionLog]
  }

  public resetEmergencyState() {
    this.isEmergencyStopped = false
    this.isPaused = false
    console.log('[AutonomySafetyManager] Emergency state cleared. Systems nominal.')
  }
}

export const autonomySafetyManager = AutonomySafetyManager.getInstance()
