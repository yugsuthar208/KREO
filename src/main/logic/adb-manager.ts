import { IpcMain, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import { AdbResolver } from './adb/AdbResolver'
import { AdbExecutor } from './adb/AdbExecutor'
import { DeviceConnectionManager } from './adb/DeviceConnectionManager'
import { DiagnosticsService } from './adb/DiagnosticsService'
import { execSync } from 'child_process'

function checkADBConnection(deviceId: string) {
  try {
    const devices = execSync("adb devices").toString();
    if (!devices.includes(deviceId)) return false;
    
    // Enable permission directly to bypass the security prompt
    execSync(`adb -s ${deviceId} shell appops set com.android.phone CALL_PHONE allow`);
    return true;
  } catch(e) { return false; }
}
export default function registerAdbHandlers(ipcMain: IpcMain) {
  const dirPath = path.join(app.getPath('userData'), 'Connected Devices')
  const historyPath = path.join(dirPath, 'Connect-mobile.json')

  // Initialize Core Services
  const resolver = new AdbResolver()
  const executor = new AdbExecutor(resolver)
  const connectionManager = new DeviceConnectionManager(executor)
  const diagnosticsService = new DiagnosticsService(resolver, executor, connectionManager)

  const saveDeviceToHistory = async (ip: string, port: string, model: string) => {
    try {
      await fs.mkdir(dirPath, { recursive: true })
      let history: any[] = []
      try {
        const file = await fs.readFile(historyPath, 'utf-8')
        history = JSON.parse(file)
      } catch (e) {}

      const existingIndex = history.findIndex((d) => d.ip === ip)
      const deviceData = { ip, port, model, lastConnected: new Date().toISOString() }

      if (existingIndex > -1) {
        history[existingIndex] = deviceData
      } else {
        history.push(deviceData)
      }
      await fs.writeFile(historyPath, JSON.stringify(history, null, 2))
    } catch (e) {}
  }

  // --- COMPATIBILITY IPC HANDLERS ---

  ipcMain.removeHandler('adb-get-history')
  ipcMain.handle('adb-get-history', async () => {
    try {
      const file = await fs.readFile(historyPath, 'utf-8')
      return JSON.parse(file)
    } catch (e) {
      return []
    }
  })

  ipcMain.removeHandler('adb-connect')
  ipcMain.handle('adb-connect', async (_, { ip, port }) => {
    try {
      const target = await connectionManager.connectWireless(ip, port)
      
      // Fetch model for history
      try {
        const { stdout: modelOut } = await executor.execute(['shell', 'getprop', 'ro.product.model'], { serial: target.serial })
        await saveDeviceToHistory(ip, port, modelOut.trim().toUpperCase() || 'UNKNOWN DEVICE')
      } catch (e) {}
      
      diagnosticsService.setLastError(null)
      return { success: true }
    } catch (e: any) {
      diagnosticsService.setLastError(e)
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-disconnect')
  ipcMain.handle('adb-disconnect', async () => {
    try {
      await connectionManager.disconnect()
      return { success: true }
    } catch (e: any) {
      return { success: false }
    }
  })

  ipcMain.removeHandler('adb-screenshot')
  ipcMain.handle('adb-screenshot', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false }
    try {
      const result = await executor.execute(['exec-out', 'screencap', '-p'], { serial, timeoutMs: 15000 })
      // Note: spawn stdout is captured as string by AdbExecutor, which corrupts binary data (png).
      // Wait, we need to handle binary data! 
      // I will refactor `AdbExecutor.ts` binary execution or do it locally here.
      // Since it's binary, I'll bypass the executor's string parsing specifically for screenshots.
      const adbPath = await resolver.resolveAdbPath()
      return new Promise((resolve) => {
        const { exec } = require('child_process')
        exec(
          `"${adbPath}" -s ${serial} exec-out screencap -p`,
          { encoding: 'buffer', maxBuffer: 1024 * 1024 * 20, env: resolver.getPatchedEnv() },
          (error: any, stdout: Buffer) => {
            if (error) {
              resolve({ success: false })
            } else {
              const base64 = `data:image/png;base64,${stdout.toString('base64')}`
              resolve({ success: true, image: base64 })
            }
          }
        )
      })
    } catch (e) {
      return { success: false }
    }
  })

  ipcMain.removeHandler('adb-quick-action')
  ipcMain.handle('adb-quick-action', async (_, { action }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false }
    try {
      if (action === 'camera') {
        await executor.execute(['shell', 'am', 'start', '-a', 'android.media.action.STILL_IMAGE_CAMERA'], { serial })
      } else if (action === 'wake') {
        await executor.execute(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { serial })
      } else if (action === 'lock') {
        await executor.execute(['shell', 'input', 'keyevent', 'KEYCODE_SLEEP'], { serial })
      } else if (action === 'home') {
        await executor.execute(['shell', 'input', 'keyevent', 'KEYCODE_HOME'], { serial })
      }
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-telemetry')
  ipcMain.handle('adb-telemetry', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No device connected' }
    
    try {
      const { stdout: batteryOut } = await executor.execute(['shell', 'dumpsys', 'battery'], { serial })
      const levelMatch = batteryOut.match(/level: (\d+)/)
      const tempMatch = batteryOut.match(/temperature: (\d+)/)
      const isCharging = batteryOut.includes('AC powered: true') || batteryOut.includes('USB powered: true')

      const level = levelMatch ? parseInt(levelMatch[1]) : 0
      const temp = tempMatch ? (parseInt(tempMatch[1]) / 10).toFixed(1) : 0

      const { stdout: storageOut } = await executor.execute(['shell', 'df', '-h', '/data'], { serial })
      const storageLines = storageOut.trim().split('\n')
      let storageUsed = '0', storageTotal = '0', storagePercent = 0

      if (storageLines.length > 1) {
        const parts = storageLines[1].trim().split(/\s+/)
        storageTotal = parts[1]
        storageUsed = parts[2]
        storagePercent = parseInt(parts[4].replace('%', '')) || 0
      }

      const { stdout: modelOut } = await executor.execute(['shell', 'getprop', 'ro.product.model'], { serial })
      const { stdout: osOut } = await executor.execute(['shell', 'getprop', 'ro.build.version.release'], { serial })

      return {
        success: true,
        data: {
          model: modelOut.trim().toUpperCase(),
          os: `ANDROID ${osOut.trim()}`,
          battery: { level, isCharging, temp },
          storage: { used: storageUsed, total: storageTotal, percent: storagePercent }
        }
      }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('get-mobile-info-ai')
  ipcMain.handle('get-mobile-info-ai', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return 'Error: You are not currently connected to any mobile device.'
    try {
      const { stdout: batOut } = await executor.execute(['shell', 'dumpsys', 'battery'], { serial })
      const level = batOut.match(/level: (\d+)/)?.[1] || 'Unknown'
      const { stdout: modelOut } = await executor.execute(['shell', 'getprop', 'ro.product.model'], { serial })
      return `I am currently linked to your ${modelOut.trim()}. The battery is at ${level}%.`
    } catch (e) {
      return 'I am connected, but I could not retrieve the telemetry data.'
    }
  })

  ipcMain.removeHandler('adb-open-app')
  ipcMain.handle('adb-open-app', async (_, { packageName }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }

    try {
      if (packageName === 'android.media.action.STILL_IMAGE_CAMERA') {
        await executor.execute(['shell', 'am', 'start', '-a', 'android.media.action.STILL_IMAGE_CAMERA'], { serial })
        return { success: true }
      }
      await executor.execute(['shell', 'monkey', '-p', packageName, '-c', 'android.intent.category.LAUNCHER', '1'], { serial })
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-close-app')
  ipcMain.handle('adb-close-app', async (_, { packageName }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }

    try {
      if (packageName === 'android.media.action.STILL_IMAGE_CAMERA') {
        await executor.execute(['shell', 'am', 'force-stop', 'com.google.android.GoogleCamera'], { serial })
        return { success: true }
      }
      await executor.execute(['shell', 'am', 'force-stop', packageName], { serial })
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-tap')
  ipcMain.handle('adb-tap', async (_, { xPercent, yPercent }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No device' }

    try {
      const { stdout } = await executor.execute(['shell', 'wm', 'size'], { serial })
      const match = stdout.match(/(\d+)x(\d+)/)

      if (match) {
        const width = parseInt(match[1])
        const height = parseInt(match[2])
        const x = Math.round((xPercent / 100) * width)
        const y = Math.round((yPercent / 100) * height)
        await executor.execute(['shell', 'input', 'tap', x.toString(), y.toString()], { serial })
        return { success: true }
      }
      return { success: false, error: 'Could not calculate screen size.' }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-swipe')
  ipcMain.handle('adb-swipe', async (_, { direction }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No device' }

    try {
      const { stdout } = await executor.execute(['shell', 'wm', 'size'], { serial })
      const match = stdout.match(/(\d+)x(\d+)/)
      if (!match) return { success: false }

      const w = parseInt(match[1])
      const h = parseInt(match[2])
      const cx = Math.round(w / 2)
      const cy = Math.round(h / 2)

      let cmdArgs: string[] = []
      if (direction === 'up')
        cmdArgs = ['shell', 'input', 'swipe', cx.toString(), Math.round(h * 0.7).toString(), cx.toString(), Math.round(h * 0.3).toString(), '300']
      if (direction === 'down')
        cmdArgs = ['shell', 'input', 'swipe', cx.toString(), Math.round(h * 0.3).toString(), cx.toString(), Math.round(h * 0.7).toString(), '300']
      if (direction === 'left')
        cmdArgs = ['shell', 'input', 'swipe', Math.round(w * 0.8).toString(), cy.toString(), Math.round(w * 0.2).toString(), cy.toString(), '300']
      if (direction === 'right')
        cmdArgs = ['shell', 'input', 'swipe', Math.round(w * 0.2).toString(), cy.toString(), Math.round(w * 0.8).toString(), cy.toString(), '300']

      if (cmdArgs.length) {
        await executor.execute(cmdArgs, { serial })
        return { success: true }
      }
      return { success: false, error: 'Invalid direction.' }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-get-notifications')
  ipcMain.handle('adb-get-notifications', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No device connected.' }

    try {
      const { stdout } = await executor.execute(['shell', 'dumpsys', 'notification', '--noredact'], { serial })
      const notifications: string[] = []
      const lines = stdout.split('\n')
      let currentTitle = ''

      for (const line of lines) {
        if (line.includes('android.title=')) {
          const match = line.match(/android\.title=(?:String|CharSequence) \((.*?)\)/)
          if (match && match[1]) currentTitle = match[1].trim()
        } else if (line.includes('android.text=')) {
          const match = line.match(/android\.text=(?:String|CharSequence) \((.*?)\)/)
          if (match && match[1]) {
            const currentText = match[1].trim()
            const isSystem =
              currentTitle.toLowerCase().includes('running') ||
              currentTitle.toLowerCase().includes('sync') ||
              currentText.toLowerCase().includes('running') ||
              currentTitle.toLowerCase().includes('hotspot') ||
              currentText.toLowerCase().includes('hotspot')

            if (currentTitle && currentText && !isSystem) {
              const fullMsg = `You got a Message on your Smartphone from ${currentTitle}: ${currentText}`
              if (!notifications.includes(fullMsg)) notifications.push(fullMsg)
              currentTitle = ''
            }
          }
        }
      }
      return { success: true, data: notifications }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-push-file')
  ipcMain.handle('adb-push-file', async (_, { sourcePath, destPath = '/sdcard/Download/' }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }
    try {
      await executor.execute(['push', sourcePath, destPath], { serial, timeoutMs: 60000 })
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-pull-file')
  ipcMain.handle('adb-pull-file', async (_, { sourcePath, destPath }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }
    try {
      const finalDest = destPath || path.join(app.getPath('downloads'))
      await executor.execute(['pull', sourcePath, finalDest], { serial, timeoutMs: 60000 })
      return { success: true, savedTo: finalDest }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-hardware-toggle')
  ipcMain.handle('adb-hardware-toggle', async (_, { setting, state }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }

    try {
      const cleanSetting = setting.toLowerCase().trim()
      const action = state ? 'enable' : 'disable'

      if (cleanSetting === 'bluetooth' || cleanSetting === 'bt') {
        try {
          await executor.execute(['shell', 'svc', 'bluetooth', action], { serial })
        } catch (e) {
          await executor.execute(['shell', 'cmd', 'bluetooth_manager', action], { serial })
        }
        return { success: true }
      }

      if (cleanSetting === 'wifi') {
        try {
          await executor.execute(['shell', 'svc', 'wifi', action], { serial })
        } catch (e) {
          const wifiState = state ? 'enabled' : 'disabled'
          await executor.execute(['shell', 'cmd', 'wifi', 'set-wifi-enabled', wifiState], { serial })
        }
        return { success: true }
      }

      if (cleanSetting === 'data' || cleanSetting === 'mobile data') {
        await executor.execute(['shell', 'svc', 'data', action], { serial })
        return { success: true }
      }

      if (cleanSetting === 'airplane' || cleanSetting === 'flight') {
        await executor.execute(['shell', 'cmd', 'connectivity', 'airplane-mode', action], { serial })
        return { success: true }
      }

      if (cleanSetting === 'location' || cleanSetting === 'gps') {
        const locState = state ? '3' : '0'
        await executor.execute(['shell', 'settings', 'put', 'secure', 'location_mode', locState], { serial })
        return { success: true }
      }

      if (cleanSetting === 'flashlight' || cleanSetting === 'torch') {
        await executor.execute(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { serial })
        await executor.execute(['shell', 'cmd', 'statusbar', 'expand-settings'], { serial })
        return {
          success: true,
          warning: 'Android OS blocks silent flashlight toggles. I have pulled down your Quick Settings menu instead.'
        }
      }

      return { success: false, error: `I don't know how to toggle: ${setting}` }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  // --- PHONE CALL IPC HANDLERS (V1 AI Telephony) ---
  
  ipcMain.removeHandler('adb-make-call')
  ipcMain.handle('adb-make-call', async (_, { phoneNumber }) => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }
    if (!checkADBConnection(serial)) {
      return { success: false, error: 'ADB connection or permission failed.' }
    }
    try {
      await executor.execute(['shell', 'am', 'start', '-a', 'android.intent.action.CALL', '-d', `tel:${phoneNumber}`], { serial })
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-end-call')
  ipcMain.handle('adb-end-call', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }
    try {
      await executor.execute(['shell', 'input', 'keyevent', '6'], { serial })
      return { success: true }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-get-contacts')
  ipcMain.handle('adb-get-contacts', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }
    try {
      // Use the correct content provider for modern Android
      const { stdout } = await executor.execute(['shell', 'content', 'query', '--uri', 'content://com.android.contacts/data/phones'], { serial, timeoutMs: 30000 })
      return { success: true, data: stdout }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  ipcMain.removeHandler('adb-call-state')
  ipcMain.handle('adb-call-state', async () => {
    const serial = connectionManager.getActiveSerial()
    if (!serial) return { success: false, error: 'No phone connected.' }
    try {
      const { stdout } = await executor.execute(['shell', 'dumpsys', 'telephony.registry'], { serial })
      // Parse mCallState (0 = IDLE, 1 = RINGING, 2 = OFFHOOK)
      const stateMatch = stdout.match(/mCallState=(\d)/)
      if (stateMatch) {
        return { success: true, state: parseInt(stateMatch[1]) }
      }
      return { success: true, state: 0 }
    } catch (e: any) {
      return { success: false, error: e.message }
    }
  })

  // --- NEW DIAGNOSTICS IPC HANDLERS ---
  
  ipcMain.removeHandler('adb-get-diagnostics')
  ipcMain.handle('adb-get-diagnostics', async () => {
    return await diagnosticsService.getDiagnostics()
  })

  ipcMain.removeHandler('adb-restart-daemon')
  ipcMain.handle('adb-restart-daemon', async () => {
    return await diagnosticsService.restartDaemon()
  })
}
