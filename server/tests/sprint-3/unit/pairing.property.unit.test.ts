import { describe, expect, it } from 'vitest'
import { pairRound, type PairingEntry } from '../../../src/domain/tournament/pairing.js'
import { maxRounds } from '../../../src/domain/tournament/rules.js'
import { activeEntries, maxGap, newSim, oracle, playRound, problemsWith, seeded } from '../../helpers/swiss.js'

// TEST-W-03 (U) · AC-W-03, BR-22, SD-14 · pairRound is a pure function, so it is tested on its own with fixed seeds
// (STS §1.3). The 1,000 generated tournaments check, in every round: no rematch, no second bye, every active entry paired
// exactly once, and the point gap of the matches. The gap is checked by an independent exhaustive search for rounds of up
// to 10 entries (helpers/swiss.ts): pairRound's largest gap must be the smallest one any valid pairing allows, with the bye
// where the rule puts it.
const SEED = 20261121

const entry = (id: number, points: number, order = id): PairingEntry => ({ id, points, order })
const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const tables = (entries: readonly PairingEntry[], history: Parameters<typeof pairRound>[1], seed = 1) =>
  pairRound(entries, history, seed)?.map((m) => `${m.table}: ${m.a}${m.b === null ? ' bye' : ` v ${m.b}`}`)

describe('TEST-W-03 (U) pairRound, round 1: a seeded shuffle (Behaviour 6)', () => {
  const entries = ids(8).map((id) => entry(id, 0))

  it('pairs every entry once on tables 1 … 4, whatever the seed', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const pairing = pairRound(entries, [], seed)!
      expect(pairing, `seed ${seed}`).not.toBeNull()
      expect(problemsWith(entries, [], pairing, new Set()), `seed ${seed}`).toEqual([])
    }
  })

  it('the same entries and seed give the same pairing, in whatever order the entries are listed', () => {
    const first = pairRound(entries, [], 42)
    expect(pairRound(entries, [], 42)).toEqual(first)
    expect(pairRound([...entries].reverse(), [], 42)).toEqual(first)
  })

  it('different seeds give different pairings', () => {
    const pairings = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(pairRound(entries, [], i + 1))))
    expect(pairings.size).toBeGreaterThanOrEqual(6)
  })

  it('an odd field gives the bye to the last of the shuffle, on the last table; 5 entries make 3 tables', () => {
    const five = ids(5).map((id) => entry(id, 0))
    for (let seed = 1; seed <= 10; seed++) {
      const pairing = pairRound(five, [], seed)!
      expect(pairing, `seed ${seed}`).toHaveLength(3)
      expect(pairing[2]!.b, `seed ${seed}`).toBeNull()
      expect(problemsWith(five, [], pairing, new Set()), `seed ${seed}`).toEqual([])
    }
  })

  it('2 entries play each other; nobody is left over', () => {
    expect(tables([entry(1, 0), entry(2, 0)], [])?.length).toBe(1)
    const [only] = pairRound([entry(1, 0), entry(2, 0)], [], 7)!
    expect([only!.a, only!.b].sort()).toEqual([1, 2])
  })
})

describe('TEST-W-03 (U) pairRound, later rounds: by points from the top, never a rematch (Behaviour 6)', () => {
  it('6 entries after a round of decisive results: the three winners meet, one floats down, the losers meet', () => {
    // Round 1: 1 beat 2, 3 beat 4, 5 beat 6. Round 2 pairs 1 v 3; 5 floats to the best loser it has not met (2); 4 v 6.
    const entries = [entry(1, 3), entry(2, 0), entry(3, 3), entry(4, 0), entry(5, 3), entry(6, 0)]
    const history = [[{ a: 1, b: 2 }, { a: 3, b: 4 }, { a: 5, b: 6 }]]
    expect(tables(entries, history)).toEqual(['1: 1 v 3', '2: 5 v 2', '3: 4 v 6'])
  })

  it('the top entry takes the highest-placed entry it has not met, even if that is far down', () => {
    // 1 has met 2 and 3, so only 4 is left for 1; 2 v 3 have not met.
    const entries = [entry(1, 6), entry(2, 3), entry(3, 3), entry(4, 0)]
    const history = [[{ a: 1, b: 2 }, { a: 3, b: 4 }], [{ a: 1, b: 3 }, { a: 2, b: 4 }]]
    expect(tables(entries, history)).toEqual(['1: 1 v 4', '2: 2 v 3'])
  })

  it('with equal points the earlier registration is placed higher', () => {
    const entries = [entry(1, 3, 4), entry(2, 3, 3), entry(3, 3, 2), entry(4, 3, 1)]
    expect(tables(entries, [[{ a: 9, b: 8 }]])).toEqual(['1: 4 v 3', '2: 2 v 1'])
  })

  it('does not depend on the order the entries are listed in, and ignores the seed after round 1', () => {
    const entries = [entry(1, 3), entry(2, 0), entry(3, 3), entry(4, 0), entry(5, 3), entry(6, 0)]
    const history = [[{ a: 1, b: 2 }, { a: 3, b: 4 }, { a: 5, b: 6 }]]
    const expected = pairRound(entries, history, 1)
    expect(expected).not.toBeNull()
    expect(pairRound([...entries].reverse(), history, 99)).toEqual(expected)
  })

  it('an odd field: the bye goes to the lowest entry without one, and moves up when that entry had a bye', () => {
    const entries = [entry(1, 6), entry(2, 3), entry(3, 3), entry(4, 0), entry(5, 0)]
    // Nobody has had a bye (entry 5 met a player who has dropped): entry 5, the lowest, sits out.
    const noBye = [[{ a: 1, b: 2 }, { a: 3, b: 4 }, { a: 5, b: 9 }]]
    expect(pairRound(entries, noBye, 1)!.at(-1)).toEqual({ table: 3, a: 5, b: null })
    // Entry 5 had a bye in round 1, so the next lowest, entry 4, sits out.
    const fiveHadBye = [[{ a: 1, b: 2 }, { a: 3, b: 4 }, { a: 5, b: null }]]
    expect(pairRound(entries, fiveHadBye, 1)!.at(-1)).toEqual({ table: 3, a: 4, b: null })
  })

  it('a bye is moved up past an entry that would leave no rematch-free pairing', () => {
    // 1 and 2 have met. If 3, the lowest, sat out, 1 v 2 would be a rematch, so 2 sits out and 1 v 3 play.
    const entries = [entry(1, 3), entry(2, 0), entry(3, 0)]
    expect(tables(entries, [[{ a: 1, b: 2 }, { a: 3, b: 9 }]])).toEqual(['1: 1 v 3', '2: 2 bye'])
  })

  it('returns null when every pairing would be a rematch: a star left after drops', () => {
    // 1, 2 and 3 have all met each other; 4 only met players who dropped (5, 6). 4 is the only one the others can play.
    const history = [
      [{ a: 1, b: 2 }, { a: 3, b: 5 }, { a: 4, b: 6 }],
      [{ a: 1, b: 3 }, { a: 2, b: 6 }, { a: 4, b: 5 }],
      [{ a: 2, b: 3 }, { a: 1, b: 5 }, { a: 4, b: 6 }],
    ]
    expect(pairRound([entry(1, 3), entry(2, 3), entry(3, 3), entry(4, 0)], history, 1)).toBeNull()
  })

  it('returns null when everyone left has already had a bye', () => {
    const history = [[{ a: 1, b: null }, { a: 2, b: 3 }], [{ a: 2, b: null }, { a: 1, b: 3 }], [{ a: 3, b: null }, { a: 1, b: 2 }]]
    expect(pairRound([entry(1, 3), entry(2, 3), entry(3, 3)], history, 1)).toBeNull()
  })

  it('an entry that already met a dropped player is not held back by that history', () => {
    const entries = [entry(1, 3), entry(2, 3)]
    expect(tables(entries, [[{ a: 1, b: 9 }, { a: 2, b: 8 }]])).toEqual(['1: 1 v 2'])
  })
})

describe('TEST-W-03 (U) 1,000 generated tournaments (AC-W-03)', () => {
  it('2–64 entries, every allowed round count, random results and random drops: always a valid pairing with the smallest possible float', () => {
    const rng = seeded(SEED)
    let tournaments = 0
    let rounds = 0
    let oracleRounds = 0
    let withDrops = 0
    let oddRounds = 0

    for (let t = 0; t < 1000; t++) {
      // Half the tournaments are small, so the exhaustive check covers a lot of rounds.
      const n = rng() < 0.5 ? 2 + Math.floor(rng() * 9) : 11 + Math.floor(rng() * 54)
      const roundCount = 1 + Math.floor(rng() * maxRounds(n))
      const sim = newSim(ids(n))
      let dropped = false

      for (let r = 1; r <= roundCount; r++) {
        // A drop between rounds, only while at least 2 × roundCount + 1 entries stay in: then a rematch-free pairing exists
        // for every remaining round (Dirac's theorem, SD-14), as E-29 would also allow it.
        if (r > 1 && rng() < 0.3) {
          const active = activeEntries(sim)
          if (active.length - 1 >= 2 * roundCount + 1) {
            sim.dropped.add(active[Math.floor(rng() * active.length)]!.id)
            dropped = true
          }
        }
        const entries = activeEntries(sim)
        const pairing = pairRound(entries, sim.history, SEED + t * 131 + r)
        expect(pairing, `tournament ${t}: ${n} entries, round ${r} of ${roundCount}`).not.toBeNull()

        const problems = problemsWith(entries, sim.history, pairing!, sim.byes)
        expect(problems, `tournament ${t}, round ${r}`).toEqual([])
        if (entries.length % 2 === 1) oddRounds++

        if (r > 1 && entries.length <= 10) {
          const best = oracle(entries, sim.history, sim.byes)
          expect(best, `tournament ${t}, round ${r}: a pairing exists`).not.toBeNull()
          const bye = pairing!.find((m) => m.b === null)?.a ?? null
          expect(bye, `tournament ${t}, round ${r}: the bye`).toBe(best!.bye)
          expect(maxGap(pairing!, sim.points), `tournament ${t}, round ${r}: the largest point gap`).toBe(best!.gap)
          oracleRounds++
        }
        playRound(sim, pairing!, rng)
        rounds++
      }
      tournaments++
      if (dropped) withDrops++
    }

    expect(tournaments).toBe(1000)
    // The test must really have exercised drops, byes and the exhaustive check, not pass empty.
    expect(rounds).toBeGreaterThan(2000)
    expect(withDrops).toBeGreaterThan(50)
    expect(oddRounds).toBeGreaterThan(300)
    expect(oracleRounds).toBeGreaterThan(300)
  }, 120_000)
})
