import { describe, expect, it } from 'vitest'
import type { MatchFact, StandingEntry } from '../../../src/domain/tournament/rules.js'
import { standings } from '../../../src/domain/tournament/standings.js'

// TEST-X-03 (U) · AC-X-03, BR-24, D-34 · Feature-X standings (Sprint 3 contracts §8 Behaviour 2).
// The fixture is STS §1.3: 5 players A–E registered in that order, D drops after round 2. The expected values are
// computed here from exact fractions, independently of the code under test, and also written out in the STS.
const [A, B, C, D, E] = [1, 2, 3, 4, 5]
const entries: StandingEntry[] = [A, B, C, D, E].map((id, i) => ({ id, order: i + 1, dropped: id === D }))
const m = (a: number, b: number | null, aWins: number, bWins: number, draws: number): MatchFact => ({ a, b, aWins, bWins, draws })
const FIXTURE: MatchFact[] = [
  m(A, B, 2, 0, 0), m(C, D, 1, 1, 1), m(E, null, 2, 0, 0), // round 1
  m(A, E, 2, 1, 0), m(C, B, 2, 0, 0), m(D, null, 2, 0, 0), // round 2
  m(A, C, 0, 2, 0), m(E, B, 2, 1, 0), // round 3 (D dropped)
]

/** Exact fraction arithmetic by BigInt, so nothing in the expected table is a rounded float. */
type Fr = [bigint, bigint]
const fr = (n: number, d: number): Fr => [BigInt(n), BigInt(d)]
const add = ([a, b]: Fr, [c, d]: Fr): Fr => [a * d + c * b, b * d]
const THIRD = fr(1, 3)
const atLeastThird = (x: Fr): Fr => (x[0] * 3n < x[1] ? THIRD : x)
const mean = (xs: Fr[]): Fr => xs.reduce(add, fr(0, 1)).map((v, i) => (i === 0 ? v : v * BigInt(xs.length))) as Fr
const pct = ([n, d]: Fr) => Number((Number((n * 10_000_000n * 100n) / d) / 10_000_000).toFixed(4))

describe('TEST-X-03 (U) standings with the tiebreakers, STS §1.3', () => {
  const ranked = standings(entries, FIXTURE)
  const row = (id: number) => ranked.find((r) => r.id === id)!

  it('orders the rows C, A, E, D, B and numbers them 1 … 5', () => {
    expect(ranked.map((r) => [r.rank, r.id])).toEqual([[1, C], [2, A], [3, E], [4, D], [5, B]])
  })

  it('gives points and W–L–D, a bye being a win and a drawn match a draw', () => {
    expect(ranked.map((r) => [r.id, r.points, r.wins, r.losses, r.draws])).toEqual([
      [C, 7, 2, 0, 1], [A, 6, 2, 1, 0], [E, 6, 2, 1, 0], [D, 4, 1, 0, 1], [B, 0, 0, 3, 0],
    ])
  })

  it('matches the hand-computed OMW%, GW% and OGW% to 4 decimal places', () => {
    const expected: Record<number, [number, number, number]> = {
      [C]: [55.5556, 76.1905, 52.381],
      [A]: [59.2593, 57.1429, 57.3413],
      [E]: [50.0, 62.5, 45.2381],
      [D]: [77.7778, 66.6667, 76.1905],
      [B]: [70.3704, 33.3333, 65.2778],
    }
    for (const [id, [omw, gw, ogw]] of Object.entries(expected)) {
      const r = row(Number(id))
      expect([r.omw, r.gw, r.ogw], `player ${id}`).toEqual([omw, gw, ogw])
    }
  })

  it('breaks the tie of A and E on points by OMW% (59.26 over 50.00)', () => {
    expect(row(A).points).toBe(row(E).points)
    expect(row(A).rank).toBeLessThan(row(E).rank)
  })

  it('floors a player\'s own percentage at 1/3 when used for opponents: B is 0 points but counts as 33.3333%', () => {
    // E's opponents are A (6/9) and B (floored to 1/3); a bye is left out: (2/3 + 1/3) / 2 = 1/2 exactly.
    expect(pct(mean([atLeastThird(fr(6, 9)), atLeastThird(fr(0, 9))]))).toBe(50)
    expect(row(E).omw).toBe(50)
    expect(row(B).gw).toBe(33.3333) // 3/21 floored to 1/3
  })

  it('keeps a dropped player in the table with their place', () => {
    expect(row(D).dropped).toBe(true)
    expect(row(D).rank).toBe(4)
  })

  it('does not depend on the order the entries or matches are given in', () => {
    expect(standings([...entries].reverse(), [...FIXTURE].reverse())).toEqual(ranked)
  })

  it('an unreported match counts for nobody, and a player with no match has the 1/3 floor', () => {
    const rows = standings(entries.slice(0, 2), [m(A, B, 0, 0, 0)].map((x) => ({ ...x, aWins: null, bWins: null, draws: null })))
    expect(rows.map((r) => [r.points, r.omw, r.gw, r.ogw])).toEqual([[0, 33.3333, 33.3333, 33.3333], [0, 33.3333, 33.3333, 33.3333]])
  })
})
