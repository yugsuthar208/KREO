/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO HUMAN BEHAVIOR SIMULATION
 * ═══════════════════════════════════════════════════════════════════════════════
 * Generates realistic delays, hover hesitation, and adaptive reading pauses.
 *
 * @module HumanBehaviorSimulation
 * @author KREO Neural OS
 */

import { executionBehaviorProfile } from './ExecutionBehaviorProfile'

class HumanBehaviorSimulation {
  private static instance: HumanBehaviorSimulation | null = null
  
  private constructor() {}

  public static getInstance(): HumanBehaviorSimulation {
    if (!HumanBehaviorSimulation.instance) {
      HumanBehaviorSimulation.instance = new HumanBehaviorSimulation()
    }
    return HumanBehaviorSimulation.instance
  }

  /**
   * Helper to sleep for ms. Returns immediately if in MACHINE mode.
   */
  public async delay(minMs: number, maxMs: number): Promise<void> {
    if (!executionBehaviorProfile.isHumanMode()) return // Instant in Machine Mode
    
    const ms = Math.floor(Math.random() * (maxMs - minMs + 1) + minMs)
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  public async readingPause(textLength: number): Promise<void> {
    // Roughly 200 WPM reading speed
    if (!executionBehaviorProfile.isHumanMode()) return
    const words = textLength / 5 // avg word length
    const minutes = words / 200
    const ms = minutes * 60 * 1000
    await this.delay(ms * 0.8, ms * 1.2) // slight variance
  }

  public async hoverHesitation(): Promise<void> {
    await this.delay(100, 400) // Quick hesitation before clicking
  }

  public async typingDelay(): Promise<void> {
    await this.delay(30, 150) // Realistic variance between keystrokes
  }
}

export const humanBehaviorSimulation = HumanBehaviorSimulation.getInstance()
