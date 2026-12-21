/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 10 — SPORTS INTENT PARSER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Ultra-fast (<1ms) deterministic local intent parser for real-time sports queries.
 *
 * Supported Queries:
 *   - "India vs West Indies live score" -> CRICKET, LIVE_SCORE
 *   - "What is the live cricket score?" -> CRICKET, LIVE_SCORE
 *   - "Who is winning?" -> UNKNOWN/RESOLVE, LIVE_MATCH
 *   - "India cricket match today" -> CRICKET, SPORTS_SCHEDULE
 *   - "What's the live football score?" -> FOOTBALL, LIVE_SCORE
 *   - "What's the basketball score?" -> BASKETBALL, LIVE_SCORE
 *   - "What's the tennis score?" -> TENNIS, LIVE_SCORE
 *   - "What's the current score?" -> ANY, LIVE_SCORE
 *
 * @module SportsIntentParser
 * @author KREO Neural OS — Phase 10
 */

import { SportType, SportsIntentCategory } from './SportsTypes'

export interface ParsedSportsIntent {
  sport: SportType
  category: SportsIntentCategory
  rawQuery: string
  teamQuery?: string
  opponentQuery?: string
  competition?: string
  isLive: boolean
  confidence: number
}

export class SportsIntentParser {
  private static instance: SportsIntentParser | null = null

  private readonly cricketKeywords = [
    'cricket', 'ipl', 'test match', 'odi', 't20', 'wicket', 'wickets', 'overs', 'batsman', 'bowler',
    'bcci', 'icc', 'cricinfo', 'runs', 'century',
    'ओडीआई', 'क्रिकेट', 'मैच', 'मैचेस', 'मैजेस', 'आईपीएल', 'टेस्ट', 'टी20', 'रन', 'विकेट', 'ओवर'
  ]

  private readonly footballKeywords = [
    'football', 'soccer', 'premier league', 'epl', 'champions league', 'laliga', 'la liga',
    'serie a', 'fifa', 'goal', 'goals', 'manchester', 'arsenal', 'chelsea', 'liverpool', 'real madrid', 'barcelona',
    'फुटबॉल', 'सॉकर', 'गोल'
  ]

  private readonly basketballKeywords = [
    'basketball', 'nba', 'lakers', 'warriors', 'celtics', 'quarter', 'dunk', 'points',
    'बास्केटबॉल', 'एनबीए'
  ]

  private readonly tennisKeywords = [
    'tennis', 'wimbledon', 'us open', 'australian open', 'french open', 'roland garros', 'atp', 'wta', 'grand slam', 'djokovic', 'alcaraz', 'sinner',
    'टेनिस'
  ]

  private readonly baseballKeywords = [
    'baseball', 'mlb', 'yankees', 'dodgers', 'red sox', 'home run', 'innings',
    'बेसबॉल'
  ]

  private readonly countryCricketTeams = [
    'india', 'australia', 'england', 'pakistan', 'south africa', 'new zealand',
    'west indies', 'sri lanka', 'bangladesh', 'afghanistan', 'ireland', 'zimbabwe',
    'netherlands', 'scotland',
    'इंडिया', 'भारत', 'ऑस्ट्रेलिया', 'इंग्लैंड', 'वेस्ट इंडीज', 'पाकिस्तान', 'साउथ अफ्रीका', 'न्यूजीलैंड', 'श्रीलंका'
  ]

  private constructor() {}

  public static getInstance(): SportsIntentParser {
    if (!SportsIntentParser.instance) {
      SportsIntentParser.instance = new SportsIntentParser()
    }
    return SportsIntentParser.instance
  }

  /**
   * Deterministic fast parser for sports requests.
   */
  public parse(query: string): ParsedSportsIntent | null {
    if (!query || typeof query !== 'string') return null

    const raw = query.trim()
    const lower = raw.toLowerCase()

    // 1. Check if the query is sports-related
    const hasScoreKeyword = /(?:score|scorecard|match|matches|game|games|playing|played|versus|vs|tournament|cup|trophy|fixture|fixtures|schedule|स्कोर|मैच|मैचेस|मैजेस|खेल|गेम|खेला|कब\s+है|कितने\s+मैच|टुडे|आज)/i.test(lower)
    const isWhoIsWinning = /(?:who\s+is\s+winning|who's\s+winning|कौन\s+जीता|कौन\s+जीत\s+रहा)/i.test(lower)

    // Check specific sport keywords
    let detectedSport = SportType.UNKNOWN

    for (const kw of this.cricketKeywords) {
      if (lower.includes(kw)) {
        detectedSport = SportType.CRICKET
        break
      }
    }

    if (detectedSport === SportType.UNKNOWN) {
      for (const kw of this.footballKeywords) {
        if (lower.includes(kw)) {
          detectedSport = SportType.FOOTBALL
          break
        }
      }
    }

    if (detectedSport === SportType.UNKNOWN) {
      for (const kw of this.basketballKeywords) {
        if (lower.includes(kw)) {
          detectedSport = SportType.BASKETBALL
          break
        }
      }
    }

    if (detectedSport === SportType.UNKNOWN) {
      for (const kw of this.tennisKeywords) {
        if (lower.includes(kw)) {
          detectedSport = SportType.TENNIS
          break
        }
      }
    }

    if (detectedSport === SportType.UNKNOWN) {
      for (const kw of this.baseballKeywords) {
        if (lower.includes(kw)) {
          detectedSport = SportType.BASEBALL
          break
        }
      }
    }

    // Check for well-known national cricket teams if sport is not yet known
    if (detectedSport === SportType.UNKNOWN) {
      for (const team of this.countryCricketTeams) {
        if (new RegExp(`(?:\\b${team}\\b|${team})`, 'i').test(lower) && (hasScoreKeyword || lower.includes('cricket') || lower.includes('क्रिकेट'))) {
          detectedSport = SportType.CRICKET
          break
        }
      }
    }

    // If no sport detected and no score intent, not a sports query
    if (detectedSport === SportType.UNKNOWN && !hasScoreKeyword && !isWhoIsWinning) {
      return null
    }

    // Default to cricket if ambiguous in common regions (India/cricket-primary contexts) or generic "score"
    if (detectedSport === SportType.UNKNOWN && (isWhoIsWinning || hasScoreKeyword)) {
      if (lower.includes('football') || lower.includes('soccer') || lower.includes('फुटबॉल')) detectedSport = SportType.FOOTBALL
      else if (lower.includes('basketball') || lower.includes('nba') || lower.includes('बास्केटबॉल')) detectedSport = SportType.BASKETBALL
      else if (lower.includes('tennis') || lower.includes('टेनिस')) detectedSport = SportType.TENNIS
      else detectedSport = SportType.CRICKET // Default dominant sport
    }

    // 2. Identify Intent Category
    let category = SportsIntentCategory.LIVE_SCORE
    if (/(?:today(?:'s)?\s+matches|matches\s+today|schedule|fixtures|upcoming|when\s+is|played\s+today|how\s+many\s+.*matches|matches\s+is\s+played|टुडे|आज|कितने\s+मैच)/i.test(lower)) {
      category = SportsIntentCategory.SPORTS_SCHEDULE
    } else if (/(?:yesterday|recent|result|who\s+won|final\s+score|कौन\s+जीता)/i.test(lower)) {
      category = SportsIntentCategory.RECENT_RESULT
    } else if (/(?:scorecard|detailed\s+score|full\s+score)/i.test(lower)) {
      category = SportsIntentCategory.SPORTS_SCORECARD
    } else if (isWhoIsWinning) {
      category = SportsIntentCategory.LIVE_MATCH
    }

    // Identify competition/format (ODI, T20, Test)
    let competition: string | undefined
    if (/(?:odi|ओडीआई|one\s+day)/i.test(lower)) {
      competition = 'ODI'
    } else if (/(?:t20|टी20|t-20|ipl|आईपीएल)/i.test(lower)) {
      competition = 'T20'
    } else if (/(?:test|टेस्ट)/i.test(lower)) {
      competition = 'TEST'
    }

    // 3. Extract Teams (e.g. "India vs West Indies")
    let teamQuery: string | undefined
    let opponentQuery: string | undefined

    const vsMatch = lower.match(/([a-z\s]+?)\s+(?:vs\.?|versus|against)\s+([a-z\s]+?)(?:\s+(?:live|score|match|game)|\.|$)/i)
    if (vsMatch) {
      teamQuery = vsMatch[1].trim()
      opponentQuery = vsMatch[2].trim()
    } else {
      // Single team mention (e.g. "India cricket match")
      for (const team of this.countryCricketTeams) {
        if (new RegExp(`(?:\\b${team}\\b|${team})`, 'i').test(lower)) {
          teamQuery = team
          break
        }
      }
    }

    const isLive = /(?:live|current|now|today|ongoing|in\s+progress|score\s+now|लाइव|आज)/i.test(lower) || category === SportsIntentCategory.LIVE_SCORE || category === SportsIntentCategory.LIVE_MATCH

    return {
      sport: detectedSport,
      category,
      rawQuery: raw,
      teamQuery,
      opponentQuery,
      competition,
      isLive,
      confidence: 0.95
    }
  }
}

export const sportsIntentParser = SportsIntentParser.getInstance()
export default sportsIntentParser
