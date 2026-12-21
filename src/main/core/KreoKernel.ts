/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SYSTEM KERNEL (KREO KERNEL)
 * ═══════════════════════════════════════════════════════════════════════════════
 * The central neural backbone of the KREO Operating System. Orchestrates the
 * bootstrap sequence of all cognitive and physical execution engines, resolves
 * operational dependencies, monitors system resource usage, and serves as the
 * single source of truth for system-wide health and diagnostics.
 *
 * @module KreoKernel
 * @author KREO Neural OS
 */

import { app, ipcMain } from 'electron'
import { eventBus } from './events/EventBus'
import { permissionManager } from './security/PermissionManager'
import { registerMemoryEngine, memoryOrchestrator } from './memory'
import { registerContextEngine, contextOrchestrator } from './context'
import { registerExecutionEngine, executionOrchestrator } from './execution'
import { registerComputerControl } from './desktop-control'
import { registerAgentFramework, agentOrchestrator } from './agents'
import { planningEngine } from './PlanningEngine'
import { fastPathExecutionLayer } from './performance/FastPathExecutionLayer'
import { latencyProfiler } from './performance/LatencyProfiler'
import { interactionStateMachine } from './hci/state/InteractionStateMachine'
import { computerVisionLoop } from './hci/vision/ComputerVisionLoop'
import { resourceOptimizationManager } from './hci/system/ResourceOptimizationManager'
import { startupRecoveryManager } from './hci/recovery/StartupRecoveryManager'
import { harnessEngine } from './harness/HarnessEngine'
import { mcpEngine } from './harness/MCPEngine'


export interface EngineBootInfo {
  name: string
  booted: boolean
  durationMs: number
  error?: string
}

export interface KernelTelemetry {
  bootDurationMs: number
  engineRegistrationOrder: string[]
  engineStatus: Record<string, 'ONLINE' | 'FAILED' | 'BOOTING'>
  failedDependencies: string[]
  memoryUsage: {
    rss: number
    heapTotal: number
    heapUsed: number
    external: number
  }
  systemHealth: 'HEALTHY' | 'DEGRADED' | 'CRITICAL'
  uptimeSeconds: number
}

export class KreoKernel {
  private static instance: KreoKernel | null = null
  private booted = false
  private bootDurationMs = 0
  private readonly engineOrder: string[] = []
  private readonly engineStatus: Record<string, 'ONLINE' | 'FAILED' | 'BOOTING'> = {}
  private readonly failedDependencies: string[] = []
  private startTime = 0

  private constructor() {
    this.registerIPCHandlers()
  }

  public static getInstance(): KreoKernel {
    if (!KreoKernel.instance) {
      KreoKernel.instance = new KreoKernel()
    }
    return KreoKernel.instance
  }

  /**
   * Boot sequence for the entire operating system.
   * Resolves engines in logical dependency order.
   */
  public async boot(): Promise<void> {
    if (this.booted) return

    console.log('[KERNEL] ⚡ KREO NEURAL KERNEL BOOT SEQUENCE INITIATED')
    this.startTime = Date.now()

    // 1. Boot EventBus
    await this.bootEngine('EventBus', async () => {
      // EventBus is automatically initialized as a singleton
    })

    // 2. Boot PermissionManager
    await this.bootEngine('PermissionManager', async () => {
      // PermissionManager is automatically initialized as a singleton
    })

    // 3. Boot Performance Engines (Phase 2)
    await this.bootEngine('LatencyProfiler', async () => {
      // Singleton
    })
    await this.bootEngine('FastPathExecutionLayer', async () => {
      await fastPathExecutionLayer.boot()
    })

    // 4. Boot Phase 3 HCI Engines
    await this.bootEngine('HCI_Subsystems', async () => {
      await startupRecoveryManager.runBootRecovery()
      resourceOptimizationManager.startMonitoring()
    })


    // 5. Boot Major Orchestrators in PARALLEL
    console.log('[KERNEL] ⚡ Booting major orchestrators in PARALLEL...')
    await Promise.all([
      this.bootEngine('MemoryEngine', async () => {
        registerMemoryEngine()
        await memoryOrchestrator.initialize()
      }),
      this.bootEngine('ContextEngine', async () => {
        registerContextEngine()
        await contextOrchestrator.initialize()
      }),
      this.bootEngine('ExecutionEngine', async () => {
        registerExecutionEngine()
        await executionOrchestrator.initialize()
      }),
      this.bootEngine('AgentFramework', async () => {
        registerAgentFramework()
        await agentOrchestrator.initialize()
      }),
      this.bootEngine('HarnessEngine', async () => {
        await harnessEngine.boot()
      })
    ])

    // 5. Boot Desktop Control
    await this.bootEngine('DesktopControlEngine', async () => {
      registerComputerControl()
    })

    // 6. Boot Planning Engine
    await this.bootEngine('PlanningEngine', async () => {
      // Already registered IPC, warm up plan stores
    })

    this.bootDurationMs = Date.now() - this.startTime
    this.booted = true

    console.log(`[KERNEL] ⚡ KREO SYSTEM FULLY ONLINE (${this.bootDurationMs}ms)`)

    eventBus.emitEvent('engine-booted', {
      bootDurationMs: this.bootDurationMs,
      engineRegistrationOrder: [...this.engineOrder],
      engineStatus: { ...this.engineStatus }
    })

    // Register shutdown flusher
    let shuttingDown = false
    let shutdownComplete = false
    app.on('before-quit', event => {
      if (shutdownComplete) return
      event.preventDefault()
      if (shuttingDown) return
      shuttingDown = true
      void this.shutdown().finally(() => {
        shutdownComplete = true
        app.quit()
      })
    })
  }

  /**
   * Safe wrapper to boot an individual system engine.
   */
  private async bootEngine(name: string, bootFn: () => Promise<void>): Promise<void> {
    const engineStart = Date.now()
    this.engineOrder.push(name)
    this.engineStatus[name] = 'BOOTING'

    try {
      console.log(`[KERNEL] Booting engine: [${name}]...`)
      await bootFn()
      this.engineStatus[name] = 'ONLINE'
      console.log(`[KERNEL] Engine [${name}] ONLINE (${Date.now() - engineStart}ms)`)
    } catch (err: any) {
      this.engineStatus[name] = 'FAILED'
      this.failedDependencies.push(name)
      console.error(`[KERNEL] CRITICAL FAULT IN ENGINE [${name}]:`, err)
    }
  }

  /**
   * Compiles current system diagnostics.
   */
  public getTelemetry(): KernelTelemetry {
    const memory = process.memoryUsage()
    const failedCount = this.failedDependencies.length
    let systemHealth: 'HEALTHY' | 'DEGRADED' | 'CRITICAL' = 'HEALTHY'

    if (failedCount > 0) {
      systemHealth = failedCount >= 3 ? 'CRITICAL' : 'DEGRADED'
    }

    return {
      bootDurationMs: this.bootDurationMs,
      engineRegistrationOrder: [...this.engineOrder],
      engineStatus: { ...this.engineStatus },
      failedDependencies: [...this.failedDependencies],
      memoryUsage: {
        rss: memory.rss,
        heapTotal: memory.heapTotal,
        heapUsed: memory.heapUsed,
        external: memory.external
      },
      systemHealth,
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000)
    }
  }

  /**
   * Shuts down sub-systems cleanly.
   */
  public async shutdown(): Promise<void> {
    console.log('[KERNEL] Clean shutdown sequence triggered...')
    try {
      const results = await Promise.allSettled([contextOrchestrator.shutdown(), mcpEngine.closeAll()])
      if (results.some(result => result.status === 'rejected')) console.error('[KERNEL] A subsystem failed to shut down.')
      console.log('[KERNEL] Shutdown complete.')
    } catch (err) {
      console.error('[KERNEL] Shutdown error:', err)
    }
  }

  /**
   * Register IPC Handlers.
   */
  private registerIPCHandlers(): void {
    ipcMain.handle('kernel-get-diagnostics', () => {
      return this.getTelemetry()
    })
  }
}

export const kreoKernel = KreoKernel.getInstance()
export default kreoKernel
