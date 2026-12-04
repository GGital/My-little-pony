/**
 * Swiss pairing (Sprint 3 contracts §7 Behaviour 6, SDS SD-14, BR-22). Stub for the red run (S3-10): the real engine
 * arrives in the green commit.
 */
/** One active player. `points` come from the matches so far; `order` is the registration order (smaller = earlier). */
export type PairingEntry = { id: number; points: number; order: number }
/** A played match: `b` is null for a bye. */
export type PastMatch = { a: number; b: number | null }
/** The matches of every round played so far, oldest round first. */
export type PairingHistory = ReadonlyArray<ReadonlyArray<PastMatch>>
/** A table of the new round, in table order. `b` is null for the bye, which gets the last table. */
export type PairedMatch = { table: number; a: number; b: number | null }

/** Pairs the next round of the active `entries`, or returns null when no pairing without a rematch exists. */
export function pairRound(_entries: readonly PairingEntry[], _history: PairingHistory, _seed: number): PairedMatch[] | null {
  return null
}
