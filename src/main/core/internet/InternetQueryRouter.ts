/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 10 — UNIVERSAL INTERNET QUERY ROUTER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Sub-millisecond deterministic intent router for current/live Internet facts.
 *
 * Classifies requests into:
 *   - LIVE_DATA (Crypto, Weather, Stock, Exchange rates)
 *   - CURRENT_INFORMATION (Latest news, Software versions)
 *   - WEBSITE_LOOKUP (Official URLs)
 *   - WEB_SEARCH (General web lookup)
 *   - WEB_RESEARCH (Multi-source comparison)
 *
 * @module InternetQueryRouter
 * @author KREO Neural OS — Phase 10
 */

import { InternetCategory, InternetSubCategory } from './InternetTypes'

export interface ParsedInternetQuery {
  category: InternetCategory
  subCategory: InternetSubCategory
  rawQuery: string
  entity?: string
  location?: string
  currencyFrom?: string
  currencyTo?: string
  isTimeSensitive: boolean
  confidence: number
}

export class InternetQueryRouter {
  private static instance: InternetQueryRouter | null = null

  private readonly timeSensitivePatterns: RegExp[] = [
    /\b(now|right\s+now|today|currently|current|latest|live|this\s+week|this\s+month|price\s+now|score\s+now|real-time)\b/i
  ]

  private constructor() {}

  public static getInstance(): InternetQueryRouter {
    if (!InternetQueryRouter.instance) {
      InternetQueryRouter.instance = new InternetQueryRouter()
    }
    return InternetQueryRouter.instance
  }

  /**
   * Deterministically classifies an Internet query without calling an LLM.
   */
  public route(query: string): ParsedInternetQuery | null {
    if (!query || typeof query !== 'string') return null

    const raw = query.trim()
    const lower = raw.toLowerCase()

    const isTimeSensitive = this.timeSensitivePatterns.some((pattern) => pattern.test(lower))

    // 1. WEATHER ("What is the weather in Ahmedabad?", "weather London", "barish hogi")
    const weatherMatch = lower.match(/(?:what(?:'s|\s+is)\s+the\s+)?weather(?:\s+(?:in|at|for))?\s+([a-zA-Z\s]+?)(?:\s+(?:today|now|right\s+now)|\?|\.|$)/i)
      || lower.match(/([a-zA-Z\s]+?)\s+weather(?:\s+(?:today|now)|\?|\.|$)/i)

    if (weatherMatch && !lower.includes('compare')) {
      const location = weatherMatch[1]?.trim() || 'Ahmedabad'
      return {
        category: InternetCategory.LIVE_DATA,
        subCategory: InternetSubCategory.WEATHER,
        rawQuery: raw,
        location,
        isTimeSensitive: true,
        confidence: 0.98
      }
    }

    // 2. CRYPTO ("What is the Bitcoin price?", "ethereum price right now", "btc to usd")
    const cryptoMatch = lower.match(/\b(bitcoin|btc|ethereum|eth|solana|sol|dogecoin|doge|crypto)\b/i)
    if (cryptoMatch && /\b(price|rate|value|cost|worth|kya\s+hai)\b/i.test(lower)) {
      return {
        category: InternetCategory.LIVE_DATA,
        subCategory: InternetSubCategory.CRYPTO,
        rawQuery: raw,
        entity: cryptoMatch[1].toLowerCase(),
        isTimeSensitive: true,
        confidence: 0.98
      }
    }

    // 3. EXCHANGE RATES ("USD to INR rate", "dollar price in inr", "eur to usd")
    const fxMatch = lower.match(/\b([a-z]{3})\s+(?:to|in)\s+([a-z]{3})\b/i)
      || lower.match(/\b(usd|eur|gbp|inr|jpy|cad|aud)\b.+\b(usd|eur|gbp|inr|jpy|cad|aud)\b/i)
      || lower.match(/\b(dollar|rupee|euro|pound)\s+(?:to|rate|in)\s+(?:inr|usd|rupee|dollar)\b/i)

    if (fxMatch && (/\b(rate|exchange|price|value|convert)\b/i.test(lower) || fxMatch[1])) {
      return {
        category: InternetCategory.LIVE_DATA,
        subCategory: InternetSubCategory.EXCHANGE_RATE,
        rawQuery: raw,
        currencyFrom: fxMatch[1] ? fxMatch[1].toUpperCase() : 'USD',
        currencyTo: fxMatch[2] ? fxMatch[2].toUpperCase() : 'INR',
        isTimeSensitive: true,
        confidence: 0.95
      }
    }

    // 4. STOCK / MARKET ("What's the current price of NVIDIA?", "Apple stock price")
    const stockMatch = lower.match(/(?:stock\s+price\s+of|price\s+of|share\s+price\s+of)\s+([a-zA-Z0-9\s]+?)(?:\s+(?:stock|share|now|today)|\?|\.|$)/i)
      || lower.match(/([a-zA-Z0-9\s]+?)\s+(?:stock|share)\s+price/i)

    if (stockMatch && !cryptoMatch) {
      return {
        category: InternetCategory.LIVE_DATA,
        subCategory: InternetSubCategory.STOCK,
        rawQuery: raw,
        entity: stockMatch[1].trim(),
        isTimeSensitive: true,
        confidence: 0.94
      }
    }

    // 5. SOFTWARE VERSION ("What is Node.js current version?", "latest python version", "react version")
    const versionMatch = lower.match(/(?:current|latest)?\s*([a-zA-Z0-9_.\-]+?)\s+(?:current\s+|latest\s+)?version/i)
      || lower.match(/version\s+of\s+([a-zA-Z0-9_.\-]+)/i)

    if (versionMatch) {
      const sw = versionMatch[1].trim()
      if (['node', 'nodejs', 'node.js', 'python', 'react', 'typescript', 'vite', 'electron'].includes(sw.toLowerCase())) {
        return {
          category: InternetCategory.CURRENT_INFORMATION,
          subCategory: InternetSubCategory.SOFTWARE_VERSION,
          rawQuery: raw,
          entity: sw,
          isTimeSensitive: true,
          confidence: 0.97
        }
      }
    }

    // 6. NEWS ("Latest OpenAI news", "breaking news", "tech news today")
    if (/\b(news|headlines|updates|happened\s+today)\b/i.test(lower)) {
      const entityMatch = lower.match(/(?:latest|today(?:'s)?)\s+([a-zA-Z0-9\s]+?)\s+news/i)
        || lower.match(/news\s+(?:about|on|for)\s+([a-zA-Z0-9\s]+)/i)

      return {
        category: InternetCategory.CURRENT_INFORMATION,
        subCategory: InternetSubCategory.NEWS,
        rawQuery: raw,
        entity: entityMatch ? entityMatch[1].trim() : 'general',
        isTimeSensitive: true,
        confidence: 0.92
      }
    }

    // 7. WEBSITE LOOKUP ("Find the official NVIDIA website", "official url of X")
    if (/\b(official\s+website|official\s+site|official\s+url|website\s+of)\b/i.test(lower)) {
      const siteMatch = lower.match(/(?:official\s+(?:website|site)\s+(?:of|for)|website\s+of)\s+([a-zA-Z0-9\s]+)/i)
        || lower.match(/find\s+(?:the\s+)?(?:official\s+)?([a-zA-Z0-9\s]+?)\s+website/i)

      return {
        category: InternetCategory.WEBSITE_LOOKUP,
        subCategory: InternetSubCategory.WEBSITE_LOOKUP,
        rawQuery: raw,
        entity: siteMatch ? siteMatch[1].trim() : undefined,
        isTimeSensitive: false,
        confidence: 0.95
      }
    }

    // 8. RESEARCH ("Compare current RTX laptop specifications", "compare X and Y")
    if (/\b(compare|in-depth\s+research|detailed\s+comparison)\b/i.test(lower)) {
      return {
        category: InternetCategory.WEB_RESEARCH,
        subCategory: InternetSubCategory.RESEARCH,
        rawQuery: raw,
        isTimeSensitive,
        confidence: 0.90
      }
    }

    // 9. GENERAL WEB SEARCH ("Search Google for X", "Search for Y")
    const searchMatch = lower.match(/^search(?:\s+google)?(?:\s+for)?\s+(.+)$/i)
    if (searchMatch) {
      return {
        category: InternetCategory.WEB_SEARCH,
        subCategory: InternetSubCategory.SEARCH,
        rawQuery: raw,
        entity: searchMatch[1].trim(),
        isTimeSensitive,
        confidence: 0.95
      }
    }

    return null
  }
}

export const internetQueryRouter = InternetQueryRouter.getInstance()
export default internetQueryRouter
