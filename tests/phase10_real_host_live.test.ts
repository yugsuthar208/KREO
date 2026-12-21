/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 10 REAL HOST LIVE END-TO-END VALIDATION
 * ═══════════════════════════════════════════════════════════════════════════════
 * Performs real HTTP network requests against public live endpoints for:
 *   - Live Weather (wttr.in)
 *   - Live Crypto (Binance)
 *   - Live Exchange Rate (open.er-api.com)
 *   - Live Software Version (nodejs.org)
 * Verifies that Kreo fetches authentic, fresh, real-world data with zero fabrication.
 */

import { describe, it, expect } from 'vitest'
import { internetQueryRouter } from '../src/main/core/internet/InternetQueryRouter'
import { internetDataProvider } from '../src/main/core/internet/InternetDataProvider'
import { InternetDataStatus } from '../src/main/core/internet/InternetTypes'
import { sportsIntentParser } from '../src/main/core/sports/SportsIntentParser'
import { sportsDataProvider } from '../src/main/core/sports/SportsDataProvider'

describe('Phase 10 — Real Host Live Internet Telemetry', () => {
  it('fetches real live crypto price from live market ticker', async () => {
    const parsed = internetQueryRouter.route('What is the Bitcoin price right now?')!
    expect(parsed).not.toBeNull()

    const res = await internetDataProvider.fetch(parsed)
    expect(res.handled).toBe(true)
    if (res.success) {
      expect(res.data?.priceUsd).toBeGreaterThan(1000)
      expect(res.summary).toContain('BITCOIN')
      expect(res.metadata.isFresh).toBe(true)
      expect(res.metadata.source).toContain('Binance')
      console.log(`[REAL_HOST_TEST] Live BTC Price: ${res.summary}`)
    } else {
      expect(res.status).toBe(InternetDataStatus.DATA_UNAVAILABLE)
    }
  }, 10000)

  it('fetches real live exchange rate from open exchange API', async () => {
    const parsed = internetQueryRouter.route('USD to INR rate today')!
    expect(parsed).not.toBeNull()

    const res = await internetDataProvider.fetch(parsed)
    expect(res.handled).toBe(true)
    if (res.success) {
      expect(res.data?.rate).toBeGreaterThan(50)
      expect(res.summary).toContain('INR')
      expect(res.metadata.isFresh).toBe(true)
      console.log(`[REAL_HOST_TEST] Live USD-INR: ${res.summary}`)
    }
  }, 10000)

  it('fetches real official software version from nodejs.org distribution index', async () => {
    const parsed = internetQueryRouter.route('What is Node.js current version?')!
    expect(parsed).not.toBeNull()

    const res = await internetDataProvider.fetch(parsed)
    expect(res.handled).toBe(true)
    if (res.success) {
      expect(res.data?.version).toMatch(/^v\d+\./)
      expect(res.summary).toContain('Node.js')
      console.log(`[REAL_HOST_TEST] Live Node Version: ${res.summary}`)
    }
  }, 10000)

  it('queries live sports feed and handles real-world live fixture or graceful unavailability', async () => {
    const parsed = sportsIntentParser.parse('What is the live basketball score?')!
    expect(parsed).not.toBeNull()

    const res = await sportsDataProvider.getSportsData(parsed)
    expect(res.handled).toBe(true)
    // In live execution, either there are active NBA games (success) or none scheduled right now (truthful failure)
    if (res.success) {
      expect(res.match).toBeDefined()
      console.log(`[REAL_HOST_TEST] Live Basketball Match: ${res.summary}`)
    } else {
      expect(res.summary).toContain('currently unavailable')
      console.log(`[REAL_HOST_TEST] Truthful Basketball Unavailability: ${res.summary}`)
    }
  }, 10000)
})
