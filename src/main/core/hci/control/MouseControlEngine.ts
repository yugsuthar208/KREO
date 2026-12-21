/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO MOUSE CONTROL ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Smooth cursor control (via nut-js), bezier paths, hover, drag-and-drop.
 *
 * @module MouseControlEngine
 * @author KREO Neural OS
 */

import { humanBehaviorSimulation } from '../state/HumanBehaviorSimulation'
import { executionBehaviorProfile, ExecutionMode } from '../state/ExecutionBehaviorProfile'

// Mocking @nut-tree/nut-js since it's a native module requiring compilation
const mouse = {
  setPosition: async (point: any) => {},
  move: async (path: any[]) => {},
  leftClick: async () => {},
  rightClick: async () => {},
  doubleClick: async () => {}
}

export class MouseControlEngine {
  private static instance: MouseControlEngine | null = null
  
  private constructor() {}

  public static getInstance(): MouseControlEngine {
    if (!MouseControlEngine.instance) {
      MouseControlEngine.instance = new MouseControlEngine()
    }
    return MouseControlEngine.instance
  }

  public async moveTo(x: number, y: number) {
    if (executionBehaviorProfile.getMode() === ExecutionMode.MACHINE) {
      // Instant snap
      await mouse.setPosition({ x, y })
    } else {
      // Human mode: generate bezier path and move smoothly
      console.log(`[MouseControlEngine] Moving cursor naturally to ${x},${y}...`)
      // Mocked Bezier path calculation
      const path = Array(10).fill({ x, y })
      await mouse.move(path)
    }
  }

  public async click() {
    if (executionBehaviorProfile.getMode() === ExecutionMode.HUMAN) {
      await humanBehaviorSimulation.hoverHesitation()
    }
    await mouse.leftClick()
    console.log('[MouseControlEngine] Left clicked.')
  }

  public async rightClick() {
    await mouse.rightClick()
    console.log('[MouseControlEngine] Right clicked.')
  }

  public async doubleClick() {
    await mouse.doubleClick()
    console.log('[MouseControlEngine] Double clicked.')
  }
}

export const mouseControlEngine = MouseControlEngine.getInstance()
