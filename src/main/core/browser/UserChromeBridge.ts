/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9C — USER CHROME EXTENSION BRIDGE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Connects Kreo Electron directly to the user's real, normal Chrome installation
 * via Native Messaging and local loopback WebSocket dual-transport.
 *
 * Guarantees:
 *   - Operates inside the user's normal Chrome profile.
 *   - Preserves all existing Google, YouTube, and web login sessions.
 *   - Zero profile copying, zero credential extraction, zero security bypasses.
 *   - Default mode: USER_CHROME. Optional: KREO_ISOLATED.
 *   - Never kills the user's Chrome process on task cancellation.
 *
 * @module UserChromeBridge
 * @author KREO Neural OS — Phase 9C
 */

import http from 'http'
import path from 'path'
import fs from 'fs'
import { exec } from 'child_process'
import { WebSocketServer, WebSocket } from 'ws'
import { securityAuditor } from '../security/SecurityAuditor'
import { normalizeWebUrl } from './BrowserNavigation'
import {
  BrowserMode,
  BrowserActionResult,
  BrowserPageState,
  BrowserFailureReason,
  ElementQuery
} from './BrowserTypes'

const BRIDGE_PORT = 9333
const NATIVE_HOST_KEY = 'com.kreo.browser.bridge'

export interface BridgeTabInfo {
  id: number
  windowId: number
  url: string
  title: string
  active: boolean
  audible: boolean
  status: string
}

export class UserChromeBridge {
  private static instance: UserChromeBridge | null = null

  private mode: BrowserMode = 'USER_CHROME'
  private server: http.Server | null = null
  private wss: WebSocketServer | null = null
  private extensionClient: WebSocket | null = null
  private nativeHostClient: WebSocket | null = null
  private isServerRunning = false
  private pendingRequests = new Map<
    string,
    { resolve: (val: any) => void; reject: (err: any) => void; timer: NodeJS.Timeout }
  >()
  private lastActiveTab: BridgeTabInfo | null = null

  private constructor() {}

  public static getInstance(): UserChromeBridge {
    if (!UserChromeBridge.instance) {
      UserChromeBridge.instance = new UserChromeBridge()
    }
    return UserChromeBridge.instance
  }

  public getMode(): BrowserMode {
    return this.mode
  }

  public setMode(newMode: BrowserMode): void {
    console.log(`[BROWSER_BRIDGE] MODE_CHANGED: ${this.mode} -> ${newMode}`)
    this.mode = newMode
  }

  public isExtensionConnected(): boolean {
    return (
      (this.extensionClient !== null && this.extensionClient.readyState === WebSocket.OPEN) ||
      (this.nativeHostClient !== null && this.nativeHostClient.readyState === WebSocket.OPEN)
    )
  }

  public getLastActiveTab(): BridgeTabInfo | null {
    return this.lastActiveTab
  }

  /**
   * Initializes the Bridge Server and registers Native Messaging Host in Windows Registry.
   */
  public async boot(): Promise<void> {
    console.log('[BROWSER_BRIDGE] START')

    // 1. Auto-register Native Messaging Host in Windows Registry
    await this.registerWindowsRegistry().catch((err) => {
      console.warn('[BROWSER_BRIDGE] Registry registration note:', err?.message || err)
    })

    // 2. Start Local WebSocket Server on 127.0.0.1:9333
    await this.startServer().catch((err) => {
      console.error('[BROWSER_BRIDGE] Server start error:', err)
    })
  }

  /**
   * Registers the Native Messaging Host manifest path in HKCU on Windows.
   */
  public async registerWindowsRegistry(): Promise<void> {
    if (process.platform !== 'win32') return

    try {
      const manifestPath = path.resolve(__dirname, '../../../../native-host/com.kreo.browser.bridge.json')
      const targetManifest = fs.existsSync(manifestPath)
        ? manifestPath
        : path.resolve(process.cwd(), 'native-host/com.kreo.browser.bridge.json')

      if (!fs.existsSync(targetManifest)) {
        console.warn('[BROWSER_BRIDGE] Manifest file not found at:', targetManifest)
        return
      }

      // Ensure JSON path inside manifest is valid
      const batPath = path.resolve(path.dirname(targetManifest), 'kreo-bridge-host.bat')
      const manifestContent = JSON.parse(fs.readFileSync(targetManifest, 'utf8'))
      manifestContent.path = batPath
      fs.writeFileSync(targetManifest, JSON.stringify(manifestContent, null, 2), 'utf8')

      // Write HKCU Registry key using reg.exe
      const regCmd = `reg add "HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${NATIVE_HOST_KEY}" /ve /t REG_SZ /d "${targetManifest}" /f`
      exec(regCmd, (error) => {
        if (error) {
          console.warn('[BROWSER_BRIDGE] reg.exe add warning:', error.message)
        } else {
          console.log(`[BROWSER_BRIDGE] Windows HKCU Native Messaging Host registered -> "${targetManifest}"`)
        }
      })
    } catch (e: any) {
      console.warn('[BROWSER_BRIDGE] Registry check failed:', e?.message || e)
    }
  }

  /**
   * Starts loopback server for extension & native host connections.
   */
  private async startServer(): Promise<void> {
    if (this.isServerRunning) return

    return new Promise((resolve, reject) => {
      try {
        this.server = http.createServer((_req, res) => {
          res.writeHead(200, { 
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': '*',
            'Access-Control-Allow-Headers': '*'
          })
          res.end(
            JSON.stringify({
              service: 'Kreo Neural OS — Chrome Bridge Server',
              version: '1.0.0',
              mode: this.mode,
              connected: this.isExtensionConnected()
            })
          )
        })

        this.wss = new WebSocketServer({ server: this.server })

        this.wss.on('connection', (ws: WebSocket, req) => {
          const isNative = req.url?.includes('/native')

          if (isNative) {
            console.log('[BROWSER_BRIDGE] NATIVE_HOST_CONNECT')
            this.nativeHostClient = ws
          } else {
            console.log('[BROWSER_BRIDGE] EXTENSION_CONNECTED')
            this.extensionClient = ws
          }

          console.log('[BROWSER_BRIDGE] USER_CHROME_READY')

          ws.on('message', (data) => {
            try {
              const msg = JSON.parse(data.toString())
              const validation = securityAuditor.validateExtensionMessage(msg)
              if (!validation.valid) {
                console.warn(`[BROWSER_BRIDGE] 🚨 Rejected invalid message: ${validation.error}`)
                return
              }
              this.handleIncomingMessage(msg)
            } catch (err) {
              console.error('[BROWSER_BRIDGE] Parse error:', err)
            }
          })

          ws.on('close', () => {
            if (isNative) {
              if (this.nativeHostClient !== ws) return
              this.nativeHostClient = null
              console.log('[BROWSER_BRIDGE] Native host disconnected.')
            } else {
              if (this.extensionClient !== ws) return
              this.extensionClient = null
              console.log('[BROWSER_BRIDGE] Extension client disconnected.')
            }
          })

          ws.on('error', (err) => {
            console.warn('[BROWSER_BRIDGE] Client socket error:', err.message)
          })
        })

        this.server.listen(BRIDGE_PORT, '127.0.0.1', () => {
          this.isServerRunning = true
          console.log(`[BROWSER_BRIDGE] Listening on 127.0.0.1:${BRIDGE_PORT}`)
          resolve()
        })

        this.server.on('error', (err: any) => {
          if (err.code === 'EADDRINUSE') {
            console.warn(`[BROWSER_BRIDGE] Port ${BRIDGE_PORT} in use, will connect to existing instance.`)
            this.isServerRunning = true
            resolve()
          } else {
            reject(err)
          }
        })
      } catch (err) {
        reject(err)
      }
    })
  }

  /**
   * Dispatches incoming message from Chrome Extension to waiting promise.
   */
  private handleIncomingMessage(msg: any): void {
    if (msg?.id && this.pendingRequests.has(msg.id)) {
      const { resolve, timer } = this.pendingRequests.get(msg.id)!
      clearTimeout(timer)
      this.pendingRequests.delete(msg.id)
      resolve(msg)
      return
    }

    if (msg?.type === 'HANDSHAKE') {
      console.log(`[BROWSER_BRIDGE] Handshake received from extension: ${msg.extensionId} (v${msg.version})`)
    }
  }

  /**
   * Sends a typed command to the connected Chrome Extension.
   */
  public async sendCommand(type: string, payload: any = {}, timeoutMs = 25000): Promise<any> {
    const client =
      (this.extensionClient && this.extensionClient.readyState === WebSocket.OPEN && this.extensionClient) ||
      (this.nativeHostClient && this.nativeHostClient.readyState === WebSocket.OPEN && this.nativeHostClient)

    if (!client) {
      console.log('[BROWSER_BRIDGE] USER_CHROME_UNAVAILABLE')
      throw new Error(
        'Kreo Chrome Bridge Extension is not connected. Please ensure the extension is enabled in your normal Chrome browser (chrome://extensions).'
      )
    }

    const id = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    const request = { id, type, ...payload }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id)
        reject(new Error(`Bridge request timed out after ${timeoutMs}ms (type: ${type})`))
      }, timeoutMs)

      this.pendingRequests.set(id, { resolve, reject, timer })

      try {
        client.send(JSON.stringify(request))
      } catch (err) {
        clearTimeout(timer)
        this.pendingRequests.delete(id)
        reject(err)
      }
    })
  }

  // ───────────────────────────────────────────────────────────────────────────
  // HIGH-LEVEL USER CHROME ACTIONS
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Discovers and retrieves all open tabs in user's normal Chrome.
   */
  public async getTabs(): Promise<BridgeTabInfo[]> {
    const res = await this.sendCommand('GET_TABS', {}, 8000)
    return res?.result || []
  }

  /**
   * Retrieves the currently active foreground tab in user's normal Chrome.
   */
  public async getActiveTab(): Promise<BridgeTabInfo> {
    const res = await this.sendCommand('GET_ACTIVE_TAB', {}, 8000)
    const tab: BridgeTabInfo = res?.result
    if (!tab) {
      throw new Error('No active Chrome tab detected.')
    }
    this.lastActiveTab = tab
    console.log(
      `[BROWSER] USER_CHROME_ACTIVE_TAB\ntabId=${tab.id}\nwindowId=${tab.windowId}\nurl=${tab.url}\ntitle=${tab.title}`
    )
    return tab
  }

  /**
   * Navigates user's Chrome to target URL.
   */
  public async navigate(url: string, tabId?: number, newTab = false): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try {
      url = normalizeWebUrl(url)
      const res = await this.sendCommand('NAVIGATE', { url, tabId, ...(newTab ? { newTab: true } : {}) }, 25000)
      if (res?.success) {
        return {
          success: true,
          action: 'navigate',
          durationMs: Date.now() - startTime,
          verified: res?.verified === true,
          message: `Navigated to ${url} in your normal Chrome.`,
          newState: { url: res.result?.url, title: res.result?.title },
          data: { tabId: res.result?.tabId }
        }
      }
      return {
        success: false,
        action: 'navigate',
        durationMs: Date.now() - startTime,
        verified: false,
        message: res?.error?.message || 'Navigation failed in normal Chrome.',
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'navigate',
        durationMs: Date.now() - startTime,
        verified: false,
        message: err?.message || String(err),
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Clicks an element by selector or text.
   */
  public async click(query: string | ElementQuery, tabId?: number): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try {
      const isSelector = typeof query === 'string' && (query.startsWith('#') || query.startsWith('.') || query.includes('['))
      const payload: any = { tabId }
      if (typeof query === 'object') {
        if (Object.keys(query).some(key => !['selector', 'text', 'ariaLabel', 'frameId', 'documentId'].includes(key))) throw new Error('UNSUPPORTED_CLICK_CONSTRAINT')
        Object.assign(payload, query)
        if (!query.selector && !query.text && !query.ariaLabel) throw new Error('EXPLICIT_CLICK_QUERY_REQUIRED')
      } else if (isSelector) {
        payload.selector = query
      } else {
        payload.text = query
      }

      const res = await this.sendCommand('CLICK', payload, 10000)
      if (res?.success) {
        return {
          success: true,
          action: 'click',
          durationMs: Date.now() - startTime,
          verified: res?.verified === true,
          message: `Clicked element matching "${query}" in normal Chrome.`
        }
      }
      return {
        success: false,
        action: 'click',
        durationMs: Date.now() - startTime,
        verified: false,
        message: res?.error?.message || `Element "${query}" not found in normal Chrome tab.`,
        failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'click',
        durationMs: Date.now() - startTime,
        verified: false,
        message: err?.message || String(err),
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Types text into input.
   */
  public async type(query: string | ElementQuery, text: string, tabId?: number): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try {
      const target = typeof query === 'string' ? { selector: query } : query
      if (Object.keys(target).some(key => !['selector', 'ariaLabel', 'placeholder', 'name', 'frameId', 'documentId'].includes(key))) throw new Error('UNSUPPORTED_TYPE_CONSTRAINT')
      if (!target.selector && !target.ariaLabel && !target.placeholder && !target.name) throw new Error('EXPLICIT_TYPE_QUERY_REQUIRED')
      const res = await this.sendCommand('TYPE', { ...target, text, tabId }, 10000)
      if (res?.success) {
        return {
          success: true,
          action: 'type',
          durationMs: Date.now() - startTime,
          verified: res?.verified === true,
          message: `Typed into "${query}" in normal Chrome.`
        }
      }
      return {
        success: false,
        action: 'type',
        durationMs: Date.now() - startTime,
        verified: false,
        message: res?.error?.message || 'Failed to type into input.',
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'type',
        durationMs: Date.now() - startTime,
        verified: false,
        message: err?.message || String(err),
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Scrolls user's Chrome tab.
   */
  public async scroll(direction: 'up' | 'down', amount = 500, tabId?: number): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try {
      const res = await this.sendCommand('SCROLL', { direction, amount, tabId }, 5000)
      return {
        success: !!res?.success,
        action: 'scroll',
        durationMs: Date.now() - startTime,
        verified: res?.verified === true,
        message: `Scrolled ${direction} ${amount}px in normal Chrome.`
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'scroll',
        durationMs: Date.now() - startTime,
        verified: false,
        message: err?.message || String(err),
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Executes media playback and verifies DOM playhead advancement in user's real Chrome.
   */
  public async playMedia(tabId?: number): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try {
      const res = await this.sendCommand('PLAY_MEDIA', { tabId }, 15000)
      const playback = res?.result

      if (res?.success && res?.verified === true && playback?.isPlaying && playback?.timeAdvanced === true) {
        return {
          success: true,
          action: 'play_media',
          durationMs: Date.now() - startTime,
          verified: true,
          message: `Media is playing in your normal Chrome session (playhead: ${playback.currentTime}s).`,
          newState: {
            title: playback.title,
            mediaState: {
              isPlaying: true,
              currentTime: playback.currentTime,
              duration: playback.duration || 0,
              title: playback.title
            }
          }
        }
      }

      return {
        success: false,
        action: 'play_media',
        durationMs: Date.now() - startTime,
        verified: false,
        message: 'Could not verify media playback in normal Chrome tab.',
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'play_media',
        durationMs: Date.now() - startTime,
        verified: false,
        message: err?.message || String(err),
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Extracts canonical structured page state from user's Chrome tab.
   */
  public async getState(forceRefresh = false, tabId?: number): Promise<BrowserPageState> {
    try {
      const res = await this.sendCommand('GET_PAGE_STATE', { forceRefresh, tabId }, 10000)
      if (res?.success !== true || res?.verified !== true || !res?.result?.url) throw new Error('PAGE_STATE_UNVERIFIED')
      const raw = res?.result || {}
      return {
        url: raw.url || '',
        title: raw.title || '',
        domain: raw.domain || '',
        pageReady: raw.readyState === 'complete',
        signedInIndicator: raw.signedInIndicator === true,
        activeTab: {
          id: String(tabId || raw.tabId || 0),
          title: raw.title || '',
          url: raw.url || '',
          index: 0
        },
        elements: Array.isArray(raw.elements) ? raw.elements : [],
        navigationState: 'complete',
        loadingState: 'loaded',
        mediaState: raw.mediaState,
        searchResults: raw.searchResults || [],
        forms: [],
        dialogs: [],
        timestamp: Date.now(),
        generation: 1,
        confidence: 0.95
      }
    } catch (err) {
      return {
        url: '',
        title: '',
        domain: '',
        pageReady: false,
        activeTab: { id: '0', title: '', url: '', index: 0 },
        elements: [],
        navigationState: 'idle',
        loadingState: 'idle',
        searchResults: [],
        forms: [],
        dialogs: [],
        timestamp: Date.now(),
        generation: 0,
        confidence: 0
      }
    }
  }

  /**
   * Cancels in-progress task and detaches debugger without killing the user's Chrome process.
   */
  public async cancelTask(tabId?: number): Promise<boolean> {
    try {
      await this.sendCommand('CANCEL', { tabId }, 3000)
      return true
    } catch {
      return false
    }
  }
}

export const userChromeBridge = UserChromeBridge.getInstance()
export default userChromeBridge
