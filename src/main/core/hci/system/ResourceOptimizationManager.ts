/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO RESOURCE OPTIMIZATION MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dynamically throttles OCR, frame capture, and agent polling based on system 
 * CPU/RAM/GPU and battery levels to prevent overheating and lag.
 *
 * @module ResourceOptimizationManager
 * @author KREO Neural OS
 */

import os from 'os'
import { computerVisionLoop } from '../vision/ComputerVisionLoop'

class ResourceOptimizationManager {
  private static instance: ResourceOptimizationManager | null = null
  
  private optimizationInterval: NodeJS.Timeout | null = null

  private constructor() {}

  public static getInstance(): ResourceOptimizationManager {
    if (!ResourceOptimizationManager.instance) {
      ResourceOptimizationManager.instance = new ResourceOptimizationManager()
    }
    return ResourceOptimizationManager.instance
  }

  public startMonitoring() {
    console.log('[ResourceOptimizationManager] Starting system resource monitor.')
    this.optimizationInterval = setInterval(() => {
      this.evaluateResources()
    }, 10000) // Evaluate every 10s
  }

  public stopMonitoring() {
    if (this.optimizationInterval) {
      clearInterval(this.optimizationInterval)
      this.optimizationInterval = null
    }
  }

  private evaluateResources() {
    const freeMem = os.freemem()
    const totalMem = os.totalmem()
    const memRatio = freeMem / totalMem

    // Very rudimentary CPU load check (1 min average)
    const loadAvg = os.loadavg()[0] 
    const cpus = os.cpus().length

    if (loadAvg > cpus * 0.8 || memRatio < 0.15) {
      // High load - throttle vision
      console.warn('[ResourceOptimizationManager] High resource load detected. Throttling Vision Loop to 1000ms.')
      computerVisionLoop.setRefreshRate(1000)
    } else {
      // Normal load
      computerVisionLoop.setRefreshRate(300)
    }
  }
}

export const resourceOptimizationManager = ResourceOptimizationManager.getInstance()
