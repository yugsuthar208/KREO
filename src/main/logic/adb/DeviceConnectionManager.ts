import { AdbExecutor } from './AdbExecutor'
import { DeviceParser } from './DeviceParser'
import { ConnectionState, NormalizedDevice } from './types'
import { WirelessConnectError, DeviceUnauthorizedError, DeviceOfflineError } from './AdbErrors'

export class DeviceConnectionManager {
  private executor: AdbExecutor
  private state: ConnectionState = 'idle'
  private activeSerial: string | null = null
  private stateListener?: (state: ConnectionState) => void

  constructor(executor: AdbExecutor) {
    this.executor = executor
  }

  public setStateListener(listener: (state: ConnectionState) => void) {
    this.stateListener = listener
  }

  private updateState(newState: ConnectionState) {
    this.state = newState
    if (this.stateListener) {
      this.stateListener(newState)
    }
  }

  public getState(): ConnectionState {
    return this.state
  }

  public getActiveSerial(): string | null {
    return this.activeSerial
  }

  public async getNormalizedDevices(): Promise<NormalizedDevice[]> {
    const { stdout } = await this.executor.execute(['devices'], { timeoutMs: 5000 })
    return DeviceParser.parseDevices(stdout)
  }

  public async startDaemon(): Promise<void> {
    this.updateState('starting_daemon')
    await this.executor.execute(['start-server'], { timeoutMs: 15000 })
  }

  public async killDaemon(): Promise<void> {
    await this.executor.execute(['kill-server'], { timeoutMs: 15000 })
  }

  public async connectWireless(ip: string, port: string, retries = 2): Promise<NormalizedDevice> {
    const serial = `${ip}:${port}`
    let attempt = 0
    let delay = 1000

    while (attempt <= retries) {
      try {
        this.updateState('resolving_adb')
        // Implicitly checks resolver via executor
        
        await this.startDaemon()
        
        this.updateState('connecting_wireless')
        const connectRes = await this.executor.execute(['connect', serial], { timeoutMs: 10000 })
        const out = connectRes.stdout.toLowerCase()

        if (!out.includes('connected to') && !out.includes('already connected')) {
           throw new WirelessConnectError(`Connect failed: ${connectRes.stdout}`)
        }

        this.updateState('discovering_devices')
        const devices = await this.getNormalizedDevices()
        const target = devices.find(d => d.serial === serial)

        if (!target) {
          throw new WirelessConnectError(`Device ${serial} not found in device list after connection.`)
        }

        if (target.state === 'unauthorized') throw new DeviceUnauthorizedError()
        if (target.state === 'offline') throw new DeviceOfflineError()

        this.updateState('validating_shell')
        const validation = await this.executor.execute(['shell', 'echo', 'connected'], { 
          timeoutMs: 5000,
          serial
        })

        if (!validation.stdout.includes('connected')) {
          throw new WirelessConnectError(`Shell validation failed. Output: ${validation.stdout}`)
        }

        this.activeSerial = serial
        this.updateState('connected')
        return target

      } catch (error: any) {
        attempt++
        if (attempt > retries) {
          this.updateState('failed')
          throw error
        }
        
        this.updateState('reconnecting')
        
        // Self-healing block
        if (error instanceof DeviceOfflineError || error.message.includes('daemon')) {
           await this.killDaemon()
        }
        
        await new Promise(r => setTimeout(r, delay))
        delay *= 2 // Exponential backoff
      }
    }
    
    this.updateState('failed')
    throw new WirelessConnectError('Exceeded maximum retry attempts.')
  }

  public async disconnect(): Promise<void> {
    if (!this.activeSerial) return
    try {
      await this.executor.execute(['disconnect', this.activeSerial], { timeoutMs: 5000 })
    } catch (e) {
      // Ignore disconnect errors
    } finally {
      this.activeSerial = null
      this.updateState('idle')
    }
  }
}
