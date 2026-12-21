import { browserIntentParser } from './BrowserIntentParser'
import { BrowserIntentCategory } from './BrowserTypes'

/** Accept absolute web URLs or bare hosts; never resolve against an extension page. */
export function normalizeWebUrl(input: string): string {
  if (typeof input !== 'string' || !input.trim() || /[\r\n\t]/.test(input)) throw new Error('INVALID_WEB_DESTINATION')
  const value = input.trim()
  const absolute = /^https?:\/\//i.test(value)
  if (!absolute && !/^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?(?:[/?#]|$)/i.test(value)) {
    throw new Error('INVALID_WEB_DESTINATION')
  }
  const url = new URL(absolute ? value : `https://${value}`)
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('INVALID_WEB_DESTINATION')
  return url.href
}

/** Structured callers sometimes pass an utterance in their URL argument. */
export function resolveNavigationUrl(input: string): string {
  try { return normalizeWebUrl(input) } catch {
    if (typeof input !== 'string') throw new Error('INVALID_WEB_DESTINATION')
    const target = input.trim().replace(/^(?:please\s+)?(?:open|launch|visit|go\s+to|navigate\s+to|kholo)\s+/i, '')
    try { return normalizeWebUrl(target) } catch {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) throw new Error('INVALID_WEB_DESTINATION')
    }
    const intent = browserIntentParser.parse(`open ${target}`)
    if (intent.category !== BrowserIntentCategory.NAVIGATE || !intent.targetUrl) throw new Error('INVALID_WEB_DESTINATION: supply a web URL or known website')
    return normalizeWebUrl(intent.targetUrl)
  }
}
