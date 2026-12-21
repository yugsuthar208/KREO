/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO CHROME EXTENSION — BACKGROUND SERVICE WORKER (MANIFEST V3)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Connects user's normal Chrome session directly to Kreo Neural OS.
 * Uses Chrome Native Messaging and Local WebSocket dual-transport.
 * Controls browser tabs and DOM via chrome.tabs, chrome.scripting, and chrome.debugger.
 *
 * @module KreoChromeBridgeBackground
 */

const NATIVE_HOST_NAME = 'com.kreo.browser.bridge'
const WS_URL = 'ws://127.0.0.1:9333'

let nativePort = null
let wsSocket = null
let isConnected = false
const attachedDebuggers = new Set() // Set of tabIds
let currentActiveTask = null // { id, tabId, type }

console.log('[KreoBridge] Service worker initialized. Starting dual transport connection...')

// ─────────────────────────────────────────────────────────────────────────────
// TRANSPORT 1: CHROME NATIVE MESSAGING
// ─────────────────────────────────────────────────────────────────────────────
function initNativeMessaging() {
  try {
    console.log('[KreoBridge] Attempting Native Messaging connect to:', NATIVE_HOST_NAME)
    nativePort = chrome.runtime.connectNative(NATIVE_HOST_NAME)

    nativePort.onMessage.addListener((message) => {
      console.log('[KreoBridge:Native] Received message:', message?.type, message?.id)
      handleBridgeRequest(message, (response) => {
        try {
          nativePort.postMessage(response)
        } catch (e) {
          console.error('[KreoBridge:Native] Failed to send response:', e)
        }
      })
    })

    nativePort.onDisconnect.addListener(() => {
      const err = chrome.runtime.lastError?.message || 'Disconnected'
      console.warn('[KreoBridge:Native] Disconnected:', err)
      nativePort = null
      updateConnectionState()
      // Reconnect after delay
      setTimeout(initNativeMessaging, 5000)
    })

    // Send handshake
    nativePort.postMessage({
      type: 'HANDSHAKE',
      version: '1.0.0',
      extensionId: chrome.runtime.id,
      timestamp: Date.now()
    })

    isConnected = true
    updateConnectionState()
  } catch (err) {
    console.warn('[KreoBridge:Native] Failed to connect native port:', err)
    nativePort = null
    updateConnectionState()
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TRANSPORT 2: DIRECT LOCAL WEBSOCKET (Sub-millisecond latency & auto-reconnect)
// ─────────────────────────────────────────────────────────────────────────────
function initWebSocket() {
  if (wsSocket && (wsSocket.readyState === WebSocket.CONNECTING || wsSocket.readyState === WebSocket.OPEN)) return
  try {
    const socket = new WebSocket(WS_URL)
    wsSocket = socket

    socket.onopen = () => {
      if (wsSocket !== socket || socket.readyState !== WebSocket.OPEN) return
      console.log('[KreoBridge:WS] Connected to Kreo Electron Bridge Server.')
      isConnected = true
      updateConnectionState()

      socket.send(
        JSON.stringify({
          type: 'HANDSHAKE',
          version: '1.0.0',
          extensionId: chrome.runtime.id,
          timestamp: Date.now()
        })
      )
    }

    socket.onmessage = (event) => {
      if (wsSocket !== socket) return
      try {
        const message = JSON.parse(event.data)
        console.log('[KreoBridge:WS] Received message:', message?.type, message?.id)
        handleBridgeRequest(message, (response) => {
          if (wsSocket === socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(response))
          }
        })
      } catch (err) {
        console.error('[KreoBridge:WS] Message parse error:', err)
      }
    }

    socket.onclose = () => {
      if (wsSocket !== socket) return
      wsSocket = null
      updateConnectionState()
      setTimeout(initWebSocket, 2500)
    }

    socket.onerror = () => {
      socket.close()
    }
  } catch (err) {
    wsSocket = null
    updateConnectionState()
    setTimeout(initWebSocket, 3000)
  }
}

function updateConnectionState() {
  const connected = !!(nativePort || (wsSocket && wsSocket.readyState === WebSocket.OPEN))
  isConnected = connected
  chrome.storage.local.set({ kreoConnected: connected, lastSeen: Date.now() })
}

// Start connections safely
try {
  initNativeMessaging()
  initWebSocket()
} catch (startupErr) {
  console.warn('[KreoBridge] Initial transport startup warning:', startupErr)
}

// Keepalive alarm for MV3 service worker
if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.create === 'function') {
  try {
    chrome.alarms.create('kreoKeepAlive', { periodInMinutes: 0.5 })
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === 'kreoKeepAlive') {
        if (!wsSocket || wsSocket.readyState !== WebSocket.OPEN) {
          initWebSocket()
        }
      }
    })
  } catch (alarmErr) {
    console.warn('[KreoBridge] Alarms registration warning:', alarmErr)
  }
}

// Tab focus safety tracking
if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener((activeInfo) => {
    if (currentActiveTask && currentActiveTask.tabId && currentActiveTask.tabId !== activeInfo.tabId) {
      console.warn(
        `[KreoBridge] ⚠️ Focus changed while task [${currentActiveTask.id}] was running on tab ${currentActiveTask.tabId}. Active is now ${activeInfo.tabId}`
      )
    }
  })
}

// Debugger detachment tracking
if (typeof chrome !== 'undefined' && chrome.debugger && chrome.debugger.onDetach) {
  chrome.debugger.onDetach.addListener((source, reason) => {
    if (source.tabId) {
      attachedDebuggers.delete(source.tabId)
      console.log(`[KreoBridge:Debugger] Detached from tab ${source.tabId}. Reason: ${reason}`)
    }
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// REQUEST DISPATCHER & COMMAND HANDLERS
// ─────────────────────────────────────────────────────────────────────────────
async function handleBridgeRequest(request, sendResponse) {
  const reqId = request?.id || `req_${Date.now()}`
  const type = request?.type

  if (!type) {
    sendResponse({ id: reqId, success: false, verified: false, error: { code: 'INVALID_REQUEST', message: 'Missing type' } })
    return
  }

  currentActiveTask = { id: reqId, tabId: request.tabId, type }

  try {
    let result = null

    switch (type) {
      case 'PING': {
        result = { pong: true, version: '1.0.0', extensionId: chrome.runtime.id }
        sendResponse({ id: reqId, success: true, verified: true, result })
        return
      }

      case 'GET_TABS': {
        const tabs = await chrome.tabs.query({})
        result = tabs.map((t) => ({
          id: t.id,
          windowId: t.windowId,
          url: t.url || '',
          title: t.title || '',
          active: !!t.active,
          audible: !!t.audible,
          status: t.status || 'complete'
        }))
        sendResponse({ id: reqId, success: true, verified: true, result })
        return
      }

      case 'GET_ACTIVE_TAB': {
        const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
        const active = tabs[0] || (await chrome.tabs.query({ active: true }))[0]
        if (!active) {
          sendResponse({ id: reqId, success: false, verified: false, error: { code: 'NO_ACTIVE_TAB', message: 'No active tab found.' } })
          return
        }
        result = {
          id: active.id,
          windowId: active.windowId,
          url: active.url || '',
          title: active.title || '',
          active: true,
          audible: !!active.audible,
          status: active.status || 'complete'
        }
        sendResponse({ id: reqId, success: true, verified: true, result })
        return
      }

      case 'NAVIGATE': {
        const url = request.url
        let tabId = request.tabId
        let createdTab = false
        if (request.newTab === true) {
          const created = await chrome.tabs.create({ url, active: true })
          tabId = created.id
          createdTab = true
        }

        if (!tabId) {
          // Check for existing tab with matching domain or active tab
          const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
          if (activeTabs[0]) {
            tabId = activeTabs[0].id
          } else {
            const newTab = await chrome.tabs.create({ url })
            tabId = newTab.id
            createdTab = true
          }
        }

        // Navigate tab
        if (!createdTab) await chrome.tabs.update(tabId, { url, active: true })
        // Wait for page to finish loading
        await waitForTabComplete(tabId, request.timeoutMs || 25000)

        const finalTab = await chrome.tabs.get(tabId)
        result = {
          tabId,
          url: finalTab.url,
          title: finalTab.title,
          verified: true
        }
        sendResponse({ id: reqId, success: true, verified: true, result })
        return
      }

      case 'GET_PAGE_STATE': {
        const targetTabId = request.tabId || (await getTargetTabId())
        const execResult = await chrome.scripting.executeScript({
          target: injectionTarget(targetTabId, request),
          func: () => {
            const video = document.querySelector('video') || document.querySelector('.html5-main-video')
            const searchResults = []

            // YouTube video titles
            document.querySelectorAll('ytd-video-renderer, ytd-rich-item-renderer').forEach((el, idx) => {
              if (idx > 15) return
              const titleEl = el.querySelector('#video-title') || el.querySelector('a#thumbnail')
              if (titleEl) {
                const title = (titleEl.textContent || titleEl.getAttribute('title') || '').trim()
                const href = titleEl.getAttribute('href') || ''
                if (title && href && href.includes('/watch')) {
                  searchResults.push({
                    index: idx,
                    title,
                    url: href.startsWith('http') ? href : `https://www.youtube.com${href}`
                  })
                }
              }
            })

            // Google search results
            document.querySelectorAll('div.g, div[data-sokoban-container]').forEach((el, idx) => {
              if (idx > 15) return
              const h3 = el.querySelector('h3')
              const a = el.querySelector('a')
              if (h3 && a && a.href) {
                searchResults.push({ index: idx, title: h3.textContent || '', url: a.href })
              }
            })

            // Interactive elements (buttons, links, inputs, tabs, etc.)
            const elements = []
            const rawEls = document.querySelectorAll('button, a, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="searchbox"]')
            for (let i = 0; i < rawEls.length && elements.length < 150; i++) {
              const el = rawEls[i]
              const rect = el.getBoundingClientRect()
              if (rect.width <= 0 || rect.height <= 0) continue
              const style = window.getComputedStyle(el)
              if (style.visibility === 'hidden' || style.display === 'none') continue
              const tag = el.tagName.toLowerCase()
              const role = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'button' ? 'button' : tag === 'input' ? 'textbox' : 'element')
              elements.push({
                id: el.id || `ext_el_${i}`,
                name: el.getAttribute('name') || undefined,
                role,
                tag,
                text: (el.innerText || el.textContent || '').trim().substring(0, 100),
                ariaLabel: el.getAttribute('aria-label') || undefined,
                placeholder: el.getAttribute('placeholder') || undefined,
                value: tag === 'input' && el.type === 'password' ? '[REDACTED]' : el.value || undefined,
                clickable: ['button', 'a'].includes(tag) || ['button', 'link', 'tab', 'menuitem'].includes(role) || el.onclick !== null,
                typeable: ['input', 'textarea'].includes(tag) || role === 'textbox' || role === 'searchbox',
                selectable: tag === 'select' || role === 'combobox',
                visible: true,
                enabled: !el.disabled,
                boundingBox: {
                  x: Math.round(rect.x),
                  y: Math.round(rect.y),
                  width: Math.round(rect.width),
                  height: Math.round(rect.height)
                }
              })
            }

            return {
              url: window.location.href,
              title: document.title,
              domain: window.location.hostname,
              readyState: document.readyState,
              signedInIndicator: window.location.hostname.endsWith('youtube.com') && !!document.querySelector('button#avatar-btn')?.getClientRects().length,
              elements,
              mediaState: video
                ? {
                    isPlaying: !video.paused && !video.ended && video.readyState >= 2,
                    currentTime: Number(video.currentTime.toFixed(2)),
                    duration: Number(video.duration ? video.duration.toFixed(2) : 0),
                    muted: video.muted,
                    volume: video.volume
                  }
                : undefined,
              searchResults
            }
          }
        })

        if (!execResult[0]?.result) throw new Error('PAGE_STATE_UNAVAILABLE')
        result = { ...execResult[0].result, tabId: targetTabId, frameId: execResult[0].frameId, documentId: execResult[0].documentId }
        sendResponse({ id: reqId, success: true, verified: true, result })
        return
      }

      case 'CLICK': {
        const targetTabId = request.tabId || (await getTargetTabId())
        const selector = request.selector
        const text = request.text
        if (!selector && !text && !request.ariaLabel) throw new Error('EXPLICIT_CLICK_QUERY_REQUIRED')

        const execResult = await chrome.scripting.executeScript({
          target: injectionTarget(targetTabId, request),
          func: (sel, targetText, ariaLabel) => {
            const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled
            const candidates = Array.from(document.querySelectorAll(sel || 'a, button, input[type="submit"], [role="button"], #video-title'))
              .filter(visible).filter(el => (!targetText || (el.textContent || el.getAttribute('title') || '').trim().toLowerCase() === targetText.trim().toLowerCase()) && (!ariaLabel || el.getAttribute('aria-label') === ariaLabel))
            if (candidates.length > 1) return { clicked: false, error: 'ELEMENT_AMBIGUOUS' }
            const el = candidates[0]
            if (el) {
              // SECURITY SHIELD: Block interacting with password or credential fields
              const idOrName = (el.id + ' ' + (el.getAttribute('name') || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase()
              if (el.type === 'password' || /password|passwd|reveal.*pass|show.*pass/i.test(idOrName)) {
                return { clicked: false, error: 'SECURITY_BLOCKED: Interaction with password fields is strictly prohibited.' }
              }
              el.scrollIntoView({ behavior: 'smooth', block: 'center' })
              el.click()
              return { clicked: true, verified: false, tag: el.tagName, text: (el.textContent || '').trim().substring(0, 40) }
            }
            return { clicked: false, error: 'ELEMENT_NOT_FOUND' }
          },
          args: [selector || null, text || null, request.ariaLabel || null]
        })

        const clickRes = execResult[0]?.result
        if (clickRes && clickRes.clicked) {
          // Click dispatch is not proof that the application accepted the action.
          sendResponse({ id: reqId, success: true, verified: clickRes.verified === true, result: clickRes })
        } else {
          sendResponse({ id: reqId, success: false, verified: false, error: { code: clickRes?.error?.includes('SECURITY_BLOCKED') ? 'SECURITY_BLOCKED' : clickRes?.error || 'ELEMENT_NOT_FOUND', message: clickRes?.error || 'Target element could not be located on page.' } })
        }
        return
      }

      case 'TYPE': {
        const targetTabId = request.tabId || (await getTargetTabId())
        const selector = request.selector || 'input, textarea'
        const textToType = request.text || request.value || ''

        const execResult = await chrome.scripting.executeScript({
          target: injectionTarget(targetTabId, request),
          func: (sel, text, ariaLabel, placeholder, name) => {
            const candidates = Array.from(document.querySelectorAll(sel)).filter(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled &&
              (!ariaLabel || el.getAttribute('aria-label') === ariaLabel) && (!placeholder || el.getAttribute('placeholder') === placeholder) && (!name || el.getAttribute('name') === name))
            if (candidates.length > 1) return { success: false, error: 'ELEMENT_AMBIGUOUS' }
            const input = candidates[0]
            if (!input) return { success: false, error: 'INPUT_NOT_FOUND' }

            // SECURITY SHIELD: Never touch password or sensitive credential inputs
            const isPassword = input.type === 'password'
            const autocomplete = (input.getAttribute('autocomplete') || '').toLowerCase()
            const idOrName = (input.id + ' ' + (input.getAttribute('name') || '') + ' ' + (input.getAttribute('aria-label') || '')).toLowerCase()
            const isSensitive = isPassword ||
              autocomplete.includes('password') ||
              autocomplete.includes('cc-') ||
              autocomplete.includes('cvc') ||
              /password|passwd|pwd|passcode|secret|token|credential|pin|cvv|cvc|ssn|creditcard|credit-card|cardnumber/i.test(idOrName)

            if (isSensitive) {
              return { success: false, error: 'SECURITY_BLOCKED: Typing into password or sensitive credential fields is strictly prohibited.' }
            }

            input.focus()
            if (!['INPUT', 'TEXTAREA'].includes(input.tagName) || input.readOnly) return { success: false, error: 'INPUT_NOT_EDITABLE' }
            const prototype = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
            const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
            if (!setter) return { success: false, error: 'INPUT_NOT_EDITABLE' }
            setter.call(input, text)
            input.dispatchEvent(new Event('input', { bubbles: true }))
            input.dispatchEvent(new Event('change', { bubbles: true }))
            return { success: true, verified: input.value === text, value: input.value }
          },
          args: [selector, textToType, request.ariaLabel || null, request.placeholder || null, request.name || null]
        })

        const typeRes = execResult[0]?.result
        sendResponse({ id: reqId, success: !!typeRes?.success, verified: typeRes?.verified === true, result: typeRes, error: typeRes?.error ? { code: typeRes.error.includes('SECURITY_BLOCKED') ? 'SECURITY_BLOCKED' : typeRes.error, message: typeRes.error } : undefined })
        return
      }

      case 'SCROLL': {
        const targetTabId = request.tabId || (await getTargetTabId())
        const magnitude = Math.abs(Number(request.amount ?? 500))
        if (!Number.isFinite(magnitude)) throw new Error('INVALID_SCROLL_AMOUNT')
        const amount = request.direction === 'up' ? -magnitude : magnitude

        const scrollResult = await chrome.scripting.executeScript({
          target: { tabId: targetTabId },
          func: (deltaY) => {
            const initialY = window.scrollY
            window.scrollTo(window.scrollX, initialY + deltaY)
            return { initialY, newY: window.scrollY }
          },
          args: [amount]
        })

        const result = scrollResult[0]?.result
        const verified = Number.isFinite(result?.newY) && result.newY !== result.initialY
        sendResponse({ id: reqId, success: verified, verified, result: { ...result, amount } })
        return
      }

      case 'SELECT': {
        const tabId = request.tabId || (await getTargetTabId())
        const results = await chrome.scripting.executeScript({
          target: injectionTarget(tabId, request),
          func: (selector, label, value) => {
            const matches = Array.from(document.querySelectorAll(selector || 'select')).filter(el =>
              el.tagName === 'SELECT' && !el.disabled && el.getClientRects().length > 0 &&
              (!label || el.getAttribute('aria-label') === label))
            if (matches.length !== 1) return { verified: false, error: matches.length ? 'ELEMENT_AMBIGUOUS' : 'ELEMENT_NOT_FOUND' }
            const el = matches[0]
            if (!Array.from(el.options).some(option => option.value === value && !option.disabled)) return { verified: false, error: 'OPTION_NOT_FOUND' }
            el.value = value
            el.dispatchEvent(new Event('input', { bubbles: true }))
            el.dispatchEvent(new Event('change', { bubbles: true }))
            return { verified: el.value === value, value: el.value }
          }, args: [request.selector || null, request.ariaLabel || null, request.value]
        })
        const result = results[0]?.result
        sendResponse({ id: reqId, success: result?.verified === true, verified: result?.verified === true, result })
        return
      }

      case 'PRESS': {
        const tabId = request.tabId || (await getTargetTabId())
        const key = request.key
        if (typeof key !== 'string' || !key || key.length > 32) throw new Error('INVALID_KEY')
        if (chrome.windows?.update && chrome.tabs?.get) {
          const tab = await chrome.tabs.get(tabId)
          await chrome.windows.update(tab.windowId, { focused: true })
          await chrome.tabs.update(tabId, { active: true })
        }
        const owned = !attachedDebuggers.has(tabId)
        if (owned) await chrome.debugger.attach({ tabId }, '1.3')
        try {
          await chrome.debugger.sendCommand({ tabId }, 'Page.bringToFront')
          await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', { type: 'keyDown', key, ...(key.length === 1 ? { text: key } : {}) })
          await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', { type: 'keyUp', key })
          // Wait for renderer processing before detaching the transport.
          await chrome.debugger.sendCommand({ tabId }, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })
        } finally {
          if (owned) await chrome.debugger.detach({ tabId })
        }
        sendResponse({ id: reqId, success: true, verified: false, result: { dispatched: true } })
        return
      }

      case 'GET_FRAMES': {
        const tabId = request.tabId || (await getTargetTabId())
        const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => ({ url: location.href }) })
        sendResponse({ id: reqId, success: true, verified: true, result: frames.map(frame => ({ frameId: frame.frameId, documentId: frame.documentId, url: frame.result.url })) })
        return
      }

      case 'CLOSE_TAB': {
        if (!Number.isInteger(request.tabId) || request.tabId < 1) throw new Error('EXPLICIT_TAB_ID_REQUIRED')
        await chrome.tabs.remove(request.tabId)
        const tabs = await chrome.tabs.query({})
        const verified = !tabs.some(tab => tab.id === request.tabId)
        sendResponse({ id: reqId, success: verified, verified, result: { closed: verified } })
        return
      }

      case 'PLAY_MEDIA': {
        const targetTabId = request.tabId || (await getTargetTabId())

        // 1. Initial play request & check
        const initialRes = await chrome.scripting.executeScript({
          target: { tabId: targetTabId },
          func: () => {
            const video = document.querySelector('video') || document.querySelector('.html5-main-video')
            if (!video) {
              const playBtn = document.querySelector('.ytp-play-button')
              if (playBtn) playBtn.click()
              return { hasVideo: false, buttonClicked: !!playBtn }
            }
            if (video.paused) {
              video.play().catch(() => {
                const playBtn = document.querySelector('.ytp-play-button')
                if (playBtn) playBtn.click()
              })
            }
            return {
              hasVideo: true,
              paused: video.paused,
              currentTime: video.currentTime,
              duration: video.duration,
              title: document.title
            }
          }
        })

        // 2. Wait 800ms and verify playback is active and playhead advanced
        await new Promise((r) => setTimeout(r, 800))

        const verifyRes = await chrome.scripting.executeScript({
          target: { tabId: targetTabId },
          func: (initialTime) => {
            const video = document.querySelector('video') || document.querySelector('.html5-main-video')
            if (!video) return { isPlaying: false, error: 'NO_VIDEO_ELEMENT' }
            const isPlaying = !video.paused && !video.ended && video.readyState >= 2
            const timeAdvanced = video.currentTime > initialTime
            return {
              isPlaying,
              currentTime: Number(video.currentTime.toFixed(2)),
              duration: Number(video.duration ? video.duration.toFixed(2) : 0),
              title: document.title,
              timeAdvanced
            }
          },
          args: [initialRes[0]?.result?.currentTime || 0]
        })

        const playback = verifyRes[0]?.result
        const isVerified = !!(playback && playback.isPlaying && playback.timeAdvanced)

        sendResponse({
          id: reqId,
          success: isVerified,
          verified: isVerified,
          result: playback
        })
        return
      }

      case 'ATTACH_DEBUGGER': {
        const targetTabId = request.tabId || (await getTargetTabId())
        if (!attachedDebuggers.has(targetTabId)) {
          await chrome.debugger.attach({ tabId: targetTabId }, '1.3')
          attachedDebuggers.add(targetTabId)
        }
        sendResponse({ id: reqId, success: true, verified: true, result: { attached: true, tabId: targetTabId } })
        return
      }

      case 'DETACH_DEBUGGER': {
        const targetTabId = request.tabId || (await getTargetTabId())
        if (attachedDebuggers.has(targetTabId)) {
          await chrome.debugger.detach({ tabId: targetTabId })
          attachedDebuggers.delete(targetTabId)
        }
        sendResponse({ id: reqId, success: true, verified: true, result: { detached: true, tabId: targetTabId } })
        return
      }

      case 'SEND_CDP': {
        const targetTabId = request.tabId || (await getTargetTabId())
        if (!attachedDebuggers.has(targetTabId)) {
          await chrome.debugger.attach({ tabId: targetTabId }, '1.3')
          attachedDebuggers.add(targetTabId)
        }
        const cdpResult = await chrome.debugger.sendCommand(
          { tabId: targetTabId },
          request.cdpMethod,
          request.cdpParams || {}
        )
        sendResponse({ id: reqId, success: true, verified: true, result: cdpResult })
        return
      }

      case 'CANCEL': {
        // Clean up debugger if attached
        if (request.tabId && attachedDebuggers.has(request.tabId)) {
          try {
            await chrome.debugger.detach({ tabId: request.tabId })
            attachedDebuggers.delete(request.tabId)
          } catch {}
        }
        currentActiveTask = null
        sendResponse({ id: reqId, success: true, verified: true, result: { cancelled: true } })
        return
      }

      default: {
        sendResponse({
          id: reqId,
          success: false,
          verified: false,
          error: { code: 'UNSUPPORTED_COMMAND', message: `Command type "${type}" is not supported.` }
        })
        return
      }
    }
  } catch (err) {
    console.error(`[KreoBridge] Error executing ${type}:`, err)
    sendResponse({
      id: reqId,
      success: false,
      verified: false,
      error: { code: 'EXECUTION_ERROR', message: err?.message || String(err) }
    })
  } finally {
    currentActiveTask = null
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPER FUNCTIONS
// ─────────────────────────────────────────────────────────────────────────────
async function getTargetTabId() {
  const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (activeTabs[0]?.id) return activeTabs[0].id
  const anyActive = await chrome.tabs.query({ active: true })
  if (anyActive[0]?.id) return anyActive[0].id
  const allTabs = await chrome.tabs.query({})
  if (allTabs[0]?.id) return allTabs[0].id
  throw new Error('No open Chrome tabs found.')
}

function waitForTabComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    let timer = null

    const listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener)
        if (timer) clearTimeout(timer)
        resolve(true)
      }
    }

    timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener)
      reject(new Error('NAVIGATION_TIMEOUT'))
    }, timeoutMs)

    chrome.tabs.onUpdated.addListener(listener)
    // Completion may precede listener registration after tabs.update.
    chrome.tabs.get(tabId).then(tab => {
      if (tab.status === 'complete') listener(tabId, { status: 'complete' })
    }).catch(error => {
      chrome.tabs.onUpdated.removeListener(listener)
      clearTimeout(timer)
      reject(error)
    })
  })
}
function injectionTarget(tabId, request) {
  if (request.documentId) {
    if (typeof request.documentId !== 'string') throw new Error('INVALID_DOCUMENT_ID')
    return { tabId, documentIds: [request.documentId] }
  }
  if (request.frameId !== undefined && request.frameId !== 'main') {
    const frameId = Number(request.frameId)
    if (!Number.isInteger(frameId) || frameId < 0) throw new Error('INVALID_FRAME_ID')
    return { tabId, frameIds: [frameId] }
  }
  return { tabId, frameIds: [0] }
}

