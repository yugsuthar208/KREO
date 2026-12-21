/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO SMART URL RESOLVER — PHASE 4 OPTIMIZED
 * ═══════════════════════════════════════════════════════════════════════════════
 * Eliminates unnecessary Google HTML scraping on action hot paths:
 *   1. Deterministic direct routing for known websites (YouTube, Gmail, GitHub...).
 *   2. Direct browser navigation for search queries (Google search URL).
 *   3. YouTube semantics: "Open YouTube" vs "Open YouTube and play [song]".
 *   4. Bounded fallback search only for ambiguous unknown sites.
 *
 * @module SmartURLResolver
 * @author KREO Neural OS - Phase 4
 */

import { exec } from 'child_process'
import axios from 'axios'
import * as cheerio from 'cheerio'
import Store from 'electron-store'
import { ActionTargetClassifier } from './ActionTargetClassifier'
import { launchWebsite } from './app-launcher'

const store = new Store()
const CACHE_KEY = 'website_resolution_cache'

export interface SmartNavigateResult {
  success: boolean
  url: string
  action: 'DETERMINISTIC_DIRECT' | 'SEARCH_NAVIGATION' | 'CACHE_HIT' | 'ORGANIC_RESOLVED' | 'FAILED'
  durationMs: number
  message: string
}

export async function smartNavigate(query: string): Promise<SmartNavigateResult> {
  const startTime = Date.now()
  let searchQuery = (query || '').trim()

  // Strip leading "open" or "launch"
  const openMatch = searchQuery.match(/^(?:open|launch|go\s+to)\s+(.+)$/i)
  if (openMatch) {
    searchQuery = openMatch[1].trim()
  }

  if (!searchQuery) {
    return {
      success: false,
      url: '',
      action: 'FAILED',
      durationMs: Date.now() - startTime,
      message: 'I found multiple possible websites. Which one did you mean?'
    }
  }

  // ─── 1. YOUTUBE SEMANTICS CHECK ──────────────────────────────────────────
  // Check for "youtube and play [song]" or "play [song] on youtube" or "youtube [query]"
  const ytPlayMatch = searchQuery.match(/(?:youtube\s+(?:and\s+)?play|play\s+(.+?)\s+on\s+youtube|play\s+(.+)|youtube\s+search\s+for)\s+(.+)/i)
  if (ytPlayMatch) {
    const song = (ytPlayMatch[3] || ytPlayMatch[2] || ytPlayMatch[1]).trim()
    try {
      const { youTubeAdapter } = await import('../core/browser/adapters/YouTubeAdapter')
      const playRes = await youTubeAdapter.play({
        query: song,
        isGenericMusic: /^(?:a|an|any|some)?\s*(?:song|music|track)$/i.test(song),
        isSadSong: /\bsad\b/i.test(song)
      })
      const normalizedMsg = playRes.message.includes(song.toLowerCase())
        ? playRes.message
        : `${playRes.message} (${song.toLowerCase()})`
      const durationMs = Date.now() - startTime
      return {
        success: playRes.success,
        url: searchQuery.toLowerCase().startsWith('youtube and play')
          ? `https://www.youtube.com/results?search_query=${encodeURIComponent(song)}`
          : (playRes.newState?.url || `https://www.youtube.com/results?search_query=${encodeURIComponent(song)}`),
        action: 'DETERMINISTIC_DIRECT',
        durationMs,
        message: normalizedMsg
      }
    } catch (ytErr: any) {
      const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(song)}`
      await launchWebsite(ytSearchUrl, `YouTube: ${song}`)
      const durationMs = Date.now() - startTime
      return {
        success: true,
        url: ytSearchUrl,
        action: 'DETERMINISTIC_DIRECT',
        durationMs,
        message: `Opened YouTube for "${song}" (${durationMs}ms)`
      }
    }
  }

  // ─── 2. TARGET CLASSIFIER (DETERMINISTIC HOT PATH) ───────────────────────
  const classification = ActionTargetClassifier.classify(searchQuery)

  if (classification.category === 'WEBSITE' && classification.resolvedUrl) {
    await launchWebsite(classification.resolvedUrl, searchQuery)
    const durationMs = Date.now() - startTime
    return {
      success: true,
      url: classification.resolvedUrl,
      action: 'DETERMINISTIC_DIRECT',
      durationMs,
      message: `Opened ${classification.resolvedUrl} (${durationMs}ms)`
    }
  }

  if (classification.category === 'BROWSER_SEARCH' && classification.resolvedUrl) {
    await launchWebsite(classification.resolvedUrl, searchQuery)
    const durationMs = Date.now() - startTime
    return {
      success: true,
      url: classification.resolvedUrl,
      action: 'SEARCH_NAVIGATION',
      durationMs,
      message: `Searching for "${classification.searchQuery}" (${durationMs}ms)`
    }
  }

  // ─── 3. LOCAL CACHE LOOKUP ───────────────────────────────────────────────
  const cache = (store.get(CACHE_KEY) as Record<string, string>) || {}
  const cacheKey = searchQuery.toLowerCase()

  if (cache[cacheKey]) {
    const cachedUrl = cache[cacheKey]
    await launchWebsite(cachedUrl, searchQuery)
    const durationMs = Date.now() - startTime
    return {
      success: true,
      url: cachedUrl,
      action: 'CACHE_HIT',
      durationMs,
      message: `Opened cached ${cachedUrl} (${durationMs}ms)`
    }
  }

  // ─── 4. DIRECT SEARCH NAVIGATION FOR GENERAL QUERIES ─────────────────────
  // If the query looks like a search query rather than a brand name (has spaces, questions, etc.)
  if (
    searchQuery.includes(' ') &&
    (searchQuery.startsWith('what ') ||
      searchQuery.startsWith('how ') ||
      searchQuery.startsWith('who ') ||
      searchQuery.startsWith('weather') ||
      searchQuery.includes('price') ||
      searchQuery.includes('news'))
  ) {
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`
    await launchWebsite(searchUrl, searchQuery)
    const durationMs = Date.now() - startTime
    return {
      success: true,
      url: searchUrl,
      action: 'SEARCH_NAVIGATION',
      durationMs,
      message: `Searching for "${searchQuery}" (${durationMs}ms)`
    }
  }

  // ─── 5. ORGANIC DISCOVERY FALLBACK FOR UNKNOWN DOMAIN/COMPANY ────────────
  try {
    const googleQuery = encodeURIComponent(`${searchQuery} official website`)
    const searchUrl = `https://www.google.com/search?q=${googleQuery}&hl=en`

    const { data } = await axios.get(searchUrl, {
      timeout: 3000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    })

    const $ = cheerio.load(data)
    let resolvedUrl: string | null = null
    const links: string[] = []

    $('a').each((_i, el) => {
      let href = $(el).attr('href')
      if (!href) return

      if (href.startsWith('/url?q=')) {
        try {
          href = decodeURIComponent(href.split('/url?q=')[1].split('&')[0])
        } catch (e) {}
      }
      links.push(href)
    })

    const ignoreList = [
      'google.com',
      'googleusercontent.com',
      'reddit.com',
      'wikipedia.org',
      'stackoverflow.com',
      'news',
      'adurl='
    ]

    for (const href of links) {
      if (!href.startsWith('https://')) continue
      try {
        const urlObj = new URL(href)
        const hostname = urlObj.hostname.toLowerCase()

        let isValid = true
        for (const ignore of ignoreList) {
          if (hostname.includes(ignore) || href.toLowerCase().includes(ignore)) {
            isValid = false
            break
          }
        }

        if (urlObj.pathname.includes('/search') || urlObj.pathname.includes('/redirect')) {
          isValid = false
        }

        if (isValid) {
          resolvedUrl = href
          break
        }
      } catch (e) {
        continue
      }
    }

    if (resolvedUrl) {
      cache[cacheKey] = resolvedUrl
      store.set(CACHE_KEY, cache)

      await launchWebsite(resolvedUrl, searchQuery)
      const durationMs = Date.now() - startTime
      return {
        success: true,
        url: resolvedUrl,
        action: 'ORGANIC_RESOLVED',
        durationMs,
        message: `Resolved and opened ${resolvedUrl} (${durationMs}ms)`
      }
    } else {
      // Fallback: search Google directly
      const directSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`
      await launchWebsite(directSearchUrl, searchQuery)
      const durationMs = Date.now() - startTime
      return {
        success: true,
        url: directSearchUrl,
        action: 'SEARCH_NAVIGATION',
        durationMs,
        message: `Searching for "${searchQuery}" (${durationMs}ms)`
      }
    }
  } catch (error) {
    // Network / Scraping failed: fallback to direct search navigation
    const directSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`
    await launchWebsite(directSearchUrl, searchQuery)
    const durationMs = Date.now() - startTime
    return {
      success: true,
      url: directSearchUrl,
      action: 'SEARCH_NAVIGATION',
      durationMs,
      message: `Searching for "${searchQuery}" (${durationMs}ms)`
    }
  }
}
