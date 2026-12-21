/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 10 — UNIVERSAL INTERNET DATA INTELLIGENCE TYPES
 * ═══════════════════════════════════════════════════════════════════════════════
 * Domain types for time-sensitive, fresh Internet facts:
 *   - Weather, Crypto, Stock, Exchange Rates, News, Software Versions, Web Search
 *
 * Enforces:
 *   - Provenance metadata (source, provider, retrievedAt, expiresAt, ageMs)
 *   - Freshness & verification flags
 *   - Circuit breaker health states
 *
 * @module InternetTypes
 * @author KREO Neural OS — Phase 10
 */

export enum InternetCategory {
  LIVE_DATA = 'LIVE_DATA',
  CURRENT_INFORMATION = 'CURRENT_INFORMATION',
  WEB_SEARCH = 'WEB_SEARCH',
  WEB_RESEARCH = 'WEB_RESEARCH',
  STRUCTURED_DATA = 'STRUCTURED_DATA',
  WEBSITE_LOOKUP = 'WEBSITE_LOOKUP',
  STATIC_INFORMATION = 'STATIC_INFORMATION',
  CONVERSATIONAL = 'CONVERSATIONAL'
}

export enum InternetSubCategory {
  WEATHER = 'WEATHER',
  CRYPTO = 'CRYPTO',
  STOCK = 'STOCK',
  EXCHANGE_RATE = 'EXCHANGE_RATE',
  NEWS = 'NEWS',
  SOFTWARE_VERSION = 'SOFTWARE_VERSION',
  WEBSITE_LOOKUP = 'WEBSITE_LOOKUP',
  SEARCH = 'SEARCH',
  RESEARCH = 'RESEARCH',
  UNKNOWN = 'UNKNOWN'
}

export enum InternetDataStatus {
  SUCCESS = 'SUCCESS',
  PARTIAL = 'PARTIAL',
  STALE = 'STALE',
  DATA_UNAVAILABLE = 'DATA_UNAVAILABLE',
  RATE_LIMITED = 'RATE_LIMITED',
  TIMEOUT = 'TIMEOUT',
  SOURCE_CONFLICT = 'SOURCE_CONFLICT',
  PROVIDER_ERROR = 'PROVIDER_ERROR'
}

export interface InternetMetadata {
  queryKey: string
  category: InternetCategory
  subCategory: InternetSubCategory
  source: string
  provider: string
  retrievedAt: number
  expiresAt: number
  ageMs: number
  isFresh: boolean
  verified: boolean
}

export interface InternetActionResult<T = any> {
  handled: boolean
  success: boolean
  category: InternetCategory
  subCategory: InternetSubCategory
  query: string
  data?: T
  summary: string
  status: InternetDataStatus
  metadata: InternetMetadata
  fallbackUsed: boolean
  sourcesConsulted: string[]
  conflictDetected?: boolean
  error?: string
  latencyMs: number
}
