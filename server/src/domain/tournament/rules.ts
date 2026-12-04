/**
 * Feature-W rules (Sprint 3 contracts §7; BR-21, BR-22, D-31). Pure functions of the facts and a time, so the boundaries
 * are unit-tested exactly (TEST-W-02). Stub for the red run (S3-10): the real rules arrive in the green commit.
 */
export type StartFacts = {
  type: 'CASUAL' | 'TOURNAMENT' | 'RELEASE'
  status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'
  tournamentStatus: 'NOT_STARTED' | 'RUNNING' | 'FINISHED' | null
  startAt: Date
  endAt: Date
  /** `CHECKED_IN` registrations. */
  checkedIn: number
  /** The `rounds` the owner asked for; absent means the default. */
  rounds?: number
}
export type StartRejection =
  | 'ALREADY_CANCELLED'
  | 'NOT_A_TOURNAMENT'
  | 'TOURNAMENT_STARTED'
  | 'EVENT_NOT_IN_PROGRESS'
  | 'NOT_ENOUGH_PLAYERS'
  | 'ROUNDS_OUT_OF_RANGE'
export type StartDecision = { code: 'OK'; rounds: number } | { code: StartRejection }

/** The most rounds BR-21 allows for `entries` players: half of the count rounded up to even. */
export function maxRounds(_entries: number): number {
  return 0
}
/** The default number of rounds for `entries` players: ⌈log₂ n⌉. */
export function defaultRounds(_entries: number): number {
  return 0
}
/** E-26 in contract order: cancelled → not a tournament → started → in progress → players → rounds. */
export function decideStart(_facts: StartFacts, _at: Date): StartDecision {
  return { code: 'OK', rounds: 0 }
}

/** A match with its result, for the standings. `b` null is a bye; the counts are null until reported. */
export type MatchFact = { a: number; b: number | null; aWins: number | null; bWins: number | null; draws: number | null }
export type StandingEntry = { id: number; order: number; dropped: boolean }
export type StandingRow = { rank: number; id: number; points: number; wins: number; losses: number; draws: number; dropped: boolean }

/** Match points (win 3, draw 1, loss 0, a bye is a win) and the order of play, dropped entries included (FR-37). */
export function computeStandings(_entries: readonly StandingEntry[], _matches: readonly MatchFact[]): StandingRow[] {
  return []
}
