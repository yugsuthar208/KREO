/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — BROWSER INTENT PARSER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Ultra-fast (< 5ms) deterministic natural-language classifier for browser
 * interactions across 12 canonical intent categories:
 *
 *   1. PLAY_MEDIA: "play Believer on YouTube", "play a sad song", "play any music"
 *   2. SEARCH: "search Google for X", "search for laptops and show options"
 *   3. OPEN_RESULT: "search X and open first result", "click second link"
 *   4. NAVIGATE: "open github.com", "go to wikipedia.org", "open twitter"
 *   5. CLICK: "click on sign in", "click submit", "tap on search"
 *   6. TYPE: "type 'hello world' in the search box", "enter email in username input"
 *   7. SELECT: "select Dark Mode from dropdown", "choose United States"
 *   8. SCROLL: "scroll down", "scroll to bottom", "scroll up 500px"
 *   9. FIND: "find pricing", "find contact us on this page"
 *  10. FORM_FIELD: "fill the form", "clear the search field"
 *  11. PAGE_INSPECTION: "what's on this page", "read the page title", "inspect browser"
 *  12. MULTI_STEP_WEB_TASK: "open github and search for langchain and click star"
 *
 * @module BrowserIntentParser
 * @author KREO Neural OS — Phase 9
 */

import { BrowserIntentCategory, ParsedBrowserIntent } from './BrowserTypes'

export class BrowserIntentParser {
  private static instance: BrowserIntentParser | null = null

  private constructor() {}

  public static getInstance(): BrowserIntentParser {
    if (!BrowserIntentParser.instance) {
      BrowserIntentParser.instance = new BrowserIntentParser()
    }
    return BrowserIntentParser.instance
  }

  /**
   * Deterministically parses a natural language query into a structured ParsedBrowserIntent.
   */
  public parse(query: string): ParsedBrowserIntent {
    const raw = (query || '').trim()
    const lower = raw.toLowerCase()

    // ─────────────────────────────────────────────────────────────────────────
    // 1. MEDIA PLAYBACK INTENT (YOUTUBE / SPOTIFY / SONGS)
    // ─────────────────────────────────────────────────────────────────────────
    // e.g. "play Believer", "play a sad song", "play any song on YouTube", "pause the video"
    const playMediaIntent = this.parsePlayMedia(raw, lower)
    if (playMediaIntent) return playMediaIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 2. SEARCH & OPEN RESULT / SEARCH & SHOW OPTIONS
    // ─────────────────────────────────────────────────────────────────────────
    const searchIntent = this.parseSearch(raw, lower)
    if (searchIntent) return searchIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 3. NAVIGATION (URL or Known Site)
    // ─────────────────────────────────────────────────────────────────────────
    const navIntent = this.parseNavigate(raw, lower)
    if (navIntent) return navIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 4. SCROLLING
    // ─────────────────────────────────────────────────────────────────────────
    const scrollIntent = this.parseScroll(raw, lower)
    if (scrollIntent) return scrollIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 5. CLICKING
    // ─────────────────────────────────────────────────────────────────────────
    const clickIntent = this.parseClick(raw, lower)
    if (clickIntent) return clickIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 6. TYPING / FORM INPUT
    // ─────────────────────────────────────────────────────────────────────────
    const typeIntent = this.parseType(raw, lower)
    if (typeIntent) return typeIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 7. SELECTION (DROPDOWN)
    // ─────────────────────────────────────────────────────────────────────────
    const selectIntent = this.parseSelect(raw, lower)
    if (selectIntent) return selectIntent

    // ─────────────────────────────────────────────────────────────────────────
    // 8. PAGE INSPECTION / FIND
    // ─────────────────────────────────────────────────────────────────────────
    const inspectIntent = this.parseInspection(raw, lower)
    if (inspectIntent) return inspectIntent

    // ─────────────────────────────────────────────────────────────────────────
    // DEFAULT UNKNOWN
    // ─────────────────────────────────────────────────────────────────────────
    return {
      category: BrowserIntentCategory.UNKNOWN,
      rawQuery: raw,
      confidence: 0.1
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // PRIVATE PARSER HELPERS
  // ───────────────────────────────────────────────────────────────────────────

  private parsePlayMedia(raw: string, lower: string): ParsedBrowserIntent | null {
    // Media controls (pause/resume)
    if (/^(?:pause|stop|halt)\s+(?:the\s+)?(?:video|audio|music|song|playback|youtube)\b/i.test(lower)) {
      return {
        category: BrowserIntentCategory.PLAY_MEDIA,
        mediaAction: 'pause',
        rawQuery: raw,
        confidence: 0.98
      }
    }
    if (/^(?:resume|continue|unpause)\s+(?:the\s+)?(?:video|audio|music|song|playback|youtube)\b/i.test(lower)) {
      return {
        category: BrowserIntentCategory.PLAY_MEDIA,
        mediaAction: 'resume',
        rawQuery: raw,
        confidence: 0.98
      }
    }

    // Play commands: "play ...", "start playing ...", "chalao ...", "bajao ...", "प्ले ..."
    const playMatch = lower.match(/^(?:please\s+)?(?:can\s+you\s+)?(?:play|start\s+playing|bajao|chalao|sunao|प्ले|चलाओ|बजाओ|सुनाओ)\s+(.+)$/i)
    const isYouTubeExplicit = /(?:on\s+youtube|in\s+youtube|youtube\s+pe|youtube\s+par|ऑन\s+youtube|यूट्यूब|youtube)/i.test(lower)

    if (playMatch || (isYouTubeExplicit && /(?:song|video|music|track|सॉन्ग|गाना|म्यूजिक|गीत)/i.test(lower))) {
      let subject = playMatch ? playMatch[1] : raw
      subject = subject
        .replace(/(?:on\s+youtube|in\s+youtube|youtube\s+pe|youtube\s+par|ऑन\s+youtube|यूट्यूब|youtube)/gi, '')
        .trim()

      const isSadSong = /(?:sad|सैड|दर्द)/i.test(subject)
      const isGeneric = /^(?:a|an|any|some|एनी)?\s*(?:song|music|track|tune|video|hit\s+song|relaxing\s+music|chill\s+music|सॉन्ग|गाना|म्यूजिक|गीत)$/i.test(subject) || !subject

      let songTitle: string | undefined = undefined
      let artist: string | undefined = undefined

      if (!isGeneric && !isSadSong) {
        // Check for "by [artist]" pattern: e.g. "Believer by Imagine Dragons"
        const byMatch = subject.match(/^(.+?)\s+by\s+(.+)$/i)
        if (byMatch) {
          songTitle = byMatch[1].trim()
          artist = byMatch[2].trim()
        } else {
          songTitle = subject
        }
      }

      return {
        category: BrowserIntentCategory.PLAY_MEDIA,
        searchEngine: 'youtube',
        mediaAction: 'play',
        searchQuery: subject,
        songOrVideoTitle: songTitle,
        artist,
        isGenericMusicRequest: isGeneric || isSadSong,
        rawQuery: raw,
        confidence: isYouTubeExplicit ? 0.99 : 0.95
      }
    }

    return null
  }

  private parseSearch(raw: string, lower: string): ParsedBrowserIntent | null {
    // Patterns for search:
    // "search google for X and open the first result"
    // "search for X on google and show me the options"
    // "google X"
    // "search for X"

    const isSearchEngine = /\b(?:google|bing|duckduckgo|yahoo)\b/i.test(lower)
    const isOpenFirstResult = /\b(?:open|click|go\s+to)\s+(?:the\s+)?(?:first|1st|top)\s+(?:result|link|website|page|option)\b/i.test(lower)
    const isShowOptions = /\b(?:show|give|list)\s+(?:me\s+)?(?:the\s+)?(?:options|results|links|choices)\b/i.test(lower)

    let engine: 'google' | 'youtube' | 'bing' | 'duckduckgo' = 'google'
    if (/\byoutube\b/i.test(lower)) engine = 'youtube'
    else if (/\bbing\b/i.test(lower)) engine = 'bing'
    else if (/\bduckduckgo\b/i.test(lower)) engine = 'duckduckgo'

    // Direct "search for X" or "search on google for X"
    const searchMatch = lower.match(/^(?:please\s+)?(?:can\s+you\s+)?(?:search\s+(?:on\s+|in\s+)?(?:google|bing|duckduckgo)?\s*(?:for|about)?|google)\s+(.+)$/i)

    if (searchMatch || (isSearchEngine && /\bsearch\b/i.test(lower))) {
      let querySubject = searchMatch ? searchMatch[1] : lower
      querySubject = querySubject
        .replace(/\b(?:on\s+google|in\s+google|google\s+pe)\b/gi, '')
        .replace(/\band\s+(?:show|give|list)\s+(?:me\s+)?(?:the\s+)?(?:options|results|links)\b/gi, '')
        .replace(/\band\s+(?:open|click|go\s+to)\s+(?:the\s+)?(?:first|1st|top)\s+(?:result|link|website|page)\b/gi, '')
        .trim()

      if (isOpenFirstResult) {
        return {
          category: BrowserIntentCategory.OPEN_RESULT,
          searchEngine: engine,
          searchQuery: querySubject,
          resultIndex: 0,
          rawQuery: raw,
          confidence: 0.95
        }
      }

      return {
        category: BrowserIntentCategory.SEARCH,
        searchEngine: engine,
        searchQuery: querySubject,
        showOptionsOnly: isShowOptions,
        rawQuery: raw,
        confidence: 0.95
      }
    }

    // Direct "open first result" or "click on second result" on active page
    const directResultMatch = lower.match(/^(?:click|open|select)\s+(?:on\s+)?(?:the\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|\d+(?:st|nd|rd|th)?)\s+(?:result|link|option)\b/i)
    if (directResultMatch) {
      const idxWord = directResultMatch[1].toLowerCase()
      let idx = 0
      if (idxWord === 'second' || idxWord === '2nd' || idxWord === '2') idx = 1
      else if (idxWord === 'third' || idxWord === '3rd' || idxWord === '3') idx = 2
      else if (idxWord === 'fourth' || idxWord === '4th' || idxWord === '4') idx = 3
      else if (idxWord === 'fifth' || idxWord === '5th' || idxWord === '5') idx = 4
      else {
        const num = parseInt(idxWord)
        if (!isNaN(num) && num > 0) idx = num - 1
      }

      return {
        category: BrowserIntentCategory.OPEN_RESULT,
        resultIndex: idx,
        rawQuery: raw,
        confidence: 0.92
      }
    }

    return null
  }

  private parseNavigate(raw: string, lower: string): ParsedBrowserIntent | null {
    // URL pattern detection: "open github.com", "go to https://reddit.com/r/technology"
    const urlPattern = /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/i
    const openKeyword = /^(?:open|go\s+to|visit|navigate\s+to|kholo)\s+(.+)$/i

    const openMatch = raw.match(openKeyword)
    if (openMatch) {
      const target = openMatch[1].trim()
      const urlMatch = target.match(urlPattern)

      if (urlMatch) {
        let fullUrl = urlMatch[0]
        if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://')) {
          fullUrl = 'https://' + fullUrl
        }
        return {
          category: BrowserIntentCategory.NAVIGATE,
          targetUrl: fullUrl,
          domain: urlMatch[1].split('/')[0],
          rawQuery: raw,
          confidence: 0.98
        }
      }

      // Check for popular well-known websites (e.g. "open github", "open reddit", "open twitter", "open youtube")
      const commonSites: Record<string, string> = {
        github: 'https://github.com',
        reddit: 'https://reddit.com',
        twitter: 'https://twitter.com',
        x: 'https://x.com',
        youtube: 'https://youtube.com',
        google: 'https://google.com',
        wikipedia: 'https://wikipedia.org',
        linkedin: 'https://linkedin.com',
        amazon: 'https://amazon.com',
        netflix: 'https://netflix.com',
        hotstar: 'https://www.hotstar.com/in',
        jiohotstar: 'https://www.hotstar.com/in',
        instagram: 'https://instagram.com',
        huggingface: 'https://huggingface.co',
        stackoverflow: 'https://stackoverflow.com'
      }

      const siteKey = target.toLowerCase().replace(/\s+(?:website|web\s*site|site|webpage)\s*$/i, '').replace(/[^a-z0-9]/g, '')
      if (commonSites[siteKey]) {
        return {
          category: BrowserIntentCategory.NAVIGATE,
          targetUrl: commonSites[siteKey],
          domain: new URL(commonSites[siteKey]).hostname,
          rawQuery: raw,
          confidence: 0.95
        }
      }
    }

    // Direct URL mentioned anywhere without "open"
    const directUrl = raw.match(/^(https?:\/\/[^\s]+|[a-zA-Z0-9-]+\.(?:com|org|net|io|ai|dev|co|in|edu|gov)(?:\/[^\s]*)?)$/i)
    if (directUrl) {
      let url = directUrl[0]
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url
      }
      return {
        category: BrowserIntentCategory.NAVIGATE,
        targetUrl: url,
        rawQuery: raw,
        confidence: 0.95
      }
    }

    return null
  }

  private parseScroll(raw: string, lower: string): ParsedBrowserIntent | null {
    if (/\b(?:scroll|slide)\s+(?:down|niche)\b/i.test(lower)) {
      const pxMatch = lower.match(/(\d+)\s*(?:px|pixels)/i)
      return {
        category: BrowserIntentCategory.SCROLL,
        scrollDirection: 'down',
        scrollAmount: pxMatch ? parseInt(pxMatch[1]) : 500,
        rawQuery: raw,
        confidence: 0.95
      }
    }
    if (/\b(?:scroll|slide)\s+(?:up|upar)\b/i.test(lower)) {
      const pxMatch = lower.match(/(\d+)\s*(?:px|pixels)/i)
      return {
        category: BrowserIntentCategory.SCROLL,
        scrollDirection: 'up',
        scrollAmount: pxMatch ? parseInt(pxMatch[1]) : 500,
        rawQuery: raw,
        confidence: 0.95
      }
    }
    if (/\b(?:scroll\s+to\s+bottom|page\s+down)\b/i.test(lower)) {
      return {
        category: BrowserIntentCategory.SCROLL,
        scrollDirection: 'bottom',
        rawQuery: raw,
        confidence: 0.95
      }
    }
    if (/\b(?:scroll\s+to\s+top|page\s+up)\b/i.test(lower)) {
      return {
        category: BrowserIntentCategory.SCROLL,
        scrollDirection: 'top',
        rawQuery: raw,
        confidence: 0.95
      }
    }
    return null
  }

  private parseClick(raw: string, lower: string): ParsedBrowserIntent | null {
    const clickMatch = lower.match(/^(?:please\s+)?(?:can\s+you\s+)?(?:click|tap|press)\s+(?:on\s+)?(?:the\s+)?(.+)$/i)
    if (clickMatch) {
      let target = clickMatch[1].trim()
      // Remove trailing words like "button", "link", "tab"
      let role = 'element'
      if (/\bbutton\b/i.test(target)) role = 'button'
      else if (/\blink\b/i.test(target)) role = 'link'
      else if (/\btab\b/i.test(target)) role = 'tab'

      target = target.replace(/\b(?:button|link|tab|icon)\b/gi, '').trim()

      return {
        category: BrowserIntentCategory.CLICK,
        targetElementText: target,
        targetElementRole: role,
        rawQuery: raw,
        confidence: 0.92
      }
    }
    return null
  }

  private parseType(raw: string, lower: string): ParsedBrowserIntent | null {
    // "type 'John' into the name input"
    // "enter my password in the password field"
    // "write hello in search"
    const typeMatch = raw.match(/^(?:please\s+)?(?:can\s+you\s+)?(?:type|enter|input|write)\s+["']?([^"']+)["']?\s+(?:in|into)\s+(?:the\s+)?(.+)$/i)
    if (typeMatch) {
      return {
        category: BrowserIntentCategory.TYPE,
        exactTextToType: typeMatch[1].trim(),
        targetElementText: typeMatch[2].replace(/\b(?:input|field|box|textarea)\b/gi, '').trim(),
        targetElementRole: 'textbox',
        rawQuery: raw,
        confidence: 0.95
      }
    }

    // "type 'Hello World'" (into currently focused or active input)
    const directTypeMatch = raw.match(/^(?:please\s+)?(?:type|enter|input)\s+["']([^"']+)["']$/i)
    if (directTypeMatch) {
      return {
        category: BrowserIntentCategory.TYPE,
        exactTextToType: directTypeMatch[1].trim(),
        rawQuery: raw,
        confidence: 0.90
      }
    }

    return null
  }

  private parseSelect(raw: string, lower: string): ParsedBrowserIntent | null {
    // "select 'India' from country dropdown"
    // "choose Option 2"
    const selectMatch = raw.match(/^(?:please\s+)?(?:select|choose|pick)\s+["']?([^"']+)["']?\s+(?:from|in)?\s*(?:the\s+)?(.+)?$/i)
    if (selectMatch) {
      return {
        category: BrowserIntentCategory.SELECT,
        selectOption: selectMatch[1].trim(),
        targetElementText: selectMatch[2] ? selectMatch[2].replace(/\b(?:dropdown|select|menu)\b/gi, '').trim() : undefined,
        rawQuery: raw,
        confidence: 0.90
      }
    }
    return null
  }

  private parseInspection(raw: string, lower: string): ParsedBrowserIntent | null {
    if (/\b(?:what\s+(?:is|'s)\s+(?:on|in)\s+(?:this|the)\s+page|read\s+(?:the\s+)?page|inspect\s+(?:the\s+)?browser|page\s+title|browser\s+state)\b/i.test(lower)) {
      return {
        category: BrowserIntentCategory.PAGE_INSPECTION,
        rawQuery: raw,
        confidence: 0.95
      }
    }

    const findMatch = lower.match(/^(?:find|search\s+for|look\s+for)\s+(.+?)\s+on\s+(?:this|the)\s+page$/i)
    if (findMatch) {
      return {
        category: BrowserIntentCategory.FIND,
        targetElementText: findMatch[1].trim(),
        rawQuery: raw,
        confidence: 0.92
      }
    }

    return null
  }
}

export const browserIntentParser = BrowserIntentParser.getInstance()
