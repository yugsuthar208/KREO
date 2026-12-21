/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO UI ELEMENT MEMORY
 * ═══════════════════════════════════════════════════════════════════════════════
 * Caches button locations, layouts, and app regions to bypass repeated vision scans.
 *
 * @module UIElementMemory
 * @author KREO Neural OS
 */

import { RegionBounds } from './ScreenDiffEngine'

export interface CachedUIElement {
  id: string
  name: string
  bounds: RegionBounds
  appName: string
  lastSeenTimestamp: number
}

class UIElementMemory {
  private static instance: UIElementMemory | null = null
  
  private elements: Map<string, CachedUIElement> = new Map()
  private cacheTTL: number = 300000 // 5 minutes

  private constructor() {
    setInterval(() => this.pruneExpired(), 60000)
  }

  public static getInstance(): UIElementMemory {
    if (!UIElementMemory.instance) {
      UIElementMemory.instance = new UIElementMemory()
    }
    return UIElementMemory.instance
  }

  private generateKey(appName: string, elementName: string): string {
    return `${appName.toLowerCase()}::${elementName.toLowerCase()}`
  }

  public memorizeElement(appName: string, elementName: string, bounds: RegionBounds) {
    const key = this.generateKey(appName, elementName)
    this.elements.set(key, {
      id: key,
      name: elementName,
      appName,
      bounds,
      lastSeenTimestamp: Date.now()
    })
    console.log(`[UIElementMemory] Memorized location for ${elementName} in ${appName}`)
  }

  public recallElement(appName: string, elementName: string): CachedUIElement | null {
    const key = this.generateKey(appName, elementName)
    const element = this.elements.get(key)
    
    if (element) {
      // Touch timestamp on successful recall
      element.lastSeenTimestamp = Date.now()
      return element
    }
    return null
  }

  public forgetApp(appName: string) {
    const prefix = `${appName.toLowerCase()}::`
    for (const key of this.elements.keys()) {
      if (key.startsWith(prefix)) {
        this.elements.delete(key)
      }
    }
  }

  private pruneExpired() {
    const now = Date.now()
    let pruned = 0
    for (const [key, element] of this.elements.entries()) {
      if (now - element.lastSeenTimestamp > this.cacheTTL) {
        this.elements.delete(key)
        pruned++
      }
    }
    if (pruned > 0) {
      console.log(`[UIElementMemory] Pruned ${pruned} expired element locations.`)
    }
  }
}

export const uiElementMemory = UIElementMemory.getInstance()
