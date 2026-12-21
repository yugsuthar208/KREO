import { NormalizedDevice, DeviceState, DeviceTransport } from './types'

export class DeviceParser {
  public static parseDevices(stdout: string): NormalizedDevice[] {
    const devices: NormalizedDevice[] = []
    const lines = stdout.split('\n')

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith('List of devices')) {
        continue
      }

      // Typical output:
      // 10.192.203.163:5555   device
      // emulator-5554         offline
      // 982348239048          unauthorized
      const match = trimmed.match(/^([\w.-]+(?::\d+)?)\s+(device|offline|unauthorized|recovery|bootloader|sideload)(.*)?$/i)
      
      if (match) {
        const serial = match[1]
        const stateStr = match[2].toLowerCase()
        
        let state: DeviceState = 'unknown'
        if (stateStr === 'device') state = 'device'
        else if (stateStr === 'offline') state = 'offline'
        else if (stateStr === 'unauthorized') state = 'unauthorized'

        let transport: DeviceTransport = 'usb'
        let isWireless = false

        if (serial.includes(':') && serial.match(/^\d+\.\d+\.\d+\.\d+:\d+$/)) {
          transport = 'wifi'
          isWireless = true
        } else if (serial.startsWith('emulator-') || serial.startsWith('localhost:')) {
          transport = 'emulator'
        }

        devices.push({
          serial,
          type: transport === 'emulator' ? 'Emulator' : (isWireless ? 'Wireless Device' : 'USB Device'),
          state,
          transport,
          isWireless,
          isAuthorized: state === 'device',
          raw: trimmed
        })
      }
    }

    return devices
  }
}
