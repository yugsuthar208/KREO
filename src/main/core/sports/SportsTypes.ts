/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 10 — LIVE SPORTS INTELLIGENCE TYPES & MODELS
 * ═══════════════════════════════════════════════════════════════════════════════
 * Strict typed domain models for multi-sport live telemetry:
 *   - Cricket (Innings, Wickets, Overs, Run Rates, Batsmen, Bowlers)
 *   - Football / Soccer (Score, Minute, Period, Events)
 *   - Basketball (Quarters, Shot Clock, Scores)
 *   - Tennis (Sets, Games, Points, Server)
 *   - Baseball (Innings, Outs, Bases, Runs)
 *
 * All state objects enforce strict freshness metadata (retrievedAt, ageMs, source).
 *
 * @module SportsTypes
 * @author KREO Neural OS — Phase 10
 */

export enum SportType {
  CRICKET = 'CRICKET',
  FOOTBALL = 'FOOTBALL',
  BASKETBALL = 'BASKETBALL',
  TENNIS = 'TENNIS',
  BASEBALL = 'BASEBALL',
  UNKNOWN = 'UNKNOWN'
}

export enum SportsIntentCategory {
  LIVE_SCORE = 'LIVE_SCORE',
  LIVE_MATCH = 'LIVE_MATCH',
  MATCH_STATUS = 'MATCH_STATUS',
  UPCOMING_MATCH = 'UPCOMING_MATCH',
  RECENT_RESULT = 'RECENT_RESULT',
  TEAM_MATCH = 'TEAM_MATCH',
  PLAYER_MATCH = 'PLAYER_MATCH',
  SPORTS_SCHEDULE = 'SPORTS_SCHEDULE',
  SPORTS_SCORECARD = 'SPORTS_SCORECARD',
  UNKNOWN = 'UNKNOWN'
}

export enum MatchStatus {
  LIVE = 'LIVE',
  IN_PROGRESS = 'IN_PROGRESS',
  NOT_STARTED = 'NOT_STARTED',
  HALFTIME = 'HALFTIME',
  COMPLETED = 'COMPLETED',
  POSTPONED = 'POSTPONED',
  CANCELLED = 'CANCELLED',
  ABANDONED = 'ABANDONED',
  STALE = 'STALE',
  DATA_UNAVAILABLE = 'DATA_UNAVAILABLE',
  PROVIDER_ERROR = 'PROVIDER_ERROR'
}

export interface SportsTelemetryMetadata {
  source: string
  provider: string
  retrievedAt: number
  ageMs: number
  isFresh: boolean
  verified: boolean
}

// ─── 1. CRICKET MODEL (Section 45) ─────────────────────────────────────────

export interface CricketInnings {
  team: string
  runs: number
  wickets: number
  overs: number
  balls?: number
  declared?: boolean
}

export interface CricketMatchState extends SportsTelemetryMetadata {
  matchId: string
  sport: SportType.CRICKET
  competition: string
  format: 'TEST' | 'ODI' | 'T20' | 'DOMESTIC' | 'LEAGUE' | 'UNKNOWN'
  venue?: string
  teams: {
    home: string
    away: string
  }
  status: MatchStatus
  currentInnings?: number
  innings: CricketInnings[]
  currentRunRate?: number
  requiredRunRate?: number
  target?: number
  currentBatsmen?: Array<{ name: string; runs: number; balls: number }>
  currentBowler?: { name: string; overs: number; wickets: number; runsConceded: number }
  statusMessage: string
}

// ─── 2. FOOTBALL MODEL (Section 46) ────────────────────────────────────────

export interface FootballMatchState extends SportsTelemetryMetadata {
  matchId: string
  sport: SportType.FOOTBALL
  competition: string
  homeTeam: string
  awayTeam: string
  homeScore: number
  awayScore: number
  minute?: number
  period?: '1H' | 'HT' | '2H' | 'ET' | 'PENALTIES' | 'FT' | 'PRE_MATCH'
  status: MatchStatus
  events?: Array<{ type: 'GOAL' | 'YELLOW_CARD' | 'RED_CARD' | 'SUB'; team: string; player: string; minute: number }>
  statusMessage: string
}

// ─── 3. BASKETBALL MODEL (Section 47) ──────────────────────────────────────

export interface BasketballMatchState extends SportsTelemetryMetadata {
  matchId: string
  sport: SportType.BASKETBALL
  competition: string
  homeTeam: string
  awayTeam: string
  homeScore: number
  awayScore: number
  quarter?: number
  clock?: string
  period?: string
  status: MatchStatus
  statusMessage: string
}

// ─── 4. TENNIS MODEL (Section 48) ──────────────────────────────────────────

export interface TennisMatchState extends SportsTelemetryMetadata {
  matchId: string
  sport: SportType.TENNIS
  tournament: string
  player1: string
  player2: string
  sets: Array<{ p1: number; p2: number }>
  currentSetGames?: { p1: number; p2: number }
  currentPoints?: { p1: string; p2: string }
  server?: string
  status: MatchStatus
  statusMessage: string
}

// ─── 5. BASEBALL MODEL (Section 49) ────────────────────────────────────────

export interface BaseballMatchState extends SportsTelemetryMetadata {
  matchId: string
  sport: SportType.BASEBALL
  competition: string
  homeTeam: string
  awayTeam: string
  homeRuns: number
  awayRuns: number
  inning?: number
  isTopInning?: boolean
  outs?: number
  status: MatchStatus
  statusMessage: string
}

// ─── Unified Normalized Sports Result ──────────────────────────────────────

export type SportsMatchState =
  | CricketMatchState
  | FootballMatchState
  | BasketballMatchState
  | TennisMatchState
  | BaseballMatchState

export interface SportsActionResult {
  handled: boolean
  success: boolean
  sport: SportType
  intent: SportsIntentCategory
  match?: SportsMatchState
  candidates?: SportsMatchState[]
  summary: string
  status: MatchStatus
  metadata: SportsTelemetryMetadata
  fallbackUsed: boolean
  error?: string
  latencyMs: number
}
