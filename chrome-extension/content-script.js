/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO CHROME EXTENSION — IN-PAGE CONTENT SCRIPT
 * ═══════════════════════════════════════════════════════════════════════════════
 * Operates strictly inside page sandbox.
 * Only responds to messages from the Kreo background service worker.
 * Never exposes privileged APIs or credentials to the webpage.
 */

(() => {
  // Listen for internal inspection requests from background service worker
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (!request || !request.action) return false

    if (request.action === 'GET_IN_PAGE_STATE') {
      try {
        const state = extractInPageState()
        sendResponse({ success: true, state })
      } catch (err) {
        sendResponse({ success: false, error: String(err) })
      }
      return true
    }

    if (request.action === 'GET_MEDIA_STATE') {
      try {
        const media = extractMediaState()
        sendResponse({ success: true, media })
      } catch (err) {
        sendResponse({ success: false, error: String(err) })
      }
      return true
    }

    if (request.action === 'PLAY_MEDIA') {
      try {
        const result = playInPageMedia()
        sendResponse({ success: true, result })
      } catch (err) {
        sendResponse({ success: false, error: String(err) })
      }
      return true
    }

    return false
  })

  function extractMediaState() {
    const video = document.querySelector('video') || document.querySelector('.html5-main-video')
    if (!video) {
      return { hasMedia: false, isPlaying: false, currentTime: 0, duration: 0 }
    }
    return {
      hasMedia: true,
      isPlaying: !video.paused && !video.ended && video.readyState >= 2,
      currentTime: Number(video.currentTime.toFixed(2)),
      duration: Number(video.duration ? video.duration.toFixed(2) : 0),
      muted: video.muted,
      volume: video.volume,
      title: document.title
    }
  }

  function playInPageMedia() {
    const video = document.querySelector('video') || document.querySelector('.html5-main-video')
    if (!video) {
      // Try play button on YouTube
      const playBtn = document.querySelector('.ytp-play-button')
      if (playBtn) {
        playBtn.click()
        return { attempted: true, method: 'button_click' }
      }
      return { attempted: false, error: 'NO_VIDEO_ELEMENT' }
    }

    if (video.paused) {
      video.play().catch(() => {
        const playBtn = document.querySelector('.ytp-play-button')
        if (playBtn) playBtn.click()
      })
    }

    return {
      attempted: true,
      paused: video.paused,
      currentTime: video.currentTime
    }
  }

  function extractInPageState() {
    // Extract organic search results if on YouTube or Google
    const searchResults = []
    
    // YouTube video renderers
    const ytItems = document.querySelectorAll('ytd-video-renderer, ytd-rich-item-renderer')
    if (ytItems.length > 0) {
      let idx = 0
      ytItems.forEach((el) => {
        const titleEl = el.querySelector('#video-title') || el.querySelector('a#thumbnail')
        if (titleEl) {
          const title = (titleEl.textContent || titleEl.getAttribute('title') || '').trim()
          const href = titleEl.getAttribute('href') || ''
          if (title && href && href.includes('/watch')) {
            searchResults.push({
              index: idx++,
              title,
              url: href.startsWith('http') ? href : `https://www.youtube.com${href}`
            })
          }
        }
      })
    }

    // Google search results
    const googleItems = document.querySelectorAll('div.g, div[data-sokoban-container]')
    if (googleItems.length > 0) {
      let idx = 0
      googleItems.forEach((el) => {
        const titleEl = el.querySelector('h3')
        const linkEl = el.querySelector('a')
        if (titleEl && linkEl && linkEl.href) {
          searchResults.push({
            index: idx++,
            title: titleEl.textContent || '',
            url: linkEl.href
          })
        }
      })
    }

    return {
      url: window.location.href,
      title: document.title,
      domain: window.location.hostname,
      readyState: document.readyState,
      mediaState: extractMediaState(),
      searchResults: searchResults.slice(0, 15)
    }
  }
})()
