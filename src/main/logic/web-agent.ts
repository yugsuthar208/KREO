/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — WEB AGENT IPC REGISTRY
 * ═══════════════════════════════════════════════════════════════════════════════
 * Exposes the full Browser Intelligence & Web Task Execution Engine to IPC:
 *   - 'browser-task-run': Full deterministic web automation pipeline
 *   - 'browser-get-state': Canonical page state inspection
 *   - 'browser-action': Low-level grounded atomic browser action
 *   - 'browser-play-media': YouTube direct search-and-play adapter
 *   - 'browser-google-search': Google search & options extraction adapter
 *   - 'browser-close': Disconnect / cleanup browser session
 *   - 'google-search': Backward compatibility for legacy callers
 *
 * @module web-agent
 * @author KREO Neural OS — Phase 9
 */

import { IpcMain, shell } from 'electron'
import path from 'path'
import { browserTaskEngine } from '../core/browser/BrowserTaskEngine'
import { browserActionEngine } from '../core/browser/BrowserActionEngine'
import { browserConnectionManager } from '../core/browser/BrowserConnectionManager'
import { userChromeBridge } from '../core/browser/UserChromeBridge'
import { youTubeAdapter } from '../core/browser/adapters/YouTubeAdapter'
import { googleAdapter } from '../core/browser/adapters/GoogleAdapter'

export default function registerWebAgent(ipcMain: IpcMain) {
  // ─── Primary High-Level Task Execution Channel ────────────────────────────
  ipcMain.handle('browser-task-run', async (_event, payload: any) => {
    try {
      if (typeof payload === 'string') {
        return await browserTaskEngine.execute(payload)
      } else if (payload && typeof payload === 'object') {
        const { query, intent, utteranceId, commandId, timeoutMs } = payload
        return await browserTaskEngine.execute(intent || query, {
          utteranceId,
          commandId,
          timeoutMs
        })
      }
      return {
        success: false,
        action: 'unknown',
        durationMs: 0,
        verified: false,
        message: 'Invalid browser task payload.'
      }
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-task-run error:', err)
      return {
        success: false,
        action: 'task_run',
        durationMs: 0,
        verified: false,
        message: err?.message || String(err)
      }
    }
  })

  // ─── Canonical Page State Inspection ──────────────────────────────────────
  ipcMain.handle('browser-get-state', async (_event, forceRefresh?: boolean) => {
    try {
      return await browserActionEngine.getState(forceRefresh)
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-get-state error:', err)
      return null
    }
  })

  // ─── Atomic Grounded Actions ──────────────────────────────────────────────
  ipcMain.handle('browser-action', async (_event, payload: any) => {
    try {
      const { type, query, value, url, domain, direction, amount, newTab, tabId } = payload || {}
      switch (type) {
        case 'navigate':
          return await browserActionEngine.navigate(url, domain, newTab === true)
        case 'closeTab':
          if (!Number.isInteger(tabId) || tabId < 1) throw new Error('EXPLICIT_TAB_ID_REQUIRED')
          if (userChromeBridge.getMode() !== 'USER_CHROME') throw new Error('USER_SESSION_TAB_REQUIRED')
          return await userChromeBridge.sendCommand('CLOSE_TAB', { tabId }, 8000)
        case 'click':
          return await browserActionEngine.click(query)
        case 'type':
          return await browserActionEngine.type(query, value)
        case 'select':
          return await browserActionEngine.select(query, value)
        case 'press':
          return await browserActionEngine.press(value)
        case 'scroll':
          return await browserActionEngine.scroll(direction, amount)
        case 'playMedia':
          return await browserActionEngine.playMedia()
        default:
          return {
            success: false,
            action: type || 'unknown',
            durationMs: 0,
            verified: false,
            message: `Unsupported atomic action type: ${type}`
          }
      }
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-action error:', err)
      return {
        success: false,
        action: payload?.type || 'action',
        durationMs: 0,
        verified: false,
        message: err?.message || String(err)
      }
    }
  })

  // ─── Specialized YouTube Playback Adapter ──────────────────────────────────
  ipcMain.handle('browser-play-media', async (_event, options: any) => {
    try {
      return await youTubeAdapter.play(options || {})
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-play-media error:', err)
      return {
        success: false,
        action: 'youtube_play',
        durationMs: 0,
        verified: false,
        message: err?.message || String(err)
      }
    }
  })

  // ─── Specialized Google Search Adapter ────────────────────────────────────
  ipcMain.handle('browser-google-search', async (_event, options: any) => {
    try {
      return await googleAdapter.execute(options || { query: '' })
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-google-search error:', err)
      return {
        success: false,
        action: 'google_search',
        durationMs: 0,
        verified: false,
        message: err?.message || String(err)
      }
    }
  })

  // ─── Close / Disconnect Browser Session ───────────────────────────────────
  ipcMain.handle('browser-close', async () => {
    try {
      await browserConnectionManager.disconnect()
      return { success: true }
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-close error:', err)
      return { success: false, error: err?.message || String(err) }
    }
  })

  // ─── Backward-Compatible Legacy 'google-search' Handler ───────────────────
  ipcMain.handle('google-search', async (_event, query: string) => {
    try {
      const result = await browserTaskEngine.execute(query)
      return result.message || (result.success ? 'Search completed successfully.' : 'Search failed.')
    } catch (err: any) {
      console.error('[WebAgent IPC] google-search fallback error:', err)
      return `Failed to execute search: ${err?.message || err}`
    }
  })

  // ─── Phase 9C: User Chrome Bridge Controls ────────────────────────────────
  ipcMain.handle('browser-get-mode', () => {
    return {
      mode: userChromeBridge.getMode(),
      extensionConnected: userChromeBridge.isExtensionConnected(),
      activeTab: userChromeBridge.getLastActiveTab()
    }
  })

  ipcMain.handle('browser-set-mode', (_event, mode: any) => {
    if (mode === 'USER_CHROME' || mode === 'KREO_ISOLATED') {
      userChromeBridge.setMode(mode)
      return { success: true, mode: userChromeBridge.getMode() }
    }
    return { success: false, error: 'Invalid mode. Must be USER_CHROME or KREO_ISOLATED.' }
  })

  ipcMain.handle('browser-get-bridge-status', () => {
    return {
      mode: userChromeBridge.getMode(),
      extensionConnected: userChromeBridge.isExtensionConnected(),
      activeTab: userChromeBridge.getLastActiveTab()
    }
  })

  ipcMain.handle('browser-open-extension-dir', async () => {
    try {
      const extDir = path.resolve(process.cwd(), 'chrome-extension')
      await shell.openPath(extDir)
      return { success: true, path: extDir }
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-open-extension-dir error:', err)
      return { success: false, error: err?.message || String(err) }
    }
  })

  ipcMain.handle('browser-open-chrome-extensions', async () => {
    try {
      const extDir = path.resolve(process.cwd(), 'chrome-extension')
      await shell.openPath(extDir)
      const { openInDefaultChrome } = await import('../core/browser/DefaultChromeLauncher')
      await openInDefaultChrome('chrome://extensions').catch(() => false)
      return { success: true, path: extDir }
    } catch (err: any) {
      console.error('[WebAgent IPC] browser-open-chrome-extensions error:', err)
      return { success: false, error: err?.message || String(err) }
    }
  })

  ipcMain.handle('browser-cancel-task', async () => {
    const success = await userChromeBridge.cancelTask()
    return { success }
  })
}
