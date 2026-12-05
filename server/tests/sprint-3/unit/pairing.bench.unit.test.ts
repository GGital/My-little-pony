import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { pairRound } from '../../../src/domain/tournament/pairing.js'
import { activeEntries, newSim, playRound, problemsWith, seeded } from '../../helpers/swiss.js'

// TEST-W-07 (U) · AC-W-07, NFR-18 · 256 entries with 8 rounds of generated history, round 9 timed 20 times. The rounds
// cap of E-26 (BR-21) is not involved: pairRound is called directly, as the AC says ("cap lifted for the benchmark only").
const SEED = 20261121
const RUNS = 20
const LIMIT_MS = 1000

/** A tournament of `n` entries played for `rounds` rounds with the engine itself and random results. */
function played(n: number, rounds: number) {
  const rng = seeded(SEED + n)
  const sim = newSim(Array.from({ length: n }, (_, i) => i + 1))
  for (let r = 1; r <= rounds; r++) {
    const pairing = pairRound(activeEntries(sim), sim.history, SEED + r)
    expect(pairing, `building round ${r}`).not.toBeNull()
    playRound(sim, pairing!, rng)
  }
  return sim
}

describe.each([
  ['256 entries (even)', 256],
  ['255 entries (odd, so a bye)', 255],
])('TEST-W-07 (U) pairRound for round 9 with %s and 8 rounds of history (AC-W-07, NFR-18)', (_label, n) => {
  it(`takes a median and a maximum under ${LIMIT_MS} ms over ${RUNS} runs, and the pairing is valid`, () => {
    const sim = played(n, 8)
    const entries = activeEntries(sim)
    const times: number[] = []
    let pairing = null
    for (let run = 0; run < RUNS; run++) {
      const start = performance.now()
      pairing = pairRound(entries, sim.history, SEED + 9)
      times.push(performance.now() - start)
    }
    times.sort((x, y) => x - y)
    const median = (times[RUNS / 2 - 1]! + times[RUNS / 2]!) / 2
    expect(pairing).not.toBeNull()
    expect(median, `median ${median.toFixed(1)} ms`).toBeLessThan(LIMIT_MS)
    expect(times.at(-1)!, `maximum ${times.at(-1)!.toFixed(1)} ms`).toBeLessThan(LIMIT_MS)
    expect(problemsWith(entries, sim.history, pairing!, sim.byes)).toEqual([])
    expect(pairing).toHaveLength(Math.ceil(n / 2))
  }, 60_000)
})
