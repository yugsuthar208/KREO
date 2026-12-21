/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 9C — DEFAULT CHROME LAUNCHER & DIRECT WEB RESOLVER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Ensures Kreo ALWAYS operates inside the user's real, default Google Chrome browser
 * (with their email, Google account, YouTube session, and bookmarks) — NEVER a guest profile.
 *
 * Capabilities:
 *   1. openInDefaultChrome(url): Opens a URL directly in the user's running Chrome window.
 *   2. searchYouTubeDirect(query): Sub-second YouTube search scraping without requiring
 *      an active CDP or extension session. Extracts top official candidates.
 *
 * @module DefaultChromeLauncher
 * @author KREO Neural OS — Phase 9C
 */

import { spawn } from 'child_process'
import { existsSync } from 'node:fs'
import { shell } from 'electron'
import { normalizeWebUrl } from './BrowserNavigation'

export interface YouTubeDirectResult {
  id: string
  title: string
  channel?: string
  url: string
}

/**
 * Opens a URL in the user's real, default Google Chrome browser.
 * Chrome receives a structured URL argument, without shell interpolation.
 * If Chrome is unavailable, Electron delegates to the configured default browser.
 */
export async function openInDefaultChrome(url: string): Promise<boolean> {
  let cleanUrl: string
  try { cleanUrl = normalizeWebUrl(url) } catch { return false }
  const fallback = async (): Promise<boolean> => {
    try { await shell.openExternal(cleanUrl); return true } catch { return false }
  }
  const chrome = process.platform === 'win32' ? [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    ...(process.env.LOCALAPPDATA ? [process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe'] : [])
  ].find(candidate => existsSync(candidate)) : undefined
  if (!chrome) return fallback()
  return new Promise(resolve => {
    try {
      const child = spawn(chrome, [cleanUrl], { windowsHide: true, stdio: 'ignore', shell: false })
      child.once('spawn', () => { child.unref(); resolve(true) })
      child.once('error', () => { void fallback().then(resolve) })
    } catch { void fallback().then(resolve) }
  })
}

/**
 * Searches YouTube directly via lightweight HTTP request and parses top video results.
 * Fast (<1 second) and does not require pre-launching any browser or guest profile.
 */
export async function searchYouTubeDirect(query: string): Promise<YouTubeDirectResult[]> {
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
    console.log(`[YouTubeDirect] Searching YouTube for: "${query}"...`)

    let html = ''
    try {
      const { default: axios } = await import('axios')
      const axRes = await axios.get(searchUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        timeout: 5000
      })
      html = axRes.data || ''
    } catch {
      const response = await fetch(searchUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      })
      html = await response.text()
    }

    if (!html) return []

    // 1. Try extracting structured JSON from ytInitialData
    const match = html.match(/var ytInitialData = ({.*?});<\/script>/s) || html.match(/ytInitialData = ({.*?});/s)
    if (match) {
      try {
        const data = JSON.parse(match[1])
        const contents =
          data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
            ?.itemSectionRenderer?.contents || []

        const videos: YouTubeDirectResult[] = []
        for (const item of contents) {
          if (item.videoRenderer?.videoId) {
            const vr = item.videoRenderer
            const title =
              vr.title?.runs?.[0]?.text ||
              vr.title?.simpleText ||
              (vr.headline?.runs?.[0]?.text ?? 'YouTube Video')
            const channel = vr.ownerText?.runs?.[0]?.text || vr.shortBylineText?.runs?.[0]?.text
            videos.push({
              id: vr.videoId,
              title,
              channel,
              url: `https://www.youtube.com/watch?v=${vr.videoId}`
            })
          }
          if (videos.length >= 10) break
        }

        if (videos.length > 0) {
          console.log(`[YouTubeDirect] Successfully parsed ${videos.length} videos from ytInitialData.`)
          return videos
        }
      } catch (parseErr: any) {
        console.warn('[YouTubeDirect] ytInitialData parse note:', parseErr?.message)
      }
    }

    // 2. Regex fallback for /watch?v= patterns
    const regexMatches = [...html.matchAll(/\/watch\?v=([a-zA-Z0-9_-]{11})/g)]
    const uniqueIds = [...new Set(regexMatches.map((m) => m[1]))]

    if (uniqueIds.length > 0) {
      console.log(`[YouTubeDirect] Extracted ${uniqueIds.length} video IDs via regex fallback.`)
      return uniqueIds.slice(0, 5).map((id) => ({
        id,
        title: query,
        url: `https://www.youtube.com/watch?v=${id}`
      }))
    }

    console.warn('[YouTubeDirect] No video IDs matched in YouTube search HTML.')
    return []
  } catch (err: any) {
    console.error('[YouTubeDirect] Search error:', err?.message || err)
    return []
  }
}
