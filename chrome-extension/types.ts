/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO CHROME EXTENSION BRIDGE — PROTOCOL TYPES
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export type BridgeCommandType =
  | 'PING'
  | 'GET_TABS'
  | 'GET_ACTIVE_TAB'
  | 'GET_PAGE_STATE'
  | 'NAVIGATE'
  | 'CLICK'
  | 'TYPE'
  | 'SELECT'
  | 'SCROLL'
  | 'EXECUTE_JS'
  | 'FIND_ELEMENT'
  | 'SEARCH'
  | 'OPEN_RESULT'
  | 'PLAY_MEDIA'
  | 'WAIT_FOR'
  | 'VERIFY'
  | 'ATTACH_DEBUGGER'
  | 'DETACH_DEBUGGER'
  | 'SEND_CDP'
  | 'CANCEL'

export interface BridgeRequest {
  id: string
  type: BridgeCommandType
  tabId?: number
  url?: string
  query?: string
  selector?: string
  text?: string
  value?: string
  direction?: 'up' | 'down' | 'top' | 'bottom'
  amount?: number
  script?: string
  cdpMethod?: string
  cdpParams?: any
  timeoutMs?: number
  options?: any
}

export interface BridgeError {
  code: string
  message: string
  details?: any
}

export interface BridgeResponse {
  id: string
  success: boolean
  verified: boolean
  result?: any
  error?: BridgeError
}

export interface ChromeTabInfo {
  id: number
  windowId: number
  url: string
  title: string
  active: boolean
  audible: boolean
  status: string
}
