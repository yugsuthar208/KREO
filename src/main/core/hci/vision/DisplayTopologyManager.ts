/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO DISPLAY TOPOLOGY MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Maps multi-monitor displays, active monitor tracking, and cursor constraints.
 *
 * @module DisplayTopologyManager
 * @author KREO Neural OS
 */

export interface MonitorInfo {
  id: number
  isPrimary: boolean
  bounds: { x: number, y: number, width: number, height: number }
  scaleFactor: number
}

class DisplayTopologyManager {
  private static instance: DisplayTopologyManager | null = null
  
  private monitors: MonitorInfo[] = [
    { id: 0, isPrimary: true, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1.0 }
  ]

  private constructor() {
    // Should hook into Electron's screen module
  }

  public static getInstance(): DisplayTopologyManager {
    if (!DisplayTopologyManager.instance) {
      DisplayTopologyManager.instance = new DisplayTopologyManager()
    }
    return DisplayTopologyManager.instance
  }

  public getMonitors(): MonitorInfo[] {
    return this.monitors
  }

  public getPrimaryMonitor(): MonitorInfo {
    return this.monitors.find(m => m.isPrimary) || this.monitors[0]
  }

  /**
   * Translates a local coordinate on a specific monitor to a global OS screen coordinate.
   */
  public localToGlobalCoords(monitorId: number, x: number, y: number): { x: number, y: number } {
    const monitor = this.monitors.find(m => m.id === monitorId)
    if (!monitor) throw new Error(`Unknown monitor ID: ${monitorId}`)
    
    return {
      x: monitor.bounds.x + x,
      y: monitor.bounds.y + y
    }
  }
}

export const displayTopologyManager = DisplayTopologyManager.getInstance()
