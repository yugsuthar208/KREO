/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AUTONOMY MODE MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Enforces autonomy levels.
 * LEVEL 0: Manual approval for everything
 * LEVEL 1: Approve sensitive actions only
 * LEVEL 2: Semi-autonomous workflows
 * LEVEL 3: Full trusted autonomy
 *
 * @module AutonomyModeManager
 * @author KREO Neural OS
 */

export enum AutonomyLevel {
  LEVEL_0_MANUAL = 0,
  LEVEL_1_SENSITIVE_ONLY = 1,
  LEVEL_2_SEMI_AUTONOMOUS = 2,
  LEVEL_3_FULL_AUTONOMY = 3
}

class AutonomyModeManager {
  private static instance: AutonomyModeManager | null = null
  
  private currentLevel: AutonomyLevel = AutonomyLevel.LEVEL_1_SENSITIVE_ONLY

  private constructor() {}

  public static getInstance(): AutonomyModeManager {
    if (!AutonomyModeManager.instance) {
      AutonomyModeManager.instance = new AutonomyModeManager()
    }
    return AutonomyModeManager.instance
  }

  public setLevel(level: AutonomyLevel) {
    console.log(`[AutonomyModeManager] Autonomy Level shifted to: ${AutonomyLevel[level]}`)
    this.currentLevel = level
  }

  public getLevel(): AutonomyLevel {
    return this.currentLevel
  }

  /**
   * Checks if an action requires manual user approval based on current autonomy level.
   * @param isSensitive Whether the action is classified as sensitive (e.g. sending emails, payments)
   */
  public requiresApproval(isSensitive: boolean): boolean {
    switch (this.currentLevel) {
      case AutonomyLevel.LEVEL_0_MANUAL:
        return true // Everything requires approval
      case AutonomyLevel.LEVEL_1_SENSITIVE_ONLY:
      case AutonomyLevel.LEVEL_2_SEMI_AUTONOMOUS:
        return isSensitive // Approve only if sensitive
      case AutonomyLevel.LEVEL_3_FULL_AUTONOMY:
        return false // YOLO Mode
      default:
        return true
    }
  }
}

export const autonomyModeManager = AutonomyModeManager.getInstance()
