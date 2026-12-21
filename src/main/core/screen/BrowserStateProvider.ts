/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — BROWSER STATE PROVIDER (CDP)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Provides structured browser state via Puppeteer CDP (Chrome DevTools Protocol).
 * Uses the browser's native accessibility tree — not screenshot or vision.
 *
 * Priority: BROWSER_CDP (this module) is used when activeWindow.processName
 * matches a known browser (chrome, msedge, brave, firefox*).
 *
 * Connection strategy:
 *   1. Connect to ws://127.0.0.1:9222 (Chrome DevTools remote debugging).
 *   2. If not available, attempt to launch a new Puppeteer-controlled browser.
 *   3. Cache browser connection for up to 30s. Reconnect on disconnect.
 *
 * Note: Firefox uses a different remote debugging protocol and is not yet
 * supported by this provider. Falls back to screenshot/OCR for Firefox.
 *
 * @module BrowserStateProvider
 * @author KREO Neural OS — Phase 7
 */

import type { ScreenElement, ActiveWindowInfo } from './ScreenTypes'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BrowserState {
  url: string
  title: string
  isLoading: boolean
  elements: ScreenElement[]
  timestamp: number
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BROWSER_PROCESS_NAMES = new Set([
  'chrome.exe', 'msedge.exe', 'brave.exe', 'chromium.exe', 'opera.exe'
])

const CDP_PORT = 9222
const CDP_HOST = '127.0.0.1'
const CACHE_TTL_MS = 1000
const RECONNECT_DELAY_MS = 2000
const MAX_ACCESSIBILITY_NODES = 200

// ─── BrowserStateProvider ─────────────────────────────────────────────────────

export class BrowserStateProvider {
  private static instance: BrowserStateProvider | null = null

  private cache: { state: BrowserState; capturedAt: number } | null = null
  private browser: any = null // puppeteer.Browser
  private page: any = null    // puppeteer.Page
  private connected = false
  private connectAttemptActive = false
  private lastConnectAttemptAt = 0

  private constructor() {}

  public static getInstance(): BrowserStateProvider {
    if (!BrowserStateProvider.instance) {
      BrowserStateProvider.instance = new BrowserStateProvider()
    }
    return BrowserStateProvider.instance
  }

  /**
   * Returns true if the given window is a known Chromium-based browser.
   */
  public isBrowserWindow(activeWindow: ActiveWindowInfo): boolean {
    if (!activeWindow.processName) return false
    return BROWSER_PROCESS_NAMES.has(activeWindow.processName.toLowerCase())
  }

  /**
   * Attempts to get current browser state via CDP.
   * Returns null if browser is not available or CDP is not connected.
   */
  public async getBrowserState(): Promise<BrowserState | null> {
    const now = Date.now()

    // Cache hit
    if (this.cache && now - this.cache.capturedAt < CACHE_TTL_MS) {
      return this.cache.state
    }

    if (!this.connected) {
      await this.tryConnect()
    }

    if (!this.connected || !this.page) {
      return null
    }

    try {
      const state = await this.extractStateFromPage()
      if (state) {
        this.cache = { state, capturedAt: now }
        return state
      }
      return null
    } catch (err: any) {
      console.warn('[BROWSER] Failed to extract browser state:', err?.message)
      this.handleDisconnect()
      return null
    }
  }

  /**
   * Invalidates cached browser state.
   */
  public invalidate(): void {
    this.cache = null
  }

  /**
   * Disconnects from the browser. Called on cleanup.
   */
  public async disconnect(): Promise<void> {
    this.connected = false
    this.page = null
    try {
      if (this.browser) {
        await this.browser.disconnect()
      }
    } catch {}
    this.browser = null
    console.log('[BROWSER] Disconnected from browser CDP.')
  }

  // ─── Connection Management ────────────────────────────────────────────────

  private async tryConnect(): Promise<void> {
    const now = Date.now()
    if (this.connectAttemptActive) return
    if (now - this.lastConnectAttemptAt < RECONNECT_DELAY_MS) return

    this.connectAttemptActive = true
    this.lastConnectAttemptAt = now

    try {
      // Lazy-import puppeteer to avoid import cost at startup
      const puppeteer = await import('puppeteer')

      // Try to connect to existing Chrome instance with remote debugging enabled
      this.browser = await (puppeteer as any).connect({
        browserURL: `http://${CDP_HOST}:${CDP_PORT}`,
        defaultViewport: null
      })

      const pages = await this.browser.pages()
      this.page = pages[0] || null

      if (this.page) {
        this.connected = true
        console.log('[BROWSER] Connected to browser CDP at port', CDP_PORT)

        // Listen for disconnection
        this.browser.on('disconnected', () => {
          console.warn('[BROWSER] Browser disconnected from CDP.')
          this.handleDisconnect()
        })
      } else {
        await this.browser.disconnect()
        this.browser = null
      }
    } catch (err: any) {
      // Chrome not running with --remote-debugging-port=9222, or CDP not available
      // This is expected when browser is not the active app — fail silently
      console.log('[BROWSER] CDP not available:', err?.message?.substring(0, 60))
    } finally {
      this.connectAttemptActive = false
    }
  }

  private handleDisconnect(): void {
    this.connected = false
    this.page = null
    this.browser = null
    this.cache = null
  }

  // ─── State Extraction ────────────────────────────────────────────────────

  private async extractStateFromPage(): Promise<BrowserState | null> {
    if (!this.page) return null

    const [url, title, isLoading] = await Promise.all([
      this.page.url().catch(() => ''),
      this.page.title().catch(() => ''),
      Promise.resolve(this.page.isClosed() ? false : false)
    ])

    // Get accessibility tree (language-neutral, uses ARIA roles)
    const snapshot = await this.page.accessibility.snapshot({ interestingOnly: true })
    const elements: ScreenElement[] = []

    if (snapshot) {
      this.flattenAccessibilityTree(snapshot, elements, null)
    }

    return {
      url: url || '',
      title: title || '',
      isLoading,
      elements: elements.slice(0, MAX_ACCESSIBILITY_NODES),
      timestamp: Date.now()
    }
  }

  private flattenAccessibilityTree(
    node: any,
    result: ScreenElement[],
    parentId: string | null,
    depth = 0
  ): void {
    if (!node || depth > 12) return

    const id = `browser_el_${result.length}`
    const capabilities: string[] = []

    if (['button', 'link', 'menuitem', 'checkbox', 'radio'].includes(node.role)) {
      capabilities.push('clickable')
    }
    if (['textbox', 'searchbox', 'combobox'].includes(node.role)) {
      capabilities.push('typeable')
    }
    if (node.role === 'scrollbar') capabilities.push('scrollable')

    // Check if it's a password field
    const isPasswordField = node.role === 'textbox' && /password/i.test(node.name || '')

    const el: ScreenElement = {
      id,
      role: node.role || 'unknown',
      name: node.name || undefined,
      value: isPasswordField ? '[REDACTED]' : (node.value || undefined),
      enabled: node.disabled ? !node.disabled : true,
      visible: true,
      focused: node.focused || false,
      parentId: parentId || undefined,
      capabilities: capabilities.length > 0 ? capabilities : undefined
    }

    result.push(el)

    if (node.children) {
      for (const child of node.children) {
        this.flattenAccessibilityTree(child, result, id, depth + 1)
      }
    }
  }
}

export const browserStateProvider = BrowserStateProvider.getInstance()
