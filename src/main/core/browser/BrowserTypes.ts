/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — BROWSER TYPES & CANONICAL PAGE STATE MODEL
 * ═══════════════════════════════════════════════════════════════════════════════
 * Defines structured representations for:
 *   - Browser Lifecycle states
 *   - Canonical BrowserPageState
 *   - Structured BrowserElement with ARIA & DOM metadata
 *   - 12 Deterministic Browser Intent Categories
 *   - Action & Verification Results
 *
 * @module BrowserTypes
 * @author KREO Neural OS — Phase 9
 */

export enum BrowserLifecycleState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  PAGE_READY = 'PAGE_READY',
  NAVIGATING = 'NAVIGATING',
  INSPECTING = 'INSPECTING',
  ACTING = 'ACTING',
  VERIFYING = 'VERIFYING',
  FAILED = 'FAILED',
  RECONNECTING = 'RECONNECTING'
}

export enum BrowserFailureReason {
  BROWSER_NOT_CONNECTED = 'BROWSER_NOT_CONNECTED',
  PAGE_NOT_READY = 'PAGE_NOT_READY',
  NO_ACCESSIBILITY_TREE = 'NO_ACCESSIBILITY_TREE',
  ELEMENT_NOT_FOUND = 'ELEMENT_NOT_FOUND',
  ELEMENT_AMBIGUOUS = 'ELEMENT_AMBIGUOUS',
  AUTH_REQUIRED = 'AUTH_REQUIRED',
  CAPTCHA = 'CAPTCHA',
  CROSS_ORIGIN_RESTRICTION = 'CROSS_ORIGIN_RESTRICTION',
  CUSTOM_CANVAS = 'CUSTOM_CANVAS',
  IFRAME_UNAVAILABLE = 'IFRAME_UNAVAILABLE',
  FOCUS_LOST = 'FOCUS_LOST',
  SITE_UNSUPPORTED = 'SITE_UNSUPPORTED',
  ACTION_FAILED = 'ACTION_FAILED',
  CANCELLED = 'CANCELLED',
  TIMED_OUT = 'TIMED_OUT'
}

export enum BrowserIntentCategory {
  NAVIGATE = 'NAVIGATE',
  SEARCH = 'SEARCH',
  OPEN_RESULT = 'OPEN_RESULT',
  PLAY_MEDIA = 'PLAY_MEDIA',
  CLICK = 'CLICK',
  TYPE = 'TYPE',
  FORM_FIELD = 'FORM_FIELD',
  SELECT = 'SELECT',
  SCROLL = 'SCROLL',
  FIND = 'FIND',
  MULTI_STEP_WEB_TASK = 'MULTI_STEP_WEB_TASK',
  PAGE_INSPECTION = 'PAGE_INSPECTION',
  UNKNOWN = 'UNKNOWN'
}

export interface BrowserElementBoundingBox {
  x: number
  y: number
  width: number
  height: number
}

export interface BrowserElement {
  id: string
  name?: string
  frameId?: string
  role: string
  tag: string
  text: string
  ariaLabel?: string
  placeholder?: string
  value?: string
  href?: string
  clickable: boolean
  typeable: boolean
  selectable: boolean
  visible: boolean
  enabled: boolean
  boundingBox?: BrowserElementBoundingBox
  parentId?: string
  selector?: string
  generation: number
}

export interface BrowserMediaState {
  isPlaying: boolean
  currentTime: number
  duration: number
  title?: string
  muted?: boolean
  volume?: number
}

export interface BrowserSearchResultItem {
  index: number
  title: string
  url: string
  snippet?: string
  channel?: string
  duration?: string
  isAd?: boolean
}

export interface BrowserFormInfo {
  id: string
  action?: string
  inputs: Array<{
    name: string
    type: string
    value?: string
    placeholder?: string
    ariaLabel?: string
  }>
}

export interface ActiveTabInfo {
  id: string
  title: string
  url: string
  index: number
}

export interface BrowserPageState {
  url: string
  title: string
  domain: string
  pageReady: boolean
  signedInIndicator?: boolean
  activeTab: ActiveTabInfo
  focusedElement?: BrowserElement
  elements: BrowserElement[]
  navigationState: 'idle' | 'navigating' | 'domcontentloaded' | 'complete'
  loadingState: 'loading' | 'loaded' | 'idle' | 'failed'
  mediaState?: BrowserMediaState
  searchResults: BrowserSearchResultItem[]
  forms: BrowserFormInfo[]
  dialogs: string[]
  lastAction?: string
  lastActionResult?: any
  timestamp: number
  generation: number
  confidence: number
}

export interface ElementQuery {
  frameId?: string
  documentId?: string
  role?: string | string[]
  text?: string
  ariaLabel?: string
  placeholder?: string
  tag?: string
  selector?: string
  name?: string
  clickableOnly?: boolean
  typeableOnly?: boolean
  index?: number
}

export interface BrowserActionResult {
  success: boolean
  action: string
  targetSelector?: string
  previousState?: { url?: string; title?: string }
  newState?: { url?: string; title?: string; mediaState?: BrowserMediaState }
  durationMs: number
  verified: boolean
  message: string
  failureReason?: BrowserFailureReason
  data?: any
}

export interface ParsedBrowserIntent {
  category: BrowserIntentCategory
  targetUrl?: string
  domain?: string
  searchQuery?: string
  searchEngine?: 'google' | 'youtube' | 'bing' | 'duckduckgo'
  targetElementText?: string
  targetElementRole?: string
  exactTextToType?: string
  selectOption?: string
  scrollDirection?: 'up' | 'down' | 'top' | 'bottom'
  scrollAmount?: number
  resultIndex?: number
  showOptionsOnly?: boolean
  mediaAction?: 'play' | 'pause' | 'resume' | 'toggle'
  songOrVideoTitle?: string
  artist?: string
  isGenericMusicRequest?: boolean
  steps?: ParsedBrowserIntent[]
  rawQuery: string
  confidence: number
}

export type BrowserMode = 'USER_CHROME' | 'KREO_ISOLATED'

