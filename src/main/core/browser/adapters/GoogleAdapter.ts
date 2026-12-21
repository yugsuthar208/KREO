/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — GOOGLE SPECIALIZED ADAPTER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Specialized adapter for Google search operations:
 *   1. Search and display options (SEARCH_ONLY)
 *      - "Search on Google and show me the options"
 *      - "Search for best laptops 2026 on Google"
 *      - Stops at search results, extracts candidate links and snippets.
 *
 *   2. Search and open first result (SEARCH + OPEN_RESULT)
 *      - "Search Google for OpenAI and open the first result"
 *      - "Search for Node.js docs on Google and open the first link"
 *      - Executes search, selects first valid result, navigates and verifies.
 *
 * @module GoogleAdapter
 * @author KREO Neural OS — Phase 9
 */

import axios from 'axios'
import { browserActionEngine } from '../BrowserActionEngine'
import { BrowserActionResult, BrowserFailureReason, BrowserSearchResultItem } from '../BrowserTypes'

export interface GoogleSearchOptions {
  query: string
  showOptionsOnly?: boolean
  openFirstResult?: boolean
  resultIndex?: number // 0-based, default 0
}

export class GoogleAdapter {
  private static instance: GoogleAdapter | null = null

  private constructor() {}

  public static getInstance(): GoogleAdapter {
    if (!GoogleAdapter.instance) {
      GoogleAdapter.instance = new GoogleAdapter()
    }
    return GoogleAdapter.instance
  }

  /**
   * Cleans natural language phrasing from Google search queries.
   */
  public cleanSearchQuery(rawQuery: string): string {
    let cleaned = rawQuery
      // Remove leading trigger phrases
      .replace(/^(?:please\s+)?(?:can\s+you\s+)?(?:search\s+(?:on\s+|for\s+)?google|google\s+search|google|search\s+for|search)\s+(?:about\s+|for\s+)?/i, '')
      // Remove trailing search engine designations
      .replace(/\s+(?:on|in|using)\s+google\b/gi, '')
      // Remove "and show me (the) options / results"
      .replace(/\s+and\s+(?:show|give|list)\s+(?:me\s+)?(?:the\s+)?(?:options|results|links|choices)\b/gi, '')
      // Remove "and open (the) first result / link"
      .replace(/\s+and\s+(?:open|click|go\s+to)\s+(?:the\s+)?(?:first|1st|top)\s+(?:result|link|website|page|option)\b/gi, '')
      // Remove "and open it"
      .replace(/\s+and\s+(?:open|click)\s+it\b/gi, '')
      .trim()

    return cleaned || rawQuery.trim()
  }

  /**
   * Executes Google search and either formats options or opens the first candidate result.
   */
  public async execute(options: GoogleSearchOptions): Promise<BrowserActionResult> {
    const startTime = Date.now()
    const cleanedQuery = this.cleanSearchQuery(options.query)

    console.log(`[GOOGLE] SEARCH_REQUEST: Query: "${cleanedQuery}" (optionsOnly: ${options.showOptionsOnly}, openFirst: ${options.openFirstResult})`)

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 1: NAVIGATE TO GOOGLE SEARCH
    // ─────────────────────────────────────────────────────────────────────────
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(cleanedQuery)}`
    console.log(`[GOOGLE] SEARCH_NAVIGATE: ${searchUrl}`)
    const navResult = await browserActionEngine.navigate(searchUrl, 'google.com')

    if (!navResult.success || !navResult.verified) {
      return {
        success: false,
        action: 'google_search',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Failed to load Google search: ${navResult.message}`,
        failureReason: navResult.failureReason || BrowserFailureReason.ACTION_FAILED
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 2: EXTRACT CANDIDATE RESULTS
    // ─────────────────────────────────────────────────────────────────────────
    await new Promise((r) => setTimeout(r, 600))
    let state = await browserActionEngine.getState(true)

    let results = state.searchResults || []
    if (results.length === 0) {
      // Retry once after brief pause
      await new Promise((r) => setTimeout(r, 1000))
      state = await browserActionEngine.getState(true)
      results = state.searchResults || []
    }

    console.log(`[GOOGLE] RESULTS_FOUND: ${results.length} search results identified.`)

    // Fallback search extraction if state did not grab results via DOM selector
    if (results.length === 0) {
      const page = browserActionEngine.getActivePage()
      if (page) {
        try {
          const fallbackResults: BrowserSearchResultItem[] = await page.evaluate(() => {
            const items: BrowserSearchResultItem[] = []
            const h3Elements = Array.from(document.querySelectorAll('h3'))
            let idx = 0
            for (const h3 of h3Elements) {
              const a = h3.closest('a')
              if (a && a.href && !a.href.startsWith('https://www.google.com/search')) {
                items.push({
                  index: idx++,
                  title: h3.textContent?.trim() || '',
                  url: a.href,
                  snippet: h3.closest('div[jscontroller], div.g')?.querySelector('.VwiC3b, span')?.textContent?.trim()
                })
              }
              if (items.length >= 8) break
            }
            return items
          })
          if (fallbackResults.length > 0) {
            results = fallbackResults
            console.log(`[GOOGLE] RESULTS_FALLBACK_EXTRACTED: ${results.length} items`)
          }
        } catch (evalErr: any) {
          console.warn('[GOOGLE] Fallback evaluation error:', evalErr?.message)
        }
      }
    }

    // Step 2B: Direct Candidate Resolution fallback if DOM query returned 0 results
    if (results.length === 0) {
      try {
        const ddgRes = await axios.get(
          `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanedQuery)}&format=json&no_html=1&skip_disambig=1`,
          { timeout: 3500 }
        )
        const firstUrl = ddgRes.data?.Results?.[0]?.FirstURL || ddgRes.data?.AbstractURL
        const title = ddgRes.data?.Heading || ddgRes.data?.Results?.[0]?.Text || cleanedQuery
        if (firstUrl) {
          results.push({
            index: 0,
            title,
            url: firstUrl,
            snippet: ddgRes.data?.AbstractText || `Official website for ${cleanedQuery}`
          })
          console.log(`[GOOGLE] RESULTS_DIRECT_RESOLVED: "${title}" -> ${firstUrl}`)
        }
      } catch (ddgErr: any) {
        console.warn('[GOOGLE] Direct candidate resolution error:', ddgErr?.message)
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 3A: SHOW OPTIONS ONLY
    // ─────────────────────────────────────────────────────────────────────────
    if (options.showOptionsOnly || !options.openFirstResult) {
      if (results.length === 0) {
        return {
          success: false,
          action: 'google_search_options',
          durationMs: Date.now() - startTime,
          verified: false,
          message: 'No search options could be verified.',
          failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND,
          data: {
            query: cleanedQuery,
            results: [],
            url: navResult.newState?.url || searchUrl || state.url
          }
        }
      }

      const formattedResults = results.slice(0, 5).map((r, i) => {
        return `${i + 1}. **${r.title}**\n   ${r.snippet ? r.snippet + '\n   ' : ''}${r.url}`
      }).join('\n\n')

      return {
        success: true,
        action: 'google_search_options',
        durationMs: Date.now() - startTime,
        verified: true,
        message: `Found ${results.length} search results for "${cleanedQuery}":\n\n${formattedResults}`,
        data: {
          query: cleanedQuery,
          results: results.slice(0, 5),
          url: navResult.newState?.url || searchUrl || state.url
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 3B: OPEN FIRST RESULT (OR SPECIFIED INDEX)
    // ─────────────────────────────────────────────────────────────────────────
    const targetIdx = options.resultIndex ?? 0
    const targetResult = results[targetIdx]

    if (!targetResult) {
      // Fallback: active Google search page is opened and displayed
      return {
        success: false,
        action: 'google_open_result',
        durationMs: Date.now() - startTime,
        verified: false,
        message: 'The requested search result was not found.',
        failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND,
        data: {
          query: cleanedQuery,
          destinationUrl: searchUrl
        }
      }
    }

    console.log(`[GOOGLE] OPENING_RESULT: [${targetIdx}] "${targetResult.title}" -> ${targetResult.url}`)
    const openResult = await browserActionEngine.navigate(targetResult.url)

    return {
      success: openResult.success,
      action: 'google_open_result',
      durationMs: Date.now() - startTime,
      verified: openResult.verified,
      message: openResult.success
        ? `Opened top result for "${cleanedQuery}": ${targetResult.title} (${targetResult.url})`
        : `Found result "${targetResult.title}" but failed to navigate: ${openResult.message}`,
      failureReason: openResult.failureReason,
      data: {
        query: cleanedQuery,
        openedResult: targetResult,
        destinationUrl: openResult.newState?.url
      }
    }
  }
}

export const googleAdapter = GoogleAdapter.getInstance()
