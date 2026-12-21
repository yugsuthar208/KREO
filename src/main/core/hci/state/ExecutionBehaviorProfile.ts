/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO EXECUTION BEHAVIOR PROFILE
 * ═══════════════════════════════════════════════════════════════════════════════
 * System-level toggle between MACHINE MODE and HUMAN MODE.
 *
 * @module ExecutionBehaviorProfile
 * @author KREO Neural OS
 */

export enum ExecutionMode {
  MACHINE = 'MACHINE', // ultra fast, direct execution, no delays
  HUMAN = 'HUMAN'      // realistic movement, hover pauses, adaptive typing
}

class ExecutionBehaviorProfile {
  private static instance: ExecutionBehaviorProfile | null = null
  
  private currentMode: ExecutionMode = ExecutionMode.MACHINE

  private constructor() {}

  public static getInstance(): ExecutionBehaviorProfile {
    if (!ExecutionBehaviorProfile.instance) {
      ExecutionBehaviorProfile.instance = new ExecutionBehaviorProfile()
    }
    return ExecutionBehaviorProfile.instance
  }

  public setMode(mode: ExecutionMode) {
    console.log(`[ExecutionBehaviorProfile] Switched to ${mode} mode.`)
    this.currentMode = mode
  }

  public getMode(): ExecutionMode {
    return this.currentMode
  }

  public isHumanMode(): boolean {
    return this.currentMode === ExecutionMode.HUMAN
  }
}

export const executionBehaviorProfile = ExecutionBehaviorProfile.getInstance()
