import path from 'path'
import fs from 'fs/promises'
import os from 'os'
import { spawn } from 'child_process'
import { app } from 'electron'
import { AdbNotFoundError, AdbPermissionError } from './AdbErrors'

export class AdbResolver {
  private cachedAdbPath: string | null = null
  private explicitPath: string | null = null

  public setExplicitPath(p: string) {
    this.explicitPath = p
    this.cachedAdbPath = null // Invalidate cache
  }

  public async resolveAdbPath(): Promise<string> {
    if (this.cachedAdbPath) return this.cachedAdbPath

    const candidates = await this.getCandidates()

    for (const candidate of candidates) {
      if (await this.validateCandidate(candidate)) {
        this.cachedAdbPath = candidate
        return candidate
      }
    }

    throw new AdbNotFoundError()
  }

  private async getCandidates(): Promise<string[]> {
    const candidates: string[] = []

    // 1. Explicit user-configured path
    if (this.explicitPath) {
      candidates.push(this.explicitPath)
    }

    const platform = os.platform()
    const ext = platform === 'win32' ? '.exe' : ''
    const osDir = platform === 'win32' ? 'windows' : platform === 'darwin' ? 'mac' : 'linux'

    // 2. Bundled internal adb binary (resources/bin/adb/{os}/adb)
    let resourcesPath = process.resourcesPath
    if (!app.isPackaged) {
      resourcesPath = path.join(app.getAppPath(), 'resources')
    }
    candidates.push(path.join(resourcesPath, 'bin', 'adb', osDir, `adb${ext}`))

    // 3. Android SDK standard locations
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    candidates.push(path.join(localAppData, 'Android', 'Sdk', 'platform-tools', `adb${ext}`))

    if (process.env.ANDROID_HOME) {
      candidates.push(path.join(process.env.ANDROID_HOME, 'platform-tools', `adb${ext}`))
    }
    if (process.env.ANDROID_SDK_ROOT) {
      candidates.push(path.join(process.env.ANDROID_SDK_ROOT, 'platform-tools', `adb${ext}`))
    }

    // Mac/Linux typical locations
    if (platform === 'darwin') {
      candidates.push(path.join(os.homedir(), 'Library', 'Android', 'sdk', 'platform-tools', 'adb'))
    } else if (platform === 'linux') {
      candidates.push(path.join(os.homedir(), 'Android', 'Sdk', 'platform-tools', 'adb'))
    }

    // 4. PATH discovery fallback
    // If it's in PATH, just using 'adb' will work for spawn. We will test 'adb' and 'adb.exe'
    candidates.push(platform === 'win32' ? 'adb.exe' : 'adb')

    return candidates
  }

  private async validateCandidate(adbPath: string): Promise<boolean> {
    try {
      // If it's an absolute path, verify it exists and is executable
      if (path.isAbsolute(adbPath)) {
        try {
          await fs.access(adbPath, fs.constants.F_OK)
          // fs.constants.X_OK doesn't work perfectly on Windows, but let's test it loosely.
        } catch (err) {
          return false
        }
      }

      // Test execution with adb version
      const isValid = await new Promise<boolean>((resolve) => {
        const proc = spawn(adbPath, ['version'], {
          shell: false,
          windowsHide: true,
          env: this.getPatchedEnv()
        })

        let output = ''

        proc.stdout?.on('data', (data) => {
          output += data.toString()
        })

        proc.on('error', () => {
          resolve(false)
        })

        proc.on('close', (code) => {
          if (code === 0 && output.includes('Android Debug Bridge version')) {
            resolve(true)
          } else {
            resolve(false)
          }
        })
      })

      return isValid
    } catch (error) {
      return false
    }
  }

  public getPatchedEnv(): NodeJS.ProcessEnv {
    const patchedEnv = { ...process.env }
    
    // Explicit env propagation for Electron Windows environments
    if (os.platform() === 'win32') {
      if (!patchedEnv.LOCALAPPDATA) {
        patchedEnv.LOCALAPPDATA = path.join(os.homedir(), 'AppData', 'Local')
      }
    }
    return patchedEnv
  }
}
