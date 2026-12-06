import type { MatchFact, StandingEntry, StandingRow } from './rules.js'

/** STUB (S3-11 red commit): the tiebreakers are not computed yet. */
export type RankedStanding = StandingRow & { omw: number; gw: number; ogw: number }

export function standings(_entries: readonly StandingEntry[], _matches: readonly MatchFact[]): RankedStanding[] {
  return []
}
