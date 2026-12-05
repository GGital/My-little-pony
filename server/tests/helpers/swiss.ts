import type { PairedMatch, PairingEntry, PairingHistory, PastMatch } from '../../src/domain/tournament/pairing.js'

/**
 * Helpers for the Swiss pairing tests (TEST-W-03, TEST-W-07): a seeded random source, a simulated tournament, and checks
 * that are written independently of `pairRound` (STS §1.1 rule 3).
 */

/** A small seeded generator (mulberry32), so the 1,000 generated tournaments are the same on every run. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Sim = {
  /** Every entry that ever played, with its points so far. */
  points: Map<number, number>
  dropped: Set<number>
  history: PastMatch[][]
  byes: Set<number>
}
export const newSim = (ids: number[]): Sim => ({ points: new Map(ids.map((id) => [id, 0])), dropped: new Set(), history: [], byes: new Set() })

/** The active entries as pairRound wants them: `order` is the position in the original list. */
export const activeEntries = (sim: Sim): PairingEntry[] =>
  [...sim.points].filter(([id]) => !sim.dropped.has(id)).map(([id, points]) => ({ id, points, order: id }))

/** Plays a paired round with random results: win for either side, or a draw (match points 3 / 1). A bye is a win. */
export function playRound(sim: Sim, matches: PairedMatch[], rng: () => number): void {
  sim.history.push(matches.map((m) => ({ a: m.a, b: m.b })))
  for (const m of matches) {
    if (m.b === null) {
      sim.points.set(m.a, sim.points.get(m.a)! + 3)
      sim.byes.add(m.a)
      continue
    }
    const roll = rng()
    if (roll < 0.4) sim.points.set(m.a, sim.points.get(m.a)! + 3)
    else if (roll < 0.8) sim.points.set(m.b, sim.points.get(m.b)! + 3)
    else {
      sim.points.set(m.a, sim.points.get(m.a)! + 1)
      sim.points.set(m.b, sim.points.get(m.b)! + 1)
    }
  }
}

const key = (x: number, y: number) => (x < y ? `${x}:${y}` : `${y}:${x}`)
export const metPairs = (history: PairingHistory): Set<string> =>
  new Set(history.flatMap((round) => round.filter((m) => m.b !== null).map((m) => key(m.a, m.b!))))

/** The invariants of a pairing that need no knowledge of how it was made. Returns the problems found (empty = valid). */
export function problemsWith(entries: readonly PairingEntry[], history: PairingHistory, pairing: readonly PairedMatch[], byes: ReadonlySet<number>): string[] {
  const problems: string[] = []
  const met = metPairs(history)
  const seen = new Map<number, number>()
  for (const m of pairing) {
    for (const id of [m.a, m.b]) if (id !== null) seen.set(id, (seen.get(id) ?? 0) + 1)
    if (m.b !== null && met.has(key(m.a, m.b))) problems.push(`rematch ${m.a} v ${m.b}`)
    if (m.b === null && byes.has(m.a)) problems.push(`second bye for ${m.a}`)
    if (m.b === m.a) problems.push(`${m.a} plays itself`)
  }
  for (const e of entries) if (seen.get(e.id) !== 1) problems.push(`entry ${e.id} appears ${seen.get(e.id) ?? 0} times`)
  for (const id of seen.keys()) if (!entries.some((e) => e.id === id)) problems.push(`unknown or dropped entry ${id} is paired`)
  const byeCount = pairing.filter((m) => m.b === null).length
  if (byeCount !== entries.length % 2) problems.push(`${byeCount} byes for ${entries.length} entries`)
  const tables = pairing.map((m) => m.table)
  if (tables.some((t, i) => t !== i + 1)) problems.push(`tables are not 1 … ${pairing.length} in order: ${tables.join(',')}`)
  if (pairing.some((m, i) => m.b === null && i !== pairing.length - 1)) problems.push('the bye is not on the last table')
  return problems
}

/** The largest point difference between two paired entries (a bye has none). */
export function maxGap(pairing: readonly PairedMatch[], points: ReadonlyMap<number, number>): number {
  return pairing.reduce((worst, m) => (m.b === null ? worst : Math.max(worst, Math.abs(points.get(m.a)! - points.get(m.b)!))), 0)
}

/**
 * An independent, exhaustive check for small rounds (≤ 10 entries): which entry should get the bye (the lowest-ranked one
 * without a bye that still leaves a rematch-free pairing), and the smallest possible largest point gap over every valid
 * pairing of the rest. `null` when no rematch-free pairing exists at all.
 */
export function oracle(entries: readonly PairingEntry[], history: PairingHistory, byes: ReadonlySet<number>): { bye: number | null; gap: number } | null {
  const met = metPairs(history)
  const ranking = [...entries].sort((x, y) => y.points - x.points || x.order - y.order)
  const points = new Map(entries.map((e) => [e.id, e.points]))
  const candidates = ranking.length % 2 === 1 ? [...ranking].reverse().filter((e) => !byes.has(e.id)).map((e) => e.id) : [null]
  for (const bye of candidates) {
    const rest = ranking.map((e) => e.id).filter((id) => id !== bye)
    let best = Infinity
    const search = (left: number[], worst: number) => {
      if (worst >= best) return
      if (left.length === 0) {
        best = worst
        return
      }
      const [first, ...others] = left
      for (const other of others) {
        if (met.has(key(first!, other))) continue
        search(others.filter((x) => x !== other), Math.max(worst, Math.abs(points.get(first!)! - points.get(other)!)))
      }
    }
    search(rest, 0)
    if (best !== Infinity) return { bye, gap: best }
  }
  return null
}
