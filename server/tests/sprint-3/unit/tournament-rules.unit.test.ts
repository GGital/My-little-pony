import { describe, expect, it } from 'vitest'
import { computeStandings, decideStart, defaultRounds, matchPoints, maxRounds, validateResult, type MatchFact, type StartFacts } from '../../../src/domain/tournament/rules.js'

// TEST-W-02 (U) · AC-W-02, BR-21 · Feature-W rules (Sprint 3 contracts §7 Behaviour 2, "Rules, validation, boundaries").
// E-26 checks in a fixed order, so each case below sets only the fact it is about and leaves the rest allowed.
const MIN = 60_000
const S = new Date('2030-03-01T09:00:00.000Z') // start
const E = new Date('2030-03-01T14:00:00.000Z') // end
const at = (base: Date, minutes: number) => new Date(base.getTime() + minutes * MIN)

/** A started, published tournament with 4 checked-in players, "now" in the middle of the event. */
const ok: StartFacts = { type: 'TOURNAMENT', status: 'PUBLISHED', tournamentStatus: 'NOT_STARTED', startAt: S, endAt: E, checkedIn: 4 }
const NOW = at(S, 30)

describe('TEST-W-02 (U) maxRounds and defaultRounds (BR-21, SD-14)', () => {
  it.each([
    [2, 1], [3, 2], [4, 2], [5, 3], [6, 3], [7, 4], [8, 4], [9, 5], [16, 8], [64, 32], [255, 128], [256, 128],
  ])('maxRounds(%i) = %i: half of the count rounded up to even', (entries, expected) => {
    expect(maxRounds(entries)).toBe(expected)
  })

  it.each([
    [2, 1], [3, 2], [4, 2], [5, 3], [6, 3], [8, 3], [9, 4], [16, 4], [17, 5], [64, 6], [65, 7], [256, 8],
  ])('defaultRounds(%i) = ⌈log₂ n⌉ = %i', (entries, expected) => {
    expect(defaultRounds(entries)).toBe(expected)
  })

  it('the default never exceeds the maximum, for every field from 2 to 300 players', () => {
    for (let n = 2; n <= 300; n++) expect(defaultRounds(n), `n = ${n}`).toBeLessThanOrEqual(maxRounds(n))
  })
})

describe('TEST-W-02 (U) decideStart: one case per rejection, in contract order (AC-W-02)', () => {
  it('a started, published tournament with 4 players is allowed; the default is 2 rounds', () => {
    expect(decideStart(ok, NOW)).toEqual({ code: 'OK', rounds: 2 })
  })

  it('a cancelled event is ALREADY_CANCELLED, whatever else is wrong', () => {
    expect(decideStart({ ...ok, status: 'CANCELLED' }, NOW)).toEqual({ code: 'ALREADY_CANCELLED' })
    expect(decideStart({ ...ok, status: 'CANCELLED', type: 'CASUAL', tournamentStatus: null, checkedIn: 0 }, at(S, -90))).toEqual({
      code: 'ALREADY_CANCELLED',
    })
  })

  it.each(['CASUAL', 'RELEASE'] as const)('a %s event is NOT_A_TOURNAMENT, even before it starts or with nobody checked in', (type) => {
    const facts = { ...ok, type, tournamentStatus: null }
    expect(decideStart(facts, NOW)).toEqual({ code: 'NOT_A_TOURNAMENT' })
    expect(decideStart({ ...facts, checkedIn: 0 }, at(S, -90))).toEqual({ code: 'NOT_A_TOURNAMENT' })
  })

  it.each(['RUNNING', 'FINISHED'] as const)('a %s tournament is TOURNAMENT_STARTED, ahead of the other checks', (tournamentStatus) => {
    expect(decideStart({ ...ok, tournamentStatus }, NOW)).toEqual({ code: 'TOURNAMENT_STARTED' })
    expect(decideStart({ ...ok, tournamentStatus, checkedIn: 0 }, at(E, 10))).toEqual({ code: 'TOURNAMENT_STARTED' })
  })

  it.each([
    ['one minute before the start', at(S, -1), 'EVENT_NOT_IN_PROGRESS'],
    ['an hour before the start', at(S, -60), 'EVENT_NOT_IN_PROGRESS'],
    ['exactly at the start (started: startAt ≤ now)', S, 'OK'],
    ['one millisecond before the end', new Date(E.getTime() - 1), 'OK'],
    ['exactly at the end (ended: now ≥ endAt)', E, 'EVENT_NOT_IN_PROGRESS'],
    ['an hour after the end', at(E, 60), 'EVENT_NOT_IN_PROGRESS'],
  ])('%s → %s (D-26)', (_label, now, code) => {
    expect(decideStart(ok, now).code).toBe(code)
  })

  it('an event that is not in progress is reported before the player count', () => {
    expect(decideStart({ ...ok, checkedIn: 0 }, at(S, -5))).toEqual({ code: 'EVENT_NOT_IN_PROGRESS' })
  })

  it.each([
    [0, 'NOT_ENOUGH_PLAYERS'],
    [1, 'NOT_ENOUGH_PLAYERS'],
    [2, 'OK'],
    [3, 'OK'],
  ])('%i checked-in players → %s', (checkedIn, code) => {
    expect(decideStart({ ...ok, checkedIn }, NOW).code).toBe(code)
  })

  it('the player count is reported before the rounds', () => {
    expect(decideStart({ ...ok, checkedIn: 1, rounds: 99 }, NOW)).toEqual({ code: 'NOT_ENOUGH_PLAYERS' })
  })

  it.each([
    [0, 'ROUNDS_OUT_OF_RANGE'],
    [-1, 'ROUNDS_OUT_OF_RANGE'],
    [3, 'ROUNDS_OUT_OF_RANGE'], // 4 players: the maximum is 4 ÷ 2 = 2
    [1, 'OK'],
    [2, 'OK'],
  ])('4 players, rounds %i → %s (AC-W-02)', (rounds, code) => {
    const decision = decideStart({ ...ok, rounds }, NOW)
    expect(decision.code).toBe(code)
    if (decision.code === 'OK') expect(decision.rounds).toBe(rounds)
  })

  it('without rounds the default is used: 5 players → 3, 2 players → 1, 9 players → 4', () => {
    expect(decideStart({ ...ok, checkedIn: 5 }, NOW)).toEqual({ code: 'OK', rounds: 3 })
    expect(decideStart({ ...ok, checkedIn: 2 }, NOW)).toEqual({ code: 'OK', rounds: 1 })
    expect(decideStart({ ...ok, checkedIn: 9 }, NOW)).toEqual({ code: 'OK', rounds: 4 })
  })

  it('5 players allow up to 3 rounds (6 ÷ 2), not 4', () => {
    expect(decideStart({ ...ok, checkedIn: 5, rounds: 3 }, NOW)).toEqual({ code: 'OK', rounds: 3 })
    expect(decideStart({ ...ok, checkedIn: 5, rounds: 4 }, NOW)).toEqual({ code: 'ROUNDS_OUT_OF_RANGE' })
  })
})

// The order of play: match points (win 3, draw 1, loss 0, a bye is a win), then the earlier registration (`order`). The
// tiebreakers OMW%, GW% and OGW% come with Feature-X (S3-11). A dropped entry keeps its row (FR-37).
const m = (a: number, b: number | null, aWins: number | null, bWins: number | null, draws: number | null): MatchFact => ({ a, b, aWins, bWins, draws })
const E1 = { id: 1, order: 1, dropped: false }
const E2 = { id: 2, order: 2, dropped: false }
const E3 = { id: 3, order: 3, dropped: false }
const E4 = { id: 4, order: 4, dropped: false }

describe('TEST-W-04 (U) computeStandings: points, record and order (FR-33, FR-37)', () => {
  it('2–1–0 is a win for A, 0–2–0 a win for B, 1–1–1 a draw for both: 3/0, 0/3 and 1/1', () => {
    const rows = computeStandings([E1, E2, E3, E4], [m(1, 2, 2, 1, 0), m(3, 4, 0, 2, 0)])
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect([byId[1]!.points, byId[2]!.points, byId[3]!.points, byId[4]!.points]).toEqual([3, 0, 0, 3])
    expect(computeStandings([E1, E2], [m(1, 2, 1, 1, 1)]).map((r) => [r.id, r.points, r.draws])).toEqual([[1, 1, 1], [2, 1, 1]])
  })

  it('a bye is a win: 3 points and a win for the entry that had it', () => {
    const [row] = computeStandings([E1], [m(1, null, 2, 0, 0)])
    expect(row).toMatchObject({ id: 1, points: 3, wins: 1, losses: 0, draws: 0 })
  })

  it('counts wins, losses and draws over several rounds', () => {
    const rows = computeStandings([E1, E2, E3], [m(1, 2, 2, 0, 0), m(1, 3, 1, 1, 1), m(2, 3, 0, 2, 0), m(2, null, 2, 0, 0)])
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(byId[1]).toMatchObject({ points: 4, wins: 1, losses: 0, draws: 1 })
    expect(byId[2]).toMatchObject({ points: 3, wins: 1, losses: 2, draws: 0 })
    expect(byId[3]).toMatchObject({ points: 4, wins: 1, losses: 0, draws: 1 })
  })

  it('an unreported match counts for nothing', () => {
    const rows = computeStandings([E1, E2], [m(1, 2, null, null, null)])
    expect(rows.map((r) => [r.points, r.wins, r.losses, r.draws])).toEqual([[0, 0, 0, 0], [0, 0, 0, 0]])
  })

  it('orders by points, then by the earlier registration, and numbers every row 1 … n (no shared ranks)', () => {
    const rows = computeStandings([E3, E1, E4, E2], [m(1, 2, 0, 2, 0), m(3, 4, 2, 0, 0)])
    expect(rows.map((r) => [r.rank, r.id, r.points])).toEqual([
      [1, 2, 3],
      [2, 3, 3],
      [3, 1, 0],
      [4, 4, 0],
    ])
  })

  it('does not depend on the order the entries are given in', () => {
    const matches = [m(1, 2, 2, 0, 0), m(3, 4, 1, 1, 1)]
    expect(computeStandings([E4, E3, E2, E1], matches)).toEqual(computeStandings([E1, E2, E3, E4], matches))
  })

  it('a dropped entry keeps its row, its points and its place, and says so', () => {
    const rows = computeStandings([E1, { ...E2, dropped: true }], [m(2, 1, 2, 0, 0)])
    expect(rows).toEqual([
      { rank: 1, id: 2, points: 3, wins: 1, losses: 0, draws: 0, dropped: true },
      { rank: 2, id: 1, points: 0, wins: 0, losses: 1, draws: 0, dropped: false },
    ])
  })

  it('an entry with no match yet has 0 points and sorts by registration', () => {
    expect(computeStandings([E2, E1], []).map((r) => [r.rank, r.id, r.points])).toEqual([[1, 1, 0], [2, 2, 0]])
  })
})

// TEST-X-01 (U) · AC-X-01, FR-34, BR-23 · Feature-X result rules (Sprint 3 contracts §8, "Rules, validation, boundaries").
describe('TEST-X-01 (U) validateResult', () => {
  const good = (aWins: number, bWins: number, draws: number) => ({ ok: true, value: { aWins, bWins, draws } })
  it('accepts the AC bodies 2–1–0, 0–2–0 and 1–1–1, and the edges 3–0–0 and 3–2–0', () => {
    for (const [a, b, d] of [[2, 1, 0], [0, 2, 0], [1, 1, 1], [3, 0, 0], [3, 2, 0], [0, 0, 1], [1, 1, 3]] as const) {
      expect(validateResult({ aWins: a, bWins: b, draws: d })).toEqual(good(a, b, d))
    }
  })
  it('rejects a total of 6 games, and a total of 0, on draws', () => {
    expect(validateResult({ aWins: 3, bWins: 3, draws: 0 })).toEqual({ ok: false, field: 'draws', message: 'Enter between 1 and 5 games.' })
    expect(validateResult({ aWins: 0, bWins: 0, draws: 0 })).toEqual({ ok: false, field: 'draws', message: 'Enter between 1 and 5 games.' })
    expect(validateResult({ aWins: 3, bWins: 3, draws: 3 })).toMatchObject({ ok: false, field: 'draws' })
  })
  it('rejects a negative, a fractional, a missing, a text and an over-3 value on that field', () => {
    expect(validateResult({ aWins: 2, bWins: -1, draws: 0 })).toMatchObject({ ok: false, field: 'bWins' })
    expect(validateResult({ aWins: 1.5, bWins: 0, draws: 0 })).toMatchObject({ ok: false, field: 'aWins' })
    expect(validateResult({ aWins: 2, bWins: 0 })).toMatchObject({ ok: false, field: 'draws' })
    expect(validateResult({ bWins: 0, draws: 0 })).toMatchObject({ ok: false, field: 'aWins' })
    expect(validateResult({ aWins: '2', bWins: 0, draws: 0 })).toMatchObject({ ok: false, field: 'aWins' })
    expect(validateResult({ aWins: 4, bWins: 0, draws: 0 })).toMatchObject({ ok: false, field: 'aWins' })
    expect(validateResult({ aWins: 0, bWins: 0, draws: 4 })).toMatchObject({ ok: false, field: 'draws' })
    expect(validateResult({ aWins: null, bWins: 0, draws: 1 })).toMatchObject({ ok: false, field: 'aWins' })
  })
})

describe('TEST-X-01 (U) matchPoints', () => {
  it('is 3/0 for 2–1–0, 0/3 for 0–2–0 and 1/1 for 1–1–1 (equal games are a draw)', () => {
    expect(matchPoints({ aWins: 2, bWins: 1, draws: 0 })).toEqual({ a: 3, b: 0 })
    expect(matchPoints({ aWins: 0, bWins: 2, draws: 0 })).toEqual({ a: 0, b: 3 })
    expect(matchPoints({ aWins: 1, bWins: 1, draws: 1 })).toEqual({ a: 1, b: 1 })
    expect(matchPoints({ aWins: 0, bWins: 0, draws: 2 })).toEqual({ a: 1, b: 1 })
  })
})
