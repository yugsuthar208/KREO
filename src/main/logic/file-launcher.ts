import { IpcMain } from 'electron'
import { exec } from 'child_process'
import os from 'os'

const runCommand = (cmd: string): Promise<string> => {
  return new Promise((resolve) => {
    exec(cmd, { timeout: 4000, windowsHide: true }, (err, stdout) => {
      resolve(err ? '' : stdout.trim())
    })
  })
}

let cachedRunningApps: string[] = []
let lastRunningFetchTime = 0
let runningFetch: Promise<string[]> | null = null

export default function registerFileScanner(ipcMain: IpcMain) {
  ipcMain.removeHandler('get-running-apps')

  ipcMain.handle('get-running-apps', async () => {
    const now = Date.now()
    if (lastRunningFetchTime > 0 && now - lastRunningFetchTime < 2500) {
      return cachedRunningApps
    }
    if (runningFetch) return runningFetch

    runningFetch = (async () => {
      try {
        if (os.platform() === 'win32') {
          const cmd = 'powershell -NoProfile -Command "gps | ? MainWindowTitle | % ProcessName"'
          const output = await runCommand(cmd)
          const apps = output
            .split(/\r?\n/)
            .map((a) => a.trim())
            .filter((a) => a)
          cachedRunningApps = [...new Set(apps)]
          lastRunningFetchTime = Date.now()
          return cachedRunningApps
        }

        if (os.platform() === 'darwin') {
          const cmd = `osascript -e 'tell application "System Events" to get name of (processes where background only is false)'`
          const output = await runCommand(cmd)
          cachedRunningApps = output.split(', ').map((s) => s.trim())
          lastRunningFetchTime = Date.now()
          return cachedRunningApps
        }

        return []
      } catch (e) {
        return cachedRunningApps
      } finally {
        lastRunningFetchTime = Date.now()
        runningFetch = null
      }
    })()
    return runningFetch
  })
}
