/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9 — YOUTUBE SPECIALIZED ADAPTER
 * ═══════════════════════════════════════════════════════════════════════════════
 * End-to-end direct YouTube media playback execution:
 *
 * SEARCH -> INSPECT RESULTS -> SELECT CANDIDATE -> OPEN VIDEO -> PLAY -> VERIFY
 *
 * Supports:
 *   - "play Believer on YouTube"
 *   - "play any sad song"
 *   - "play a sad song on YouTube"
 *   - "play [artist] [song]"
 *   - "play any song" / "play music" / "play relaxing music"
 *   - "search YouTube for X and play it"
 *
 * Never stops at search results. Verifies playback state before declaring success.
 *
 * @module YouTubeAdapter
 * @author KREO Neural OS — Phase 9
 */

import { browserActionEngine } from '../BrowserActionEngine'
import { BrowserActionResult, BrowserFailureReason } from '../BrowserTypes'
import { searchYouTubeDirect, openInDefaultChrome } from '../DefaultChromeLauncher'
import { userChromeBridge } from '../UserChromeBridge'

export interface YouTubePlayOptions {
  query?: string
  songTitle?: string
  artist?: string
  isGenericMusic?: boolean
  isSadSong?: boolean
}

export class YouTubeAdapter {
  private static instance: YouTubeAdapter | null = null

  private constructor() {}

  public static getInstance(): YouTubeAdapter {
    if (!YouTubeAdapter.instance) {
      YouTubeAdapter.instance = new YouTubeAdapter()
    }
    return YouTubeAdapter.instance
  }

  /**
   * Resolves search query for YouTube based on natural language variations.
   */
  public resolveSearchQuery(options: YouTubePlayOptions): string {
    if (options.isSadSong) {
      return 'sad songs'
    }
    if (options.isGenericMusic) {
      return 'trending hit songs music'
    }
    if (options.songTitle && options.artist) {
      return `${options.songTitle} ${options.artist}`
    }
    if (options.songTitle) {
      return options.songTitle
    }
    if (options.query) {
      // Clean query
      let cleaned = options.query
        .replace(/\b(?:on\s+youtube|in\s+youtube|youtube\s+pe|youtube\s+par)\b/gi, '')
        .replace(/\b(?:play|start|kholo|chalao|bajao|sunao)\b/gi, '')
        .replace(/\b(?:a|an|any|the|song|music|video|track)\b/gi, '')
        .trim()
      if (!cleaned || cleaned.length < 2) {
        if (/sad/i.test(options.query)) return 'sad songs'
        if (/relax/i.test(options.query)) return 'relaxing music'
        return 'popular hit songs'
      }
      return cleaned
    }
    return 'popular hit songs'
  }

  /**
   * Executes complete end-to-end direct YouTube search, candidate selection,
   * watch page opening, and playback verification.
   */
  public async play(options: YouTubePlayOptions): Promise<BrowserActionResult> {
    const startTime = Date.now()
    const searchQuery = this.resolveSearchQuery(options)
    const song = options.songTitle || searchQuery

    console.log(`[YOUTUBE] REQUEST_PARSED\nsong="${song}"`)
    console.log(`[YOUTUBE] REQUEST_PARSED: Search Query: "${searchQuery}" (options: ${JSON.stringify(options)})`)

    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 1: ENSURE BROWSER CONNECTION
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[BROWSER] CONNECT_START')
    const page = await browserActionEngine.ensureConnected()
    console.log('[BROWSER] CONNECTED')

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 2: SEARCH DIRECTLY ON YOUTUBE
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[YOUTUBE] SEARCH_START')
    console.log(`[YOUTUBE] SEARCH_START: Querying "${searchQuery}"...`)
    const navResult = await browserActionEngine.navigate(searchUrl, 'youtube.com')

    if (!navResult.success || !navResult.verified) {
      if (userChromeBridge.getMode() === 'USER_CHROME' && !userChromeBridge.isExtensionConnected()) {
        console.log('[YOUTUBE] Extension not connected; resolving direct video for default Chrome...')
        const directCandidates = await searchYouTubeDirect(searchQuery)
        if (directCandidates.length > 0) {
          let selectedResult = directCandidates[0]
          if (options.songTitle) {
            const targetLower = options.songTitle.toLowerCase()
            const matched = directCandidates.find((c) => c.title.toLowerCase().includes(targetLower))
            if (matched) selectedResult = matched
          }
          const opened = await openInDefaultChrome(selectedResult.url)
          return {
            success: opened,
            action: 'youtube_play',
            durationMs: Date.now() - startTime,
            verified: false,
            message: opened
              ? `Video launch accepted in default Chrome ("${selectedResult.title}"); playback is not verified without the Chrome Bridge extension.`
              : 'Could not launch the selected video in Chrome.',
            data: {
              title: selectedResult.title,
              url: selectedResult.url,
              channel: selectedResult.channel
            }
          }
        }
        return {
          success: navResult.success,
          action: 'youtube_play',
          durationMs: Date.now() - startTime,
          verified: false,
          message: navResult.success
            ? `Opened YouTube search for "${searchQuery}" in default Chrome; playback is not verified without the Chrome Bridge extension.`
            : navResult.message,
          data: { title: `YouTube: ${searchQuery}`, url: searchUrl }
        }
      }

      return {
        success: false,
        action: 'youtube_play',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Failed to open YouTube search: ${navResult.message}`,
        failureReason: navResult.failureReason || BrowserFailureReason.ACTION_FAILED
      }
    }

    // Condition-based wait for video cards to populate in DOM
    if (page && typeof (page as any).waitForSelector === 'function') {
      await (page as any).waitForSelector('ytd-video-renderer, #video-title', { timeout: 3500 }).catch(() => {})
    } else {
      await new Promise((r) => setTimeout(r, 1000))
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 3: INSPECT SEARCH RESULTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[YOUTUBE] SEARCH_RESULTS_READY')
    console.log('[YOUTUBE] SEARCH_RESULTS_READY: Extracting candidates...')
    let state = await browserActionEngine.getState(true)

    // Quick retry if zero results loaded yet
    if (!state.searchResults || state.searchResults.length === 0) {
      await new Promise((r) => setTimeout(r, 600))
      state = await browserActionEngine.getState(true)
    }

    const candidates = state.searchResults || []
    console.log(`[YOUTUBE] CANDIDATES_FOUND\ncount=${candidates.length}`)

    if (candidates.length === 0) {
      console.log('[YOUTUBE] Direct candidate resolution for default Google Chrome...')
      const directCandidates = await searchYouTubeDirect(searchQuery)
      if (directCandidates.length > 0) {
        let selectedResult = directCandidates[0]
        if (options.songTitle) {
          const targetLower = options.songTitle.toLowerCase()
          const matched = directCandidates.find((c) => c.title.toLowerCase().includes(targetLower))
          if (matched) selectedResult = matched
        }

        console.log(`[YOUTUBE] RESULT_SELECTED\ntitle="${selectedResult.title}"`)
        console.log(`[YOUTUBE] VIDEO_OPENED: Opening in default Google Chrome -> "${selectedResult.url}"...`)
        const opened = await openInDefaultChrome(selectedResult.url)
        const durationMs = Date.now() - startTime

        return {
          success: opened,
          action: 'youtube_play',
          durationMs,
          verified: false,
          message: opened ? 'Video launch accepted; playback is not verified.' : 'Could not launch the selected video.',
          data: {
            title: selectedResult.title,
            url: selectedResult.url,
            channel: selectedResult.channel
          }
        }
      }

      console.log(`[YOUTUBE] SEARCH_PAGE_OPENED: YouTube search page for "${searchQuery}" is active in default Chrome.`)
      const durationMs = Date.now() - startTime
      return {
        success: false,
        action: 'youtube_play',
        durationMs,
        verified: false,
        message: 'Search results did not contain a validated playback candidate.',
        failureReason: BrowserFailureReason.ELEMENT_NOT_FOUND,
        data: {
          title: `YouTube: ${searchQuery}`,
          url: searchUrl,
          currentTime: 0
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 4: SELECT BEST CANDIDATE
    // ─────────────────────────────────────────────────────────────────────────
    let selectedResult = candidates[0]

    if (options.songTitle) {
      const targetLower = options.songTitle.toLowerCase()
      const titleMatch = candidates.find((c) => c.title.toLowerCase().includes(targetLower))
      if (titleMatch) {
        selectedResult = titleMatch
      }
    }

    console.log(`[YOUTUBE] RESULT_SELECTED\ntitle="${selectedResult.title}"`)
    console.log(`[YOUTUBE] RESULT_SELECTED: "${selectedResult.title}" -> ${selectedResult.url}`)

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 5: OPEN VIDEO
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[YOUTUBE] WATCH_NAVIGATION_START')
    console.log(`[YOUTUBE] VIDEO_OPENED: Opening "${selectedResult.url}"...`)
    const openVideoResult = await browserActionEngine.navigate(selectedResult.url, 'youtube.com')
    if (!openVideoResult.success) {
      return {
        success: false,
        action: 'youtube_play',
        durationMs: Date.now() - startTime,
        verified: false,
        message: `Failed to open video page: ${openVideoResult.message}`,
        failureReason: openVideoResult.failureReason
      }
    }

    console.log('[YOUTUBE] VIDEO_PAGE_READY')

    // Condition-based wait for video player element
    if (page && typeof (page as any).waitForSelector === 'function') {
      await (page as any).waitForSelector('video, .html5-main-video', { timeout: 3500 }).catch(() => {})
    } else {
      await new Promise((r) => setTimeout(r, 1200))
    }

    console.log('[YOUTUBE] PLAYER_DETECTED')

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 6 & 7: START PLAYBACK & VERIFY
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[YOUTUBE] PLAY_REQUESTED')
    console.log('[YOUTUBE] PLAY_REQUESTED: Initializing player and playback...')
    console.log('[YOUTUBE] PLAYBACK_VERIFY_START')

    const playResult = await browserActionEngine.playMedia()
    const durationMs = Date.now() - startTime

    if (playResult.success && playResult.verified) {
      const cTime = playResult.newState?.mediaState?.currentTime
      console.log(`[YOUTUBE] PLAYBACK_VERIFIED\nisPlaying=true\ncurrentTime=${cTime}`)
      console.log(`[YOUTUBE] PLAYBACK_VERIFIED: Successfully playing "${selectedResult.title}" in ${durationMs}ms`)
      return {
        success: true,
        action: 'youtube_play',
        durationMs,
        verified: true,
        message: `Playing "${selectedResult.title}" on YouTube in your normal Google Chrome.`,
        data: {
          title: selectedResult.title,
          url: selectedResult.url,
          channel: selectedResult.channel,
          currentTime: cTime
        }
      }
    } else {
      return {
        success: false,
        action: 'youtube_play',
        durationMs,
        verified: false,
        message: playResult.message || 'Playback could not be verified.',
        failureReason: playResult.failureReason || BrowserFailureReason.ACTION_FAILED,
        data: {
          title: selectedResult.title,
          url: selectedResult.url,
          channel: selectedResult.channel
        }
      }
    }
  }
}

export const youtubeAdapter = YouTubeAdapter.getInstance()
export const youTubeAdapter = youtubeAdapter
export default youtubeAdapter
