/**
 * Feature-W rules (Sprint 3 contracts §7; BR-21, BR-22, D-31). Pure functions of the facts and a time, so the boundaries
 * are unit-tested exactly (TEST-W-02, W-04). Callers pass the server clock's now() (NFR-11).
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

/**
 * The most rounds BR-21 allows for `entries` players: half of the count rounded up to even. Up to that many rounds,
 * every player has met at most half of the field minus one others, so a pairing without a rematch always exists (SD-14).
 */
export function maxRounds(entries: number): number {
  return Math.ceil(entries / 2)
}

/** The default number of rounds for `entries` players: ⌈log₂ n⌉, the rounds a Swiss event needs to find one winner. */
export function defaultRounds(entries: number): number {
  let rounds = 0
  while (2 ** rounds < entries) rounds++
  return rounds
}

/** E-26 in contract order: cancelled → not a tournament → started → in progress → players → rounds (§7 Rules). */
export function decideStart(facts: StartFacts, at: Date): StartDecision {
  if (facts.status === 'CANCELLED') return { code: 'ALREADY_CANCELLED' }
  if (facts.type !== 'TOURNAMENT') return { code: 'NOT_A_TOURNAMENT' }
  if (facts.tournamentStatus !== 'NOT_STARTED') return { code: 'TOURNAMENT_STARTED' }
  // In progress is startAt ≤ now < endAt (§0.1, D-26).
  if (at.getTime() < facts.startAt.getTime() || at.getTime() >= facts.endAt.getTime()) return { code: 'EVENT_NOT_IN_PROGRESS' }
  if (facts.checkedIn < 2) return { code: 'NOT_ENOUGH_PLAYERS' }
  const rounds = facts.rounds ?? defaultRounds(facts.checkedIn)
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > maxRounds(facts.checkedIn)) return { code: 'ROUNDS_OUT_OF_RANGE' }
  return { code: 'OK', rounds }
}

/** A match with its result, for the standings. `b` null is a bye; the counts are null until reported. */
export type MatchFact = { a: number; b: number | null; aWins: number | null; bWins: number | null; draws: number | null }
export type StandingEntry = { id: number; order: number; dropped: boolean }
export type StandingRow = { rank: number; id: number; points: number; wins: number; losses: number; draws: number; dropped: boolean }

/**
 * Match points (win 3, draw 1, loss 0, a bye is a win) and the order of play: points, then the earlier registration. A
 * match is won by the side with more games; equal games are a drawn match, 1–1–1 included. Dropped entries keep their row
 * and their place (FR-37). The tiebreakers OMW%, GW% and OGW% are in standings.ts (Feature-X).
 */
export function computeStandings(entries: readonly StandingEntry[], matches: readonly MatchFact[]): StandingRow[] {
  const record = new Map(entries.map((e) => [e.id, { wins: 0, losses: 0, draws: 0 }]))
  for (const m of matches) {
    const a = record.get(m.a)
    if (!a) continue
    if (m.b === null) {
      a.wins++ // a bye is a win
      continue
    }
    if (m.aWins === null || m.bWins === null) continue // not reported yet
    const b = record.get(m.b)
    if (!b) continue
    if (m.aWins > m.bWins) {
      a.wins++
      b.losses++
    } else if (m.aWins < m.bWins) {
      b.wins++
      a.losses++
    } else {
      a.draws++
      b.draws++
    }
  }
  return entries
    .map((e) => {
      const r = record.get(e.id)!
      return { order: e.order, id: e.id, points: r.wins * 3 + r.draws, wins: r.wins, losses: r.losses, draws: r.draws, dropped: e.dropped }
    })
    .sort((x, y) => y.points - x.points || x.order - y.order)
    .map(({ order: _order, ...row }, i) => ({ rank: i + 1, ...row }))
}

/** The body of E-28 as it arrives: anything, until `validateResult` has looked at it. */
export type ResultInput = { aWins?: unknown; bWins?: unknown; draws?: unknown }
export type ResultCounts = { aWins: number; bWins: number; draws: number }
export type ResultCheck = { ok: true; value: ResultCounts } | { ok: false; field: 'aWins' | 'bWins' | 'draws'; message: string }

/**
 * BR-23: each count is a whole number from 0 to 3, and the games played add up to 1 … 5. The first field that is wrong
 * is named; a total outside 1 … 5 is reported on `draws` (Sprint 3 contracts §8, "Rules, validation, boundaries").
 */
export function validateResult(input: ResultInput): ResultCheck {
  for (const field of ['aWins', 'bWins', 'draws'] as const) {
    const v = input[field]
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 3) {
      return { ok: false, field, message: 'Enter a whole number from 0 to 3.' }
    }
  }
  const value = { aWins: input.aWins as number, bWins: input.bWins as number, draws: input.draws as number }
  const total = value.aWins + value.bWins + value.draws
  if (total < 1 || total > 5) return { ok: false, field: 'draws', message: 'Enter between 1 and 5 games.' }
  return { ok: true, value }
}

/** Match points of one match: win 3, draw 1, loss 0. The side with more games wins; equal games, 1–1–1 included, are a draw. */
export function matchPoints({ aWins, bWins }: ResultCounts): { a: number; b: number } {
  if (aWins > bWins) return { a: 3, b: 0 }
  if (aWins < bWins) return { a: 0, b: 3 }
  return { a: 1, b: 1 }
}
