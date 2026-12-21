import { ElectronAPI } from '@electron-toolkit/preload'

declare global {
  interface Window {
    electron: ElectronAPI & {
      ipcRenderer: {
        invoke(channel: string, ...args: any[]): Promise<any>
        send(channel: string, ...args: any[]): void
        on(channel: string, func: (...args: any[]) => void): () => void
      }
    }
    api: unknown
    diagnostics: {
      onAutomationScheduler(cb: (data: any) => void): void
      onGoalRuntime(cb: (data: any) => void): void
      onConfidenceEngine(cb: (data: any) => void): void
      onTransactionLog(cb: (data: any) => void): void
      onSystemToast(cb: (data: any) => void): void
      removeAllListeners(): void
    }
  }
}