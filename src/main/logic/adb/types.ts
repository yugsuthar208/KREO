export type DeviceState = 'device' | 'offline' | 'unauthorized' | 'unknown'
export type DeviceTransport = 'usb' | 'wifi' | 'emulator' | 'unknown'

export interface NormalizedDevice {
  serial: string
  type: string
  state: DeviceState
  transport: DeviceTransport
  isWireless: boolean
  isAuthorized: boolean
  raw: string
}

export type ConnectionState =
  | 'idle'
  | 'resolving_adb'
  | 'starting_daemon'
  | 'discovering_devices'
  | 'connecting_wireless'
  | 'validating_shell'
  | 'connected'
  | 'reconnecting'
  | 'failed'

export interface AdbExecResult {
  stdout: string
  stderr: string
  exitCode: number | null
}

export interface AdbTelemetryEvent {
  operationId: string
  timestamp: string
  adbPath: string
  selectedSerial: string | null
  commandArgs: string[]
  durationMs: number
  stdout: string
  stderr: string
  exitCode: number | null
}
