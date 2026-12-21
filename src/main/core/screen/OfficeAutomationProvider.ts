import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { NativeWindowsWorkerClient, type NativeWorkerResult } from './NativeWindowsWorkerClient'

/** Separate supervised Office lane; never attaches to the user's running documents. */
export class OfficeAutomationProvider {
  private worker?: NativeWindowsWorkerClient
  constructor(worker?: NativeWindowsWorkerClient) { this.worker = worker }

  private getWorker(): NativeWindowsWorkerClient | undefined {
    if (!this.worker && process.platform === 'win32') {
      const executable = app.isPackaged ? join(process.resourcesPath, 'windows-worker/Kreo.WindowsWorker.exe')
        : resolve('native/Kreo.WindowsWorker/bin/Release/net10.0-windows/Kreo.WindowsWorker.exe')
      if (existsSync(executable)) {
        this.worker = new NativeWindowsWorkerClient(executable, app.isPackaged ? undefined : resolve('.tools/dotnet'),
          15000, join(app.getPath('userData'), 'office-owned'))
        app.on('before-quit', () => this.worker?.stop())
      }
    }
    return this.worker
  }

  async health(): Promise<NativeWorkerResult> {
    return await this.getWorker()?.request('officeHealth') || { success: false, verified: false, error: 'OFFICE_WORKER_UNAVAILABLE' }
  }

  async createVerifiedWorkbook(filename: string, value: string): Promise<NativeWorkerResult> {
    if (!/^[a-zA-Z0-9_-]{1,64}\.xlsx$/.test(filename) || typeof value !== 'string' || value.length > 16384)
      return { success: false, verified: false, error: 'INVALID_OFFICE_INPUT' }
    const worker = this.getWorker()
    if (!worker) return { success: false, verified: false, error: 'OFFICE_WORKER_UNAVAILABLE' }
    const write = await worker.request('officeWrite', { filename, value })
    if (!write.success) return write
    const read = await worker.request('officeRead', { filename })
    const verified = read.success && read.data?.value === value
    return { success: verified, verified, data: read.data, status: verified ? undefined : 'unknown',
      error: verified ? undefined : 'OFFICE_POSTCONDITION_NOT_ESTABLISHED' }
  }
}

export const officeAutomationProvider = new OfficeAutomationProvider()
