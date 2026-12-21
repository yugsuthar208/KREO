/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — BROWSER CONNECTION MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Robust connection manager for Chrome/Edge/Chromium via Puppeteer CDP.
 *
 * Capabilities:
 *   - Auto-attaches to existing browser on CDP port 9222.
 *   - Launches host Chrome or Edge with a dedicated persistent profile if not running.
 *   - Strict lifecycle tracking: DISCONNECTED -> CONNECTING -> CONNECTED -> ...
 *   - Active tab awareness & multi-tab tracking.
 *   - Resilient auto-reconnect on crash or disconnection.
 *
 * @module BrowserConnectionManager
 * @author KREO Neural OS — Phase 9
 */

import path from 'path'
import fs from 'fs'
import os from 'os'
import { app } from 'electron'
import { BrowserLifecycleState, BrowserFailureReason } from './BrowserTypes'

const CDP_PORT = 9222
const CDP_HOST = '127.0.0.1'

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser'
]

export class BrowserConnectionManager {
  private observedPages = new WeakSet<object>()
  private static instance: BrowserConnectionManager | null = null

  private browser: any = null
  private activePage: any = null
  private lifecycleState: BrowserLifecycleState = BrowserLifecycleState.DISCONNECTED
  private isConnecting = false
  private connectPromise: Promise<any> | null = null
  private pageGeneration = 0

  private constructor() {}

  public static getInstance(): BrowserConnectionManager {
    if (!BrowserConnectionManager.instance) {
      BrowserConnectionManager.instance = new BrowserConnectionManager()
    }
    return BrowserConnectionManager.instance
  }

  public getLifecycleState(): BrowserLifecycleState {
    return this.lifecycleState
  }

  public setLifecycleState(state: BrowserLifecycleState): void {
    const prev = this.lifecycleState
    this.lifecycleState = state
    if (prev !== state) {
      console.log(`[WEB] LIFECYCLE_STATE_CHANGE: ${prev} -> ${state}`)
    }
  }

  public getGeneration(): number {
    return this.pageGeneration
  }

  public bumpGeneration(): number {
    this.pageGeneration++
    return this.pageGeneration
  }

  public getActivePage(): any | null {
    if (this.activePage && !this.activePage.isClosed()) {
      return this.activePage
    }
    return null
  }

  public getBrowser(): any | null {
    return this.browser
  }

  public async createTab(): Promise<any> {
    await this.ensureConnected()
    const page = await this.browser.newPage()
    this.activePage = page
    this.attachPageListeners(page)
    this.bumpGeneration()
    await page.bringToFront()
    return page
  }

  public isConnected(): boolean {
    return (
      this.browser !== null &&
      this.activePage !== null &&
      !this.activePage.isClosed() &&
      this.lifecycleState !== BrowserLifecycleState.DISCONNECTED &&
      this.lifecycleState !== BrowserLifecycleState.FAILED
    )
  }

  /**
   * Resolves the primary browser executable path on the machine.
   */
  public resolveBrowserExecutable(): string | null {
    for (const p of CHROME_PATHS) {
      if (fs.existsSync(p)) return p
    }
    return null
  }

  /**
   * Ensures a connected Puppeteer page is ready for interaction.
   * Connects to CDP if running, or launches Chrome/Edge if needed.
   */
  public async ensureConnected(): Promise<any> {
    if (this.isConnected() && this.activePage) {
      return this.activePage
    }

    if (this.isConnecting && this.connectPromise) {
      return this.connectPromise
    }

    this.isConnecting = true
    this.setLifecycleState(BrowserLifecycleState.CONNECTING)
    console.log('[BROWSER] CONNECT_START')
    console.log('[WEB] BROWSER_CONNECT_START: Resolving Chrome/Edge CDP connection...')

    this.connectPromise = (async () => {
      try {
        const puppeteer = await import('puppeteer')

        // 1. Try attaching to existing Chrome instance on port 9222
        try {
          this.browser = await (puppeteer as any).connect({
            browserURL: `http://${CDP_HOST}:${CDP_PORT}`,
            defaultViewport: null
          })
          console.log('[BROWSER] CONNECTED')
          console.log('[WEB] BROWSER_CONNECTED: Attached to existing browser CDP at port 9222.')
        } catch {
          // 2. Launch host Chrome with dedicated Kreo profile & remote debugging port
          const execPath = this.resolveBrowserExecutable()
          if (!execPath) {
            throw new Error('NO_SUPPORTED_BROWSER_FOUND: Neither Google Chrome nor Microsoft Edge was found on this system.')
          }

          let userDataDir = path.join(os.tmpdir(), 'kreo_browser_profile')
          try {
            if (app?.getPath) {
              userDataDir = path.join(app.getPath('userData'), 'kreo_browser_profile')
            }
          } catch {}

          if (!fs.existsSync(userDataDir)) {
            fs.mkdirSync(userDataDir, { recursive: true })
          }

          console.log(`[WEB] Launching browser: "${execPath}" with profile: "${userDataDir}"`)
          this.browser = await (puppeteer as any).launch({
            executablePath: execPath,
            headless: false,
            defaultViewport: null,
            userDataDir,
            args: [
              `--remote-debugging-port=${CDP_PORT}`,
              '--no-first-run',
              '--no-default-browser-check',
              '--start-maximized',
              '--disable-blink-features=AutomationControlled'
            ],
            ignoreDefaultArgs: ['--enable-automation']
          })
          console.log('[BROWSER] CONNECTED')
          console.log('[WEB] BROWSER_CONNECTED: Launched browser and established CDP connection.')
        }

        // Attach disconnection listener
        this.browser.on('disconnected', () => {
          console.warn('[WEB] BROWSER_DISCONNECTED: Browser connection lost.')
          this.handleDisconnect()
        })

        // Pick or create the active tab
        const pages = await this.browser.pages()
        if (pages.length > 0) {
          this.activePage = pages[pages.length - 1]
        } else {
          this.activePage = await this.browser.newPage()
        }

        this.pageGeneration++
        this.setLifecycleState(BrowserLifecycleState.CONNECTED)

        // Attach page lifecycle listeners
        this.attachPageListeners(this.activePage)

        return this.activePage
      } catch (err: any) {
        console.error('[WEB] BROWSER_CONNECT_FAILED:', err?.message || err)
        this.setLifecycleState(BrowserLifecycleState.FAILED)
        this.handleDisconnect()
        throw err
      } finally {
        this.isConnecting = false
        this.connectPromise = null
      }
    })()

    return this.connectPromise
  }

  private attachPageListeners(page: any): void {
    if (!page || this.observedPages.has(page)) return
    this.observedPages.add(page)

    page.on('close', async () => {
      if (this.activePage !== page) return
      console.log('[WEB] Active tab was closed.')
      this.activePage = null
      this.bumpGeneration()
      if (this.browser) {
        try {
          const remaining = await this.browser.pages()
          if (remaining.length > 0) {
            this.activePage = remaining[remaining.length - 1]
            this.attachPageListeners(this.activePage)
          } else {
            this.setLifecycleState(BrowserLifecycleState.DISCONNECTED)
          }
        } catch {}
      }
    })

    page.on('load', () => {
      if (this.activePage !== page) return
      this.bumpGeneration()
      this.setLifecycleState(BrowserLifecycleState.PAGE_READY)
    })

    page.on('domcontentloaded', () => {
      if (this.activePage !== page) return
      this.bumpGeneration()
    })
  }

  /**
   * Switches active tab to a specific page or index.
   */
  public async setActiveTab(indexOrUrl: number | string): Promise<boolean> {
    if (!this.browser) return false
    const pages = await this.browser.pages()
    if (typeof indexOrUrl === 'number') {
      if (indexOrUrl >= 0 && indexOrUrl < pages.length) {
        this.activePage = pages[indexOrUrl]
        this.attachPageListeners(this.activePage)
        await this.activePage.bringToFront().catch(() => {})
        this.bumpGeneration()
        return true
      }
      return false
    }

    // Match by URL fragment
    for (const p of pages) {
      if (p.url().includes(indexOrUrl)) {
        this.activePage = p
        this.attachPageListeners(this.activePage)
        await this.activePage.bringToFront().catch(() => {})
        this.bumpGeneration()
        return true
      }
    }
    return false
  }

  /**
   * Closes connection cleanly.
   */
  public async disconnect(): Promise<void> {
    this.setLifecycleState(BrowserLifecycleState.DISCONNECTED)
    if (this.browser) {
      try {
        await this.browser.disconnect().catch(() => {})
      } catch {}
      this.browser = null
    }
    this.activePage = null
    this.bumpGeneration()
  }

  private handleDisconnect(): void {
    this.browser = null
    this.activePage = null
    this.setLifecycleState(BrowserLifecycleState.DISCONNECTED)
    this.bumpGeneration()
  }
}

export const browserConnectionManager = BrowserConnectionManager.getInstance()
export default browserConnectionManager
