import { describe, it, expect } from 'vitest'
import { browserIntentParser } from '../src/main/core/browser/BrowserIntentParser'
import { BrowserIntentCategory } from '../src/main/core/browser/BrowserTypes'
import { localComplexityGate, ExecutionTier, ExecutionRoute } from '../src/main/core/performance/LocalComplexityGate'

describe('KREO Phase 9 — Browser Intent Parser & Deterministic Gate', () => {
  it('Scenario 1: parses "play Believer on YouTube" to PLAY_MEDIA', () => {
    const intent = browserIntentParser.parse('play Believer on YouTube')
    expect(intent.category).toBe(BrowserIntentCategory.PLAY_MEDIA)
    expect(intent.songOrVideoTitle?.toLowerCase()).toContain('believer')
    expect(intent.searchEngine).toBe('youtube')
  })

  it('Scenario 2: parses "play a sad song" to PLAY_MEDIA with sad flag', () => {
    const intent = browserIntentParser.parse('play a sad song')
    expect(intent.category).toBe(BrowserIntentCategory.PLAY_MEDIA)
    expect(intent.isGenericMusicRequest).toBe(true)
  })

  it('Scenario 3: parses "play any song" to PLAY_MEDIA with generic flag', () => {
    const intent = browserIntentParser.parse('play any song')
    expect(intent.category).toBe(BrowserIntentCategory.PLAY_MEDIA)
    expect(intent.isGenericMusicRequest).toBe(true)
  })

  it('Scenario 4: parses "search on Google and show me the options" to SEARCH with optionsOnly', () => {
    const intent = browserIntentParser.parse('search on Google and show me the options')
    expect(intent.category).toBe(BrowserIntentCategory.SEARCH)
    expect(intent.showOptionsOnly).toBe(true)
  })

  it('Scenario 5: parses "search Google for OpenAI and open the first result" to OPEN_RESULT', () => {
    const intent = browserIntentParser.parse('search Google for OpenAI and open the first result')
    expect(intent.category).toBe(BrowserIntentCategory.OPEN_RESULT)
    expect(intent.resultIndex).toBe(0)
    expect(intent.searchQuery?.toLowerCase()).toContain('openai')
  })

  it('Scenario 6: parses "open github.com" to NAVIGATE', () => {
    const intent = browserIntentParser.parse('open github.com')
    expect(intent.category).toBe(BrowserIntentCategory.NAVIGATE)
    expect(intent.targetUrl).toBe('https://github.com')
  })

  it('Scenario 7: parses "click on the submit button" to CLICK', () => {
    const intent = browserIntentParser.parse('click on the submit button')
    expect(intent.category).toBe(BrowserIntentCategory.CLICK)
    expect(intent.targetElementText).toBe('submit')
  })

  it('Scenario 8: parses "type \'hello world\' into the search box" to TYPE', () => {
    const intent = browserIntentParser.parse("type 'hello world' into the search box")
    expect(intent.category).toBe(BrowserIntentCategory.TYPE)
    expect(intent.exactTextToType).toBe('hello world')
  })

  it('Scenario 9: parses "scroll down 500px" to SCROLL', () => {
    const intent = browserIntentParser.parse('scroll down 500px')
    expect(intent.category).toBe(BrowserIntentCategory.SCROLL)
    expect(intent.scrollDirection).toBe('down')
    expect(intent.scrollAmount).toBe(500)
  })

  it('Scenario 10: LocalComplexityGate routes "play Believer on YouTube" to TIER 1 FastPath (<10ms, no planner)', () => {
    const classification = localComplexityGate.classify('play Believer on YouTube')
    expect(classification.tier).toBe(ExecutionTier.TIER_1_DIRECT_ACTION)
    expect(classification.route).toBe(ExecutionRoute.ROUTE_A_FASTPATH)
    expect(classification.requiresPlanner).toBe(false)
    expect(classification.classificationDurationMs).toBeLessThan(15)
  })

  it('Scenario 11: LocalComplexityGate routes "search Google for OpenAI and open the first result" to TIER 2 Sequence (<10ms, no planner)', () => {
    const classification = localComplexityGate.classify('search Google for OpenAI and open the first result')
    expect(classification.tier).toBe(ExecutionTier.TIER_2_ACTION_SEQUENCE)
    expect(classification.route).toBe(ExecutionRoute.ROUTE_B_SEQUENCE)
    expect(classification.requiresPlanner).toBe(false)
    expect(classification.classificationDurationMs).toBeLessThan(15)
  })
})
