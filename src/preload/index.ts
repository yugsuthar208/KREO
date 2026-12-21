import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {}

/**
 * Diagnostics telemetry listeners — allows the renderer (Diagnostics.tsx)
 * to subscribe to live telemetry events from main process engines.
 */
const TELEMETRY_CHANNELS = [
  'telemetry:automation-scheduler',
  'telemetry:goal-runtime',
  'telemetry:confidence-engine',
  'telemetry:transaction-log'
] as const

const diagnostics = {
  onAutomationScheduler: (cb: (data: any) => void) =>
    ipcRenderer.on('telemetry:automation-scheduler', (_, d) => cb(d)),

  onGoalRuntime: (cb: (data: any) => void) =>
    ipcRenderer.on('telemetry:goal-runtime', (_, d) => cb(d)),

  onConfidenceEngine: (cb: (data: any) => void) =>
    ipcRenderer.on('telemetry:confidence-engine', (_, d) => cb(d)),

  onTransactionLog: (cb: (data: any) => void) =>
    ipcRenderer.on('telemetry:transaction-log', (_, d) => cb(d)),

  // Also listen for the system-toast channel (used by ChromeDebugLauncher etc.)
  onSystemToast: (cb: (data: any) => void) =>
    ipcRenderer.on('system-toast', (_, d) => cb(d)),

  // Cleanup — call on component unmount to prevent memory leaks
  removeAllListeners: () => {
    for (const channel of TELEMETRY_CHANNELS) {
      ipcRenderer.removeAllListeners(channel)
    }
    ipcRenderer.removeAllListeners('system-toast')
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', {
      ...electronAPI,
      ipcRenderer: {
        ...electronAPI.ipcRenderer,
        invoke: (channel: string, ...args: any[]) => ipcRenderer.invoke(channel, ...args)
      }
    })
    contextBridge.exposeInMainWorld('api', api)
    contextBridge.exposeInMainWorld('diagnostics', diagnostics)
  } catch (error) {
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = {
    ...electronAPI,
    ipcRenderer: {
      ...electronAPI.ipcRenderer,
      invoke: ipcRenderer.invoke.bind(ipcRenderer)
    }
  }
  // @ts-ignore (define in dts)
  window.api = api
  // @ts-ignore (define in dts)
  window.diagnostics = diagnostics
}
