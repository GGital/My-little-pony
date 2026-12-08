import type { MatchFact, StandingEntry, StandingRow } from './rules.js'

/**
 * Feature-X standings with the tiebreakers (Sprint 3 contracts §8 Behaviour 2; BR-24, D-34). Computed when read from the
 * stored results, in exact fractions so that ties are real ties, and compared unrounded.
 *
 * - Match win % (MW%) of a player: match points ÷ (3 × matches played), never below 1/3.
 * - GW%: game points (3 per game won, 1 per drawn game) ÷ (3 × games played), never below 1/3.
 * - OMW%: the mean MW% of the opponents the player really met; OGW%: the mean of their GW%.
 * - A bye is a 2–0 win for the player who had it, so it counts in their own record, but it is not an opponent: it is left
 *   out of the figures of the player who had it.
 *
 * Order: points, then OMW%, GW%, OGW%, then the earlier registration. Dropped entries keep their row and their place.
 */
export type RankedStanding = StandingRow & {
  /** Percentages 0 … 100 to four decimal places; the screen shows one. */
  omw: number
  gw: number
  ogw: number
}

type Fraction = { n: number; d: number }
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
const frac = (n: number, d: number): Fraction => {
  const g = gcd(n, d) || 1
  return { n: n / g, d: d / g }
}
const add = (x: Fraction, y: Fraction) => frac(x.n * y.d + y.n * x.d, x.d * y.d)
const compare = (x: Fraction, y: Fraction) => x.n * y.d - y.n * x.d
const THIRD = frac(1, 3)
const floored = (x: Fraction) => (compare(x, THIRD) < 0 ? THIRD : x)
const mean = (xs: Fraction[]) => {
  if (xs.length === 0) return THIRD
  const sum = xs.reduce(add, frac(0, 1))
  return frac(sum.n, sum.d * xs.length)
}
const percent = (x: Fraction) => Number(((x.n / x.d) * 100).toFixed(4))

type Tally = { wins: number; losses: number; draws: number; matches: number; gamePoints: number; games: number; opponents: number[] }

export function standings(entries: readonly StandingEntry[], matches: readonly MatchFact[]): RankedStanding[] {
  const tally = new Map<number, Tally>(entries.map((e) => [e.id, { wins: 0, losses: 0, draws: 0, matches: 0, gamePoints: 0, games: 0, opponents: [] }]))
  for (const m of matches) {
    const a = tally.get(m.a)
    if (!a || m.aWins === null || m.bWins === null || m.draws === null) continue // not reported yet
    const b = m.b === null ? undefined : tally.get(m.b)
    if (m.b !== null && !b) continue
    const played = m.aWins + m.bWins + m.draws
    a.matches++
    a.games += played
    a.gamePoints += m.aWins * 3 + m.draws
    if (b) {
      b.matches++
      b.games += played
      b.gamePoints += m.bWins * 3 + m.draws
      a.opponents.push(m.b!)
      b.opponents.push(m.a)
    }
    if (m.b === null || m.aWins > m.bWins) {
      a.wins++
      if (b) b.losses++
    } else if (m.aWins < m.bWins) {
      b!.wins++
      a.losses++
    } else {
      a.draws++
      b!.draws++
    }
  }

  const points = (t: Tally) => t.wins * 3 + t.draws
  const mw = (t: Tally) => floored(t.matches === 0 ? THIRD : frac(points(t), 3 * t.matches))
  const gw = (t: Tally) => floored(t.games === 0 ? THIRD : frac(t.gamePoints, 3 * t.games))
  const rows = entries.map((e) => {
    const t = tally.get(e.id)!
    const opponents = t.opponents.map((id) => tally.get(id)!)
    return {
      order: e.order,
      id: e.id,
      dropped: e.dropped,
      wins: t.wins,
      losses: t.losses,
      draws: t.draws,
      points: points(t),
      omw: mean(opponents.map(mw)),
      gw: gw(t),
      ogw: mean(opponents.map(gw)),
    }
  })
  return rows
    .sort((x, y) => y.points - x.points || compare(y.omw, x.omw) || compare(y.gw, x.gw) || compare(y.ogw, x.ogw) || x.order - y.order)
    .map((r, i) => ({
      rank: i + 1,
      id: r.id,
      points: r.points,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
      dropped: r.dropped,
      omw: percent(r.omw),
      gw: percent(r.gw),
      ogw: percent(r.ogw),
    }))
}
