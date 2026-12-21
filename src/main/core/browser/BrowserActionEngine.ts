/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — BROWSER ACTION ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Authoritative execution engine for structured browser interaction.
 *
 * Capabilities:
 *   - Canonical BrowserPageState extraction (DOM + accessibility + media + forms).
 *   - Deterministic element grounding (role, visible text, aria-label, placeholder).
 *   - Stale element protection & generation tracking.
 *   - Atomic actions: navigate, click, type, select, scroll, press, playMedia.
 *   - Exact text preservation (no alteration of dictated queries).
 *   - Multi-layer verification for every operation.
 *   - Truthful failure reporting with specific BrowserFailureReason enums.
 *
 * @module BrowserActionEngine
 * @author KREO Neural OS — Phase 9
 */

import { browserConnectionManager } from './BrowserConnectionManager'
import { userChromeBridge } from './UserChromeBridge'
import { openInDefaultChrome } from './DefaultChromeLauncher'
import { resolveNavigationUrl } from './BrowserNavigation'
import {
  BrowserPageState,
  BrowserElement,
  BrowserActionResult,
  BrowserFailureReason,
  BrowserLifecycleState,
  ElementQuery,
  BrowserMediaState,
  BrowserSearchResultItem
} from './BrowserTypes'

const MAX_DOM_ELEMENTS = 150
const DEFAULT_TIMEOUT_MS = 12000

export class BrowserActionEngine {
  private static instance: BrowserActionEngine | null = null

  private cachedState: BrowserPageState | null = null
  private lastStateTimestamp = 0
  private cachedPage: object | null = null
  private frames = new Map<string, any>()
  private frameIds = new WeakMap<object, string>()
  private nextFrameId = 0

  private constructor() {}

  public static getInstance(): BrowserActionEngine {
    if (!BrowserActionEngine.instance) {
      BrowserActionEngine.instance = new BrowserActionEngine()
    }
    return BrowserActionEngine.instance
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. PAGE STATE EXTRACTION
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Captures the full canonical BrowserPageState from the active browser tab.
   */
  public async getState(forceRefresh = false): Promise<BrowserPageState> {
    const now = Date.now()
    if (userChromeBridge.getMode() !== 'USER_CHROME' && !forceRefresh && this.cachedState
      && this.cachedPage === browserConnectionManager.getActivePage()
      && this.cachedState.generation === browserConnectionManager.getGeneration()
      && now - this.lastStateTimestamp < 500) {
      return this.cachedState
    }

    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (userChromeBridge.isExtensionConnected()) {
        console.log('[WEB] PAGE_STATE_START (USER_CHROME): Extracting canonical page state via Bridge...')
        const state = await userChromeBridge.getState(forceRefresh)
        this.cachedState = state
        this.lastStateTimestamp = Date.now()
        return state
      } else {
        this.cachedState = null
        throw new Error(BrowserFailureReason.BROWSER_NOT_CONNECTED)
      }
    }

    console.log('[WEB] PAGE_STATE_START: Extracting canonical structured page state...')
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.INSPECTING)

    const page = await browserConnectionManager.ensureConnected()
    const generation = browserConnectionManager.getGeneration()

    try {
      const extract = (gen: number, maxEls: number) => {
        const referenceWindow = window as unknown as { __kreoElementRefs?: WeakMap<Element, string> }
        const references = referenceWindow.__kreoElementRefs ||= new WeakMap<Element, string>()
        const url = window.location.href
        const title = document.title || ''
        let domain = ''
        try {
          domain = new URL(url).hostname
        } catch {}

        // 1. Media State Extraction
        let mediaState: any = null
        const video = document.querySelector('video') as HTMLVideoElement | null
        if (video) {
          mediaState = {
            isPlaying: !video.paused && !video.ended && video.readyState > 2,
            currentTime: video.currentTime || 0,
            duration: video.duration || 0,
            muted: video.muted,
            volume: video.volume
          }
        }

        // 2. Focused Element
        let focusedElId = ''
        const activeDocEl = document.activeElement
        if (activeDocEl && activeDocEl !== document.body) {
          focusedElId = activeDocEl.id || activeDocEl.getAttribute('name') || activeDocEl.tagName.toLowerCase()
        }

        // 3. Search Results Extraction (Google / YouTube / Standard)
        const searchResults: any[] = []
        if (domain.includes('youtube.com')) {
          const ytItems = Array.from(document.querySelectorAll('ytd-video-renderer, ytd-rich-item-renderer, a#video-title'))
          let idx = 1
          for (const item of ytItems) {
            const titleEl = item.id === 'video-title' ? item : item.querySelector('#video-title, a#video-title')
            const channelEl = item.querySelector('#channel-info, #channel-name, .ytd-channel-name')
            if (titleEl && titleEl.textContent?.trim()) {
              const href = titleEl.getAttribute('href') || (titleEl.closest('a') ? titleEl.closest('a')!.getAttribute('href') : '')
              if (href && href.includes('/watch')) {
                const fullUrl = href.startsWith('http') ? href : `https://www.youtube.com${href}`
                if (!searchResults.some((s) => s.url === fullUrl)) {
                  searchResults.push({
                    index: idx++,
                    title: titleEl.textContent.trim(),
                    url: fullUrl,
                    channel: channelEl?.textContent?.trim() || undefined
                  })
                }
              }
            }
            if (searchResults.length >= 15) break
          }
        } else if (domain.includes('google.')) {
          const gItems = Array.from(document.querySelectorAll('div#rso div.g, div#search a:has(h3), a:has(h3)'))
          let idx = 1
          for (const item of gItems) {
            const h3 = item.querySelector('h3') || (item.tagName.toLowerCase() === 'h3' ? item : null)
            const a = item.tagName.toLowerCase() === 'a' ? (item as HTMLAnchorElement) : (item.querySelector('a') as HTMLAnchorElement | null)
            if (h3 && a && a.href && a.href.startsWith('http') && !a.href.includes('google.com/search')) {
              if (!searchResults.some((s) => s.url === a.href)) {
                searchResults.push({
                  index: idx++,
                  title: h3.textContent?.trim() || '',
                  url: a.href,
                  snippet: item.querySelector('div[style*="-webkit-line-clamp"], .VwiC3b, span.aCOpRe')?.textContent?.trim()
                })
              }
            }
            if (searchResults.length >= 10) break
          }
        }

        // 4. Interactive Elements Extraction
        const rawElements = Array.from(
          document.querySelectorAll('button, a, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="searchbox"]')
        )
        const elements: any[] = []

        for (let i = 0; i < Math.min(rawElements.length, maxEls); i++) {
          const el = rawElements[i] as HTMLElement
          const rect = el.getBoundingClientRect()
          const isVisible = rect.width > 0 && rect.height > 0 && window.getComputedStyle(el).visibility !== 'hidden' && window.getComputedStyle(el).display !== 'none'
          if (!isVisible) continue

          const tag = el.tagName.toLowerCase()
          const role = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'button' ? 'button' : tag === 'input' ? 'textbox' : 'element')
          const text = (el.innerText || el.textContent || '').trim().substring(0, 100)
          const ariaLabel = el.getAttribute('aria-label') || undefined
          const placeholder = el.getAttribute('placeholder') || undefined
          const value = (el as HTMLInputElement).value || undefined
          const href = el.getAttribute('href') || undefined

          const clickable = ['button', 'a'].includes(tag) || ['button', 'link', 'tab', 'menuitem'].includes(role) || el.onclick !== null
          const typeable = ['input', 'textarea'].includes(tag) || role === 'textbox' || role === 'searchbox'
          const selectable = tag === 'select' || role === 'combobox'
          // References identify actual nodes, never list positions or replacement controls.
          const reference = references.get(el) || `kreo_${Array.from(crypto.getRandomValues(new Uint32Array(4))).map(value => value.toString(16)).join('_')}`
          references.set(el, reference)
          el.setAttribute('data-kreo-ref', reference)

          elements.push({
            id: el.id || `el_${gen}_${i}`,
            name: el.getAttribute('name') || undefined,
            selector: `[data-kreo-ref="${reference}"]`,
            role,
            tag,
            text,
            ariaLabel,
            placeholder,
            value: tag === 'input' && (el as HTMLInputElement).type === 'password' ? '[REDACTED]' : value,
            href,
            clickable,
            typeable,
            selectable,
            visible: true,
            enabled: !(el as any).disabled,
            boundingBox: {
              x: Math.round(rect.x),
              y: Math.round(rect.y),
              width: Math.round(rect.width),
              height: Math.round(rect.height)
            },
            generation: gen
          })
        }

        // 5. Forms
        const forms = Array.from(document.querySelectorAll('form')).map((f, fi) => ({
          id: f.id || `form_${fi}`,
          action: f.action || undefined,
          inputs: Array.from(f.querySelectorAll('input, select, textarea')).map((inp: any) => ({
            name: inp.name || inp.id || '',
            type: inp.type || 'text',
            value: inp.type === 'password' ? '[REDACTED]' : inp.value,
            placeholder: inp.placeholder || undefined,
            ariaLabel: inp.getAttribute('aria-label') || undefined
          }))
        }))

        return {
          url,
          title,
          domain,
          pageReady: document.readyState === 'complete' || document.readyState === 'interactive',
          elements,
          mediaState,
          searchResults,
          forms,
          focusedElId
        }
      }
      const observedFrames = new Map<string, any>()
      const frameData = await Promise.all(page.frames().map(async (frame: any) => {
        let frameId = frame === page.mainFrame() ? 'main' : this.frameIds.get(frame)
        if (!frameId) { frameId = `frame_${++this.nextFrameId}`; this.frameIds.set(frame, frameId) }
        try {
          const data = await frame.evaluate(extract, generation, MAX_DOM_ELEMENTS)
          observedFrames.set(frameId, frame)
          data.elements = data.elements.map((element: BrowserElement) => ({ ...element, frameId }))
          return { frameId, data }
        } catch (error) {
          if (frame === page.mainFrame()) throw error
          return null
        }
      }))
      const pageData = frameData.find((entry: any) => entry?.frameId === 'main')!.data
      pageData.elements = frameData.flatMap((entry: any) => entry?.data.elements || [])
      this.frames = observedFrames

      const browserPages = await (browserConnectionManager.getBrowser()?.pages() || [])
      const tabIndex = browserPages.indexOf(page)

      this.cachedState = {
        url: pageData.url,
        title: pageData.title,
        domain: pageData.domain,
        pageReady: pageData.pageReady,
        activeTab: {
          id: `tab_${tabIndex >= 0 ? tabIndex : 0}`,
          title: pageData.title,
          url: pageData.url,
          index: tabIndex >= 0 ? tabIndex : 0
        },
        elements: pageData.elements,
        navigationState: 'complete',
        loadingState: 'loaded',
        mediaState: pageData.mediaState || undefined,
        searchResults: pageData.searchResults,
        forms: pageData.forms,
        dialogs: [],
        timestamp: Date.now(),
        generation,
        confidence: 0.98
      }

      this.cachedPage = page
      this.lastStateTimestamp = Date.now()
      browserConnectionManager.setLifecycleState(BrowserLifecycleState.PAGE_READY)
      console.log(`[WEB] PAGE_STATE_READY: Domain: "${pageData.domain}", Title: "${pageData.title.substring(0, 40)}", Elements: ${pageData.elements.length}, SearchResults: ${pageData.searchResults.length}`)

      return this.cachedState
    } catch (err: any) {
      console.error('[WEB] PAGE_STATE_ERROR:', err?.message || err)
      throw err
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. ELEMENT GROUNDING
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Deterministically grounds an element query to a specific BrowserElement.
   */
  public async findElement(query: ElementQuery): Promise<BrowserElement | null> {
    const searchInState = async (state: BrowserPageState): Promise<BrowserElement | null> => {
      const { role, text, ariaLabel, placeholder, selector, name, clickableOnly, typeableOnly } = query

      const targetText = (text || '').toLowerCase().trim()
      const targetAria = (ariaLabel || '').toLowerCase().trim()
      const targetPlaceholder = (placeholder || '').toLowerCase().trim()
      const targetName = (name || '').toLowerCase().trim()

      let candidates = state.elements

      if (clickableOnly) candidates = candidates.filter((e) => e.clickable)
      if (typeableOnly) candidates = candidates.filter((e) => e.typeable)
      candidates = candidates.filter(e => e.visible && e.enabled)
      if (role) candidates = candidates.filter(e => (Array.isArray(role) ? role : [role]).includes(e.role))
      if (query.tag) candidates = candidates.filter(e => e.tag === query.tag!.toLowerCase())
      if (query.frameId) candidates = candidates.filter(e => e.frameId === query.frameId)
      if (selector) {
        const matches = new Set<string>()
        for (const [frameId, frame] of this.frames) {
          const references: string[] = await frame.evaluate((css: string) =>
            Array.from(document.querySelectorAll(css)).map(el => el.getAttribute('data-kreo-ref') || ''), selector)
          for (const ref of references) matches.add(`${frameId}:${ref}`)
        }
        candidates = candidates.filter(e => matches.has(`${e.frameId}:${e.selector?.match(/data-kreo-ref="([^"]+)"/)?.[1]}`))
      }
      if (targetAria) candidates = candidates.filter(e => (e.ariaLabel || '').toLowerCase() === targetAria)
      if (targetPlaceholder) candidates = candidates.filter(e => (e.placeholder || '').toLowerCase() === targetPlaceholder)
      if (targetName) candidates = candidates.filter(e => (e.name || e.id).toLowerCase() === targetName)

      const unique = (matches: BrowserElement[]): BrowserElement | null => {
        if (query.index !== undefined) return matches[query.index] || null
        if (matches.length > 1) throw new Error(BrowserFailureReason.ELEMENT_AMBIGUOUS)
        return matches[0] || null
      }

      if (!targetText) return unique(candidates)
      const exact = candidates.filter(e => e.text.toLowerCase().trim() === targetText || (e.ariaLabel || '').toLowerCase().trim() === targetText)
      if (exact.length) return unique(exact)
      return null
    }

    const state = await this.getState()
    const found = await searchInState(state)
    if (found) return found

    if (this.cachedState) {
      const freshState = await this.getState(true)
      return await searchInState(freshState)
    }

    return null
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. ACTION EXECUTION & VERIFICATION
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Navigates to a specific URL with domain/title verification.
   */
  public async navigate(url: string, expectedDomain?: string, newTab = false): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try { url = resolveNavigationUrl(url) } catch (err: any) {
      return { success: false, action: 'navigate', durationMs: Date.now() - startTime, verified: false,
        message: err?.message || 'Invalid web destination.', failureReason: BrowserFailureReason.ACTION_FAILED }
    }
    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (userChromeBridge.isExtensionConnected()) {
        console.log(`[WEB] NAVIGATE_START (USER_CHROME): Destination "${url}"`)
        return newTab ? await userChromeBridge.navigate(url, undefined, true) : await userChromeBridge.navigate(url)
      } else {
        console.log(`[WEB] NAVIGATE_START (DEFAULT_CHROME): Opening "${url}" in user's default Chrome...`)
        const opened = await openInDefaultChrome(url)
        this.cachedState = null
        return {
          success: opened,
          action: 'navigate',
          durationMs: Date.now() - startTime,
          verified: false,
          message: opened ? `Browser launch accepted for ${url}; navigation is not verified.` : `Could not launch the browser for ${url}.`
        }
      }
    }

    console.log(`[WEB] NAVIGATE_START: Destination "${url}"`)
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.NAVIGATING)

    try {
      const page = newTab ? await browserConnectionManager.createTab() : await browserConnectionManager.ensureConnected()
      const previousUrl = page.url()

      // Format clean destination URL
      let targetUrl = url.trim()
      if (!/^https?:\/\//i.test(targetUrl)) {
        targetUrl = `https://${targetUrl}`
      }

      await page.goto(targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: DEFAULT_TIMEOUT_MS
      }).catch((e: any) => {
        console.warn(`[WEB] Soft navigation timeout (continuing): ${e.message}`)
      })

      // Wait a moment for dynamic hydration
      await new Promise((r) => setTimeout(r, 400))
      const freshState = await this.getState(true)
      const durationMs = Date.now() - startTime

      // Verification
      const currentUrl = freshState.url.toLowerCase()
      const domainMatch = expectedDomain ? currentUrl.includes(expectedDomain.toLowerCase()) : true
      const hasNavigated = currentUrl !== previousUrl || currentUrl.includes(targetUrl.replace(/^https?:\/\//i, '').split('/')[0])

      const verified = Boolean(domainMatch && hasNavigated && freshState.pageReady)
      console.log(`[WEB] NAVIGATE_COMPLETE: Current URL: "${freshState.url}", Verified: ${verified} in ${durationMs}ms`)

      return {
        success: verified,
        action: 'navigate',
        previousState: { url: previousUrl },
        newState: { url: freshState.url, title: freshState.title },
        durationMs,
        verified,
        message: verified ? `Successfully navigated to ${freshState.url}` : `Navigation reached ${freshState.url} but failed domain verification.`,
        failureReason: verified ? undefined : BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      console.error('[WEB] NAVIGATE_FAILED:', err?.message || err)
      return {
        success: false,
        action: 'navigate',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Navigation failed: ${err?.message || err}`,
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Clicks an element by query or reference with before/after state verification.
   */
  public async click(target: string | BrowserElement | ElementQuery,
    verify?: (state: BrowserPageState) => boolean | Promise<boolean>): Promise<BrowserActionResult> {
    const startTime = Date.now()
    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (typeof target === 'object' && 'generation' in target) return { success: false, verified: false, action: 'click', durationMs: 0, message: 'Isolated DOM references cannot be reused in the user session.' }
      const tab = await userChromeBridge.getActiveTab()
      const result = await userChromeBridge.click(target, tab.id)
      if (result.success && verify) result.verified = await this.waitForPostcondition(async () => {
        if ((await userChromeBridge.getActiveTab()).id !== tab.id) return false
        return verify(await userChromeBridge.getState(true, tab.id))
      }, () => userChromeBridge.isExtensionConnected() && userChromeBridge.getLastActiveTab()?.id === tab.id)
      return result
    }

    console.log(`[WEB] ACTION_START: click on "${typeof target === 'string' ? target : JSON.stringify(target)}"`)
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.ACTING)

    try {
      const page = await browserConnectionManager.ensureConnected()
      const prevState = await this.getState()

      let targetEl: BrowserElement | null = null
      if (typeof target === 'object' && 'id' in target && 'role' in target) {
        // Stale element check: if generation changed, re-ground element
        if (target.generation !== browserConnectionManager.getGeneration()) {
          targetEl = null
        } else {
          targetEl = target
        }
      } else if (typeof target === 'string') {
        targetEl = await this.findElement({ text: target, clickableOnly: true })
      } else {
        targetEl = await this.findElement(target as ElementQuery)
      }

      if (!targetEl) {
        return {
          success: false,
          action: 'click',
          durationMs: Date.now() - startTime,
          verified: false,
          message: `Could not find clickable element matching: ${typeof target === 'string' ? target : JSON.stringify(target)}`,
          failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND
        }
      }

      // Click via page evaluation or coordinate
      const clickSuccess = await this.targetContext(page, targetEl).evaluate((selectorId: string, selector: string | undefined) => {
        const matches = selector ? document.querySelectorAll(selector) : document.querySelectorAll(`[id="${CSS.escape(selectorId)}"]`)
        const el = matches.length === 1 ? matches[0] : null
        const references = (window as any).__kreoElementRefs as WeakMap<Element, string> | undefined
        if (el && references?.get(el) === el.getAttribute('data-kreo-ref') && !(el as HTMLButtonElement).disabled) {
          (el as HTMLElement).scrollIntoView({ block: 'center', inline: 'center' });
          (el as HTMLElement).focus();
          (el as HTMLElement).click();
          return true
        }
        return false
      }, targetEl.id, targetEl.selector)

      if (!clickSuccess) {
        return { success: false, action: 'click', durationMs: Date.now() - startTime, verified: false,
          message: 'The grounded target is no longer present.', failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND }
      }

      // Dispatch once. Poll only the caller's independent postcondition for async page updates.
      browserConnectionManager.bumpGeneration()
      let freshState = prevState
      const verified = verify ? await this.waitForPostcondition(async () => {
        freshState = await this.getState(true)
        return this.cachedPage === page && await verify(freshState)
      }, () => this.cachedPage === page && !page.isClosed()) : false
      const durationMs = Date.now() - startTime

      const stateChanged = freshState.url !== prevState.url || freshState.elements.length !== prevState.elements.length || freshState.mediaState?.isPlaying !== prevState.mediaState?.isPlaying
      console.log(`[WEB] ACTION_COMPLETE: Click dispatched in ${durationMs}ms. State changed: ${stateChanged}`)

      return {
        success: true,
        action: 'click',
        previousState: { url: prevState.url, title: prevState.title },
        newState: { url: freshState.url, title: freshState.title },
        durationMs,
        verified,
        message: verified ? 'Click postcondition verified.' : 'Click dispatched; the requested effect is not verified.'
      }
    } catch (err: any) {
      console.error('[WEB] CLICK_FAILED:', err?.message || err)
      return {
        success: false,
        action: 'click',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Click failed: ${err?.message || err}`,
        failureReason: err?.message === BrowserFailureReason.ELEMENT_AMBIGUOUS ? BrowserFailureReason.ELEMENT_AMBIGUOUS : BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Types exact dictated text into a field with strict verification.
   */
  public async type(target: string | BrowserElement | ElementQuery, exactText: string): Promise<BrowserActionResult> {
    const startTime = Date.now()
    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (typeof target === 'object' && 'generation' in target) return { success: false, verified: false, action: 'type', durationMs: 0, message: 'Isolated DOM references cannot be reused in the user session.' }
      const tab = await userChromeBridge.getActiveTab()
      return await userChromeBridge.type(target, exactText, tab.id)
    }

    console.log(`[WEB] ACTION_START: type exact text "${exactText}" into target`)
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.ACTING)

    try {
      const page = await browserConnectionManager.ensureConnected()

      let targetEl: BrowserElement | null = null
      if (typeof target === 'object' && 'id' in target && 'role' in target) {
        targetEl = target.generation === browserConnectionManager.getGeneration() ? target : null
      } else if (typeof target === 'string') {
        targetEl = await this.findElement({ text: target, typeableOnly: true })
      } else {
        targetEl = await this.findElement(target as ElementQuery)
      }

      if (!targetEl) {
        return {
          success: false,
          action: 'type',
          durationMs: Date.now() - startTime,
          verified: false,
          message: `Target input field not found for typing: ${exactText}`,
          failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND
        }
      }

      // Focus, clear and type exact text
      const typedValue = await this.targetContext(page, targetEl).evaluate((elId: string, selector: string | undefined, textToType: string) => {
        const matches = selector ? document.querySelectorAll(selector) : document.querySelectorAll(`[id="${CSS.escape(elId)}"]`)
        const el = (matches.length === 1 ? matches[0] : null) as HTMLInputElement | HTMLTextAreaElement | null
        const references = (window as any).__kreoElementRefs as WeakMap<Element, string> | undefined
        if (!el || references?.get(el) !== el.getAttribute('data-kreo-ref')) return null
        if (!el || !['INPUT', 'TEXTAREA'].includes(el.tagName) || el.disabled || el.readOnly) return null
        el.focus()
        const prototype = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
        if (!setter) return null
        setter.call(el, textToType)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
        return el.value
      }, targetEl.id, targetEl.selector, exactText)

      // Fallback: Puppeteer keyboard type if needed
      if (typedValue === null) {
        return { success: false, action: 'type', durationMs: Date.now() - startTime, verified: false,
          message: 'The grounded field is no longer editable.', failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND }
      }

      // Independent read after application input/change handlers have executed.
      const actualValue = await this.targetContext(page, targetEl).evaluate((elId: string, selector: string | undefined) => {
        const el = (selector ? document.querySelector(selector) : document.getElementById(elId)) as HTMLInputElement | HTMLTextAreaElement | null
        return el?.value ?? null
      }, targetEl.id, targetEl.selector)
      const verified = actualValue === exactText

      const durationMs = Date.now() - startTime
      console.log(`[WEB] ACTION_COMPLETE: Typed exact text "${exactText}" into ${targetEl.id} (${durationMs}ms)`)

      return {
        success: verified,
        action: 'type',
        durationMs,
        verified,
        message: verified ? 'Exact text verified in the target field.' : 'The target field rejected or changed the requested text.',
        failureReason: verified ? undefined : BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      console.error('[WEB] TYPE_FAILED:', err?.message || err)
      return {
        success: false,
        action: 'type',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Type failed: ${err?.message || err}`,
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Scrolls the page in the specified direction.
   */
  public async scroll(direction: 'up' | 'down' | 'top' | 'bottom', amount = 600): Promise<BrowserActionResult> {
    const startTime = Date.now()
    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (direction === 'top' || direction === 'bottom') return { success: false, verified: false, action: 'scroll', durationMs: 0, message: 'Absolute scroll is unavailable through this bridge.', failureReason: BrowserFailureReason.ACTION_FAILED }
      const dir: 'up' | 'down' = direction
      return await userChromeBridge.scroll(dir, amount)
    }

    console.log(`[WEB] ACTION_START: scroll ${direction}`)
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.ACTING)

    try {
      const page = await browserConnectionManager.ensureConnected()
      const verified = await page.evaluate((dir: string, px: number) => {
        if (!Number.isFinite(px) || px <= 0) return false
        const initialY = window.scrollY
        const maximumY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        if (dir === 'down') window.scrollBy({ top: px, behavior: 'instant' })
        else if (dir === 'up') window.scrollBy({ top: -px, behavior: 'instant' })
        else if (dir === 'top') window.scrollTo({ top: 0, behavior: 'instant' })
        else if (dir === 'bottom') window.scrollTo({ top: maximumY, behavior: 'instant' })
        return dir === 'top' ? window.scrollY === 0 : dir === 'bottom' ? Math.abs(window.scrollY - maximumY) <= 1
          : dir === 'down' ? window.scrollY > initialY : window.scrollY < initialY
      }, direction, amount)

      const durationMs = Date.now() - startTime
      console.log(`[WEB] ACTION_COMPLETE: Scrolled ${direction} in ${durationMs}ms`)

      return {
        success: verified,
        action: 'scroll',
        durationMs,
        verified,
        message: verified ? `Scroll position verified: ${direction}.` : 'Requested scroll position change was not observed.',
        failureReason: verified ? undefined : BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'scroll',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Scroll failed: ${err?.message || err}`,
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Ensures browser connection is established.
   */
  public async ensureConnected(): Promise<any> {
    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (userChromeBridge.isExtensionConnected()) {
        return await userChromeBridge.getActiveTab()
      }
      throw new Error(BrowserFailureReason.BROWSER_NOT_CONNECTED)
    }
    return await browserConnectionManager.ensureConnected()
  }

  /**
   * Plays HTML5 media (video or audio element) and verifies playing state.
   */
  public async playMedia(): Promise<BrowserActionResult> {
    const startTime = Date.now()
    if (userChromeBridge.getMode() === 'USER_CHROME') {
      if (userChromeBridge.isExtensionConnected()) {
        console.log('[WEB] ACTION_START (USER_CHROME): playMedia')
        return await userChromeBridge.playMedia()
      } else {
        return {
          success: false,
          action: 'playMedia',
          durationMs: Date.now() - startTime,
          verified: false,
          message: 'Media playback cannot be inspected without a connected browser provider.',
          failureReason: BrowserFailureReason.BROWSER_NOT_CONNECTED
        }
      }
    }

    console.log('[WEB] ACTION_START: playMedia')
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.ACTING)

    try {
      const page = await browserConnectionManager.ensureConnected()

      // 1. Direct <video> play in DOM
      const mediaResult = await page.evaluate(() => {
        const video = document.querySelector('video') as HTMLVideoElement | null
        if (video) {
          video.muted = false
          if (video.paused) {
            video.play().catch(() => {})
          }
          return {
            found: true,
            paused: video.paused,
            currentTime: video.currentTime,
            duration: video.duration
          }
        }
        return { found: false }
      })

      // 2. Fallback: Click YouTube play button or container if paused
      if (!mediaResult.found || mediaResult.paused) {
        await page.evaluate(() => {
          const playBtn = document.querySelector('.ytp-play-button, button[aria-label*="Play"], button[aria-label*="play"]') as HTMLElement | null
          if (playBtn) playBtn.click()
        })
      }

      // Condition-based wait for player to enter playing state (max 2500ms)
      await page.waitForFunction(() => {
        const v = document.querySelector('video')
        return v && !v.paused && !v.ended && v.readyState > 2
      }, { timeout: 2500 }).catch(() => {})

      // 3. Two-point time advancement verification (Section 13: t2 >= t1)
      const t1 = await page.evaluate(() => {
        const v = document.querySelector('video')
        return v ? v.currentTime : 0
      })
      await new Promise((r) => setTimeout(r, 250))
      const verifyResult = await page.evaluate((prevTime: number) => {
        const v = document.querySelector('video')
        if (!v) return { isPlaying: false, currentTime: 0, duration: 0 }
        return {
          isPlaying: !v.paused && !v.ended && v.readyState > 2,
          currentTime: v.currentTime,
          duration: v.duration,
          advanced: v.currentTime > prevTime
        }
      }, t1)

      const freshState = await this.getState(true)
      const durationMs = Date.now() - startTime

      const isPlaying = verifyResult.isPlaying && verifyResult.advanced === true
      console.log(`[WEB] VERIFY_PLAYBACK: isPlaying=${isPlaying}, currentTime=${verifyResult.currentTime}`)

      return {
        success: Boolean(isPlaying),
        action: 'playMedia',
        newState: {
          mediaState: {
            isPlaying: Boolean(isPlaying),
            currentTime: verifyResult.currentTime,
            duration: verifyResult.duration
          }
        },
        durationMs,
        verified: Boolean(isPlaying),
        message: isPlaying ? 'Media playback started and verified.' : 'Video player located but playback could not be verified.',
        failureReason: isPlaying ? undefined : BrowserFailureReason.ACTION_FAILED
      }
    } catch (err: any) {
      console.error('[WEB] PLAY_MEDIA_FAILED:', err?.message || err)
      return {
        success: false,
        action: 'playMedia',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Media playback failed: ${err?.message || err}`,
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Presses a keyboard key in the active page.
   */
  public async press(key: string, verify?: () => Promise<boolean>): Promise<BrowserActionResult> {
    const startTime = Date.now()
    try {
      if (userChromeBridge.getMode() === 'USER_CHROME') {
        const tab = await userChromeBridge.getActiveTab()
        const reply = await userChromeBridge.sendCommand('PRESS', { key, tabId: tab.id }, 10000)
        const verified = reply?.success && verify ? await this.waitForPostcondition(async () => {
          if ((await userChromeBridge.getActiveTab()).id !== tab.id) return false
          return verify()
        },
          () => userChromeBridge.isExtensionConnected() && userChromeBridge.getLastActiveTab()?.id === tab.id) : false
        return { success: reply?.success === true, verified, action: 'press', durationMs: Date.now() - startTime,
          message: verified ? 'Key business postcondition verified.' : 'Key dispatched; business outcome unverified.' }
      }
      const page = await browserConnectionManager.ensureConnected()
      await page.keyboard.press(key as any)
      const verified = verify ? await this.waitForPostcondition(verify, () => !page.isClosed() && browserConnectionManager.getActivePage() === page) : false
      const durationMs = Date.now() - startTime
      return {
        success: true,
        action: 'press',
        durationMs,
        verified,
        message: `Pressed key: ${key}`
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'press',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Press key failed: ${err?.message || err}`
      }
    }
  }

  /**
   * Selects an option in a <select> dropdown or combobox.
   */
  public async select(target: string | BrowserElement | ElementQuery, optionValue: string): Promise<BrowserActionResult> {
    const startTime = Date.now()
    console.log(`[WEB] ACTION_START: select "${optionValue}" on "${typeof target === 'string' ? target : JSON.stringify(target)}"`)
    browserConnectionManager.setLifecycleState(BrowserLifecycleState.ACTING)

    try {
      if (userChromeBridge.getMode() === 'USER_CHROME') {
        if (typeof target !== 'object' || 'generation' in target || !(target.selector || target.ariaLabel)) throw new Error('EXPLICIT_SELECT_QUERY_REQUIRED')
        if (Object.keys(target).some(key => !['selector', 'ariaLabel', 'frameId', 'documentId'].includes(key))) throw new Error('UNSUPPORTED_SELECT_CONSTRAINT')
        const tab = await userChromeBridge.getActiveTab()
        const reply = await userChromeBridge.sendCommand('SELECT', { ...target, value: optionValue, tabId: tab.id }, 10000)
        return { success: reply?.success === true, verified: reply?.verified === true, action: 'select', durationMs: Date.now() - startTime,
          message: reply?.verified ? 'Selected option readback verified.' : 'Requested option was not verified.' }
      }
      const page = await browserConnectionManager.ensureConnected()
      let targetEl: BrowserElement | null = null

      if (typeof target === 'object' && 'id' in target && 'role' in target) {
        targetEl = target.generation === browserConnectionManager.getGeneration() ? target : null
      } else if (typeof target === 'string') {
        targetEl = await this.findElement({ text: target, role: ['combobox', 'listbox', 'select'] })
        if (!targetEl) {
          targetEl = await this.findElement({ text: target })
        }
      } else {
        targetEl = await this.findElement(target as ElementQuery)
      }

      if (!targetEl) {
        return {
          success: false,
          action: 'select',
          durationMs: Date.now() - startTime,
          verified: false,
          message: `Target dropdown element not found: ${typeof target === 'string' ? target : JSON.stringify(target)}`,
          failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND
        }
      }

      const selected = await this.targetContext(page, targetEl).evaluate((elId: string, selector: string | undefined, val: string) => {
        const matches = selector ? document.querySelectorAll(selector) : document.querySelectorAll(`[id="${CSS.escape(elId)}"]`)
        if (matches.length !== 1) return false
        const select = matches[0] as HTMLSelectElement | null
        const references = (window as any).__kreoElementRefs as WeakMap<Element, string> | undefined
        if (!select || references?.get(select) !== select.getAttribute('data-kreo-ref') || select.tagName.toLowerCase() !== 'select') return false

        const options = Array.from(select.options).filter(opt => opt.value === val || opt.text.trim() === val)
        if (options.length !== 1 || options[0].disabled || select.disabled) return false
        const matchedVal = options[0].value
        select.value = matchedVal
        select.dispatchEvent(new Event('input', { bubbles: true }))
        select.dispatchEvent(new Event('change', { bubbles: true }))
        return select.value === matchedVal
      }, targetEl.id, targetEl.selector, optionValue)

      const durationMs = Date.now() - startTime
      return {
        success: selected,
        action: 'select',
        durationMs,
        verified: selected,
        message: selected ? `Selected "${optionValue}" in ${targetEl.text || 'dropdown'}.` : `Could not find option "${optionValue}" in dropdown.`,
        failureReason: selected ? undefined : BrowserFailureReason.ELEMENT_NOT_FOUND
      }
    } catch (err: any) {
      return {
        success: false,
        action: 'select',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Select option failed: ${err?.message || err}`,
        failureReason: BrowserFailureReason.ACTION_FAILED
      }
    }
  }

  /**
   * Returns current active Puppeteer page, if connected.
   */
  private targetContext(page: any, element: BrowserElement): any {
    if (this.cachedPage !== page || element.generation !== browserConnectionManager.getGeneration()) {
      throw new Error(BrowserFailureReason.ELEMENT_NOT_FOUND)
    }
    const frame = this.frames.get(element.frameId || 'main')
    if (!frame || frame.detached) throw new Error(BrowserFailureReason.IFRAME_UNAVAILABLE)
    return frame
  }

  private async waitForPostcondition(check: () => Promise<boolean>, contextValid: () => boolean,
    timeoutMs = 1000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline && contextValid()) {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const result = await Promise.race([
          Promise.resolve().then(check),
          new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), Math.max(0, deadline - Date.now())) })
        ])
        if (result && Date.now() < deadline && contextValid()) return true
      } catch { return false } finally { if (timer) clearTimeout(timer) }
      if (Date.now() >= deadline) return false
      await new Promise(resolve => setTimeout(resolve, Math.min(25, deadline - Date.now())))
    }
    return false
  }

  public getActivePage() {
    return browserConnectionManager.getActivePage()
  }

  /**
   * Returns latest cached BrowserPageState, if any.
   */
  public getCachedState(): BrowserPageState | null {
    return this.cachedState
  }
}

export const browserActionEngine = BrowserActionEngine.getInstance()
export default browserActionEngine
