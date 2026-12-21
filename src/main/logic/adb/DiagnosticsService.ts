import { AdbResolver } from './AdbResolver'
import { AdbExecutor } from './AdbExecutor'
import { DeviceConnectionManager } from './DeviceConnectionManager'
import { AdbTelemetryEvent, ConnectionState, NormalizedDevice } from './types'

export interface AdbDiagnostics {
  adbPath: string | null
  adbVersion: string | null
  daemonStatus: string
  connectionState: ConnectionState
  activeSerial: string | null
  devices: NormalizedDevice[]
  telemetry: AdbTelemetryEvent[]
  lastError: string | null
}

export class DiagnosticsService {
  private resolver: AdbResolver
  private executor: AdbExecutor
  private connectionManager: DeviceConnectionManager
  private lastError: string | null = null

  constructor(resolver: AdbResolver, executor: AdbExecutor, connectionManager: DeviceConnectionManager) {
    this.resolver = resolver
    this.executor = executor
    this.connectionManager = connectionManager
  }

  public setLastError(error: Error | string | null) {
    if (error instanceof Error) {
      this.lastError = error.message
    } else {
      this.lastError = error || null
    }
  }

  public async getDiagnostics(): Promise<AdbDiagnostics> {
    let adbPath: string | null = null
    let adbVersion: string | null = null
    let daemonStatus = 'unknown'
    let devices: NormalizedDevice[] = []

    try {
      adbPath = await this.resolver.resolveAdbPath()
      const versionRes = await this.executor.execute(['version'], { timeoutMs: 3000 })
      adbVersion = versionRes.stdout.split('\n')[0] || 'Unknown'
      
      try {
         devices = await this.connectionManager.getNormalizedDevices()
         daemonStatus = 'running'
      } catch (e) {
         daemonStatus = 'error'
      }

    } catch (e) {
      adbPath = 'Not Found'
    }

    return {
      adbPath,
      adbVersion,
      daemonStatus,
      connectionState: this.connectionManager.getState(),
      activeSerial: this.connectionManager.getActiveSerial(),
      devices,
      telemetry: this.executor.getTelemetry(),
      lastError: this.lastError
    }
  }

  public async restartDaemon(): Promise<boolean> {
    try {
      await this.connectionManager.killDaemon()
      await this.connectionManager.startDaemon()
      return true
    } catch (e) {
      return false
    }
  }
}
