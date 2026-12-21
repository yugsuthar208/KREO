export class AdbError extends Error {
  constructor(message: string, public readonly originalError?: Error | string) {
    super(message)
    this.name = 'AdbError'
  }
}

export class AdbNotFoundError extends AdbError {
  constructor(message = 'ADB executable not found in priority resolution paths.') {
    super(message)
    this.name = 'AdbNotFoundError'
  }
}

export class AdbPermissionError extends AdbError {
  constructor(message = 'Insufficient permissions to execute ADB.') {
    super(message)
    this.name = 'AdbPermissionError'
  }
}

export class DeviceUnauthorizedError extends AdbError {
  constructor(message = 'Device is unauthorized. Please accept the RSA prompt on the device screen.') {
    super(message)
    this.name = 'DeviceUnauthorizedError'
  }
}

export class DeviceOfflineError extends AdbError {
  constructor(message = 'Device is offline. Restart ADB daemon or check physical connection.') {
    super(message)
    this.name = 'DeviceOfflineError'
  }
}

export class WirelessConnectError extends AdbError {
  constructor(message = 'Failed to establish wireless connection to device. TCP/IP daemon may not be running.') {
    super(message)
    this.name = 'WirelessConnectError'
  }
}

export class AdbTimeoutError extends AdbError {
  constructor(message = 'ADB operation timed out.') {
    super(message)
    this.name = 'AdbTimeoutError'
  }
}

export class AdbDaemonError extends AdbError {
  constructor(message = 'ADB daemon encountered an error or crashed.') {
    super(message)
    this.name = 'AdbDaemonError'
  }
}
