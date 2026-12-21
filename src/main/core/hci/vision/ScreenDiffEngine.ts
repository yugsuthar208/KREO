/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SCREEN DIFF ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Performance optimizer. Analyzes only changed screen regions to avoid continuous 
 * full-screen OCR.
 *
 * @module ScreenDiffEngine
 * @author KREO Neural OS
 */

import crypto from 'crypto'

export interface RegionBounds {
  x: number
  y: number
  width: number
  height: number
}

class ScreenDiffEngine {
  private static instance: ScreenDiffEngine | null = null
  
  private previousFrameHash: string | null = null
  private regionHashes: Map<string, string> = new Map() // 'x,y,w,h' -> hash

  private constructor() {}

  public static getInstance(): ScreenDiffEngine {
    if (!ScreenDiffEngine.instance) {
      ScreenDiffEngine.instance = new ScreenDiffEngine()
    }
    return ScreenDiffEngine.instance
  }

  /**
   * Compares the new frame against the previous frame. 
   * Returns true if the screen has changed significantly.
   */
  public hasScreenChanged(imageBuffer: Buffer): boolean {
    const currentHash = crypto.createHash('sha1').update(imageBuffer).digest('hex')
    
    if (this.previousFrameHash === currentHash) {
      return false
    }

    this.previousFrameHash = currentHash
    return true
  }

  /**
   * In a real implementation, this would chunk the image buffer into grid sectors
   * and only return the bounds of the sectors whose hashes changed.
   */
  public getChangedRegions(imageBuffer: Buffer): RegionBounds[] {
    if (!this.hasScreenChanged(imageBuffer)) {
      return []
    }

    // Placeholder: Return the full screen if we detect a change but lack grid math
    return [{ x: 0, y: 0, width: 1920, height: 1080 }]
  }

  public resetDiffState() {
    this.previousFrameHash = null
    this.regionHashes.clear()
  }
}

export const screenDiffEngine = ScreenDiffEngine.getInstance()
