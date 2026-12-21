/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO COMPUTER VISION LOOP
 * ═══════════════════════════════════════════════════════════════════════════════
 * Bounded native observation polling. Screenshot/OCR fallback is not implemented here.
 *
 * @module ComputerVisionLoop
 * @author KREO Neural OS
 */

import { screenDiffEngine } from './ScreenDiffEngine'
import { nativeUIAccessibilityBridge } from './NativeUIAccessibilityBridge'
import type { UIElementNode } from './NativeUIAccessibilityBridge'

class ComputerVisionLoop {
  private static instance: ComputerVisionLoop | null = null
  
  private loopTimer: NodeJS.Timeout | null = null
  private isRunning: boolean = false
  private refreshRateMs: number = 300 // default
  private generation = 0
  private latestObservation: UIElementNode | null = null

  private constructor() {}

  public static getInstance(): ComputerVisionLoop {
    if (!ComputerVisionLoop.instance) {
      ComputerVisionLoop.instance = new ComputerVisionLoop()
    }
    return ComputerVisionLoop.instance
  }

  public start(refreshRateMs: number = 300) {
    if (this.isRunning) return
    this.refreshRateMs = refreshRateMs
    this.isRunning = true
    
    console.log(`[ComputerVisionLoop] Vision Loop started at ${this.refreshRateMs}ms`)
    void this.runCycle(++this.generation)
  }

  public stop() {
    this.isRunning = false
    this.generation++
    this.latestObservation = null
    if (this.loopTimer) {
      clearTimeout(this.loopTimer)
      this.loopTimer = null
    }
    console.log('[ComputerVisionLoop] Vision Loop stopped.')
  }

  public setRefreshRate(newRateMs: number) {
    this.refreshRateMs = newRateMs
    if (!this.isRunning) return
    this.stop()
    this.start(newRateMs)
  }

  public getLatestObservation(): UIElementNode | null {
    return this.latestObservation ? structuredClone(this.latestObservation) : null
  }

  private async runCycle(generation: number) {
    if (!this.isRunning || generation !== this.generation) return
    const start = Date.now()

    try {
      const nativeTree = await nativeUIAccessibilityBridge.getActiveWindowUITree()
      if (!this.isRunning || generation !== this.generation) return
      this.latestObservation = nativeTree
      if (nativeTree) screenDiffEngine.hasScreenChanged(Buffer.from(JSON.stringify(nativeTree)))
    } catch (err: any) {
      console.error('[ComputerVisionLoop] Cycle error:', err.message)
    }

    // Schedule next tick
    const elapsed = Date.now() - start
    const nextTick = Math.max(0, this.refreshRateMs - elapsed)
    
    if (this.isRunning && generation === this.generation) {
      this.loopTimer = setTimeout(() => void this.runCycle(generation), nextTick)
    }
  }
}

export const computerVisionLoop = ComputerVisionLoop.getInstance()
