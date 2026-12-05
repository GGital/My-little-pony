/**
 * Swiss pairing (Sprint 3 contracts §7 Behaviour 6, SDS SD-14, BR-22). `pairRound` is a pure function: the same entries,
 * history and seed always give the same pairing, and it never touches the database, the clock or `Math.random`.
 *
 * Round 1 is a seeded shuffle. Later rounds order the entries by points (then earlier registration) and pair from the
 * top: each entry takes the highest-placed entry it has not met, as long as the two are no further apart in points than
 * the round needs. That "needed" gap is the smallest one for which a pairing without a rematch exists at all, so an entry
 * floats down only as far as it has to (BR-22). With an odd field the bye goes to the lowest entry without one that still
 * leaves a pairing. When no pairing without a rematch exists the answer is `null`.
 */

/** One active player. `points` come from the matches so far; `order` is the registration order (smaller = earlier). */
export type PairingEntry = { id: number; points: number; order: number }
/** A played match: `b` is null for a bye. */
export type PastMatch = { a: number; b: number | null }
/** The matches of every round played so far, oldest round first. */
export type PairingHistory = ReadonlyArray<ReadonlyArray<PastMatch>>
/** A table of the new round, in table order. `b` is null for the bye, which gets the last table. */
export type PairedMatch = { table: number; a: number; b: number | null }

/** The seeded shuffle of round 1 (mulberry32 and Fisher–Yates), so a stored seed reproduces the pairing (D-35). */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** A maximum matching of a general graph (Edmonds' blossom algorithm). Returns, for each vertex, its partner or -1. */
function maxMatching(n: number, adj: readonly (readonly number[])[]): number[] {
  const match = new Array<number>(n).fill(-1)
  const parent = new Array<number>(n).fill(-1)
  const base = new Array<number>(n).fill(0)
  const inTree = new Array<boolean>(n).fill(false)
  const inBlossom = new Array<boolean>(n).fill(false)

  const lca = (x: number, y: number): number => {
    const seen = new Array<boolean>(n).fill(false)
    for (;;) {
      x = base[x]!
      seen[x] = true
      if (match[x] === -1) break
      x = parent[match[x]!]!
    }
    for (;;) {
      y = base[y]!
      if (seen[y]) return y
      y = parent[match[y]!]!
    }
  }
  const markPath = (v: number, b: number, child: number) => {
    while (base[v] !== b) {
      inBlossom[base[v]!] = true
      inBlossom[base[match[v]!]!] = true
      parent[v] = child
      child = match[v]!
      v = parent[match[v]!]!
    }
  }
  /** An augmenting path from `root`, as its last vertex, or -1. */
  const findPath = (root: number): number => {
    inTree.fill(false)
    parent.fill(-1)
    for (let i = 0; i < n; i++) base[i] = i
    inTree[root] = true
    const queue = [root]
    for (let head = 0; head < queue.length; head++) {
      const v = queue[head]!
      for (const to of adj[v]!) {
        if (base[v] === base[to] || match[v] === to) continue
        if (to === root || (match[to] !== -1 && parent[match[to]!] !== -1)) {
          const b = lca(v, to)
          inBlossom.fill(false)
          markPath(v, b, to)
          markPath(to, b, v)
          for (let i = 0; i < n; i++) {
            if (!inBlossom[base[i]!]) continue
            base[i] = b
            if (!inTree[i]) {
              inTree[i] = true
              queue.push(i)
            }
          }
        } else if (parent[to] === -1) {
          parent[to] = v
          if (match[to] === -1) return to
          inTree[match[to]!] = true
          queue.push(match[to]!)
        }
      }
    }
    return -1
  }

  // A greedy start leaves few vertices to augment, which is what keeps dense graphs fast.
  for (let v = 0; v < n; v++) {
    if (match[v] !== -1) continue
    for (const to of adj[v]!) {
      if (match[to] === -1) {
        match[v] = to
        match[to] = v
        break
      }
    }
  }
  for (let root = 0; root < n; root++) {
    if (match[root] !== -1) continue
    let v = findPath(root)
    while (v !== -1) {
      const pv = parent[v]!
      const next = match[pv]!
      match[v] = pv
      match[pv] = v
      v = next
    }
  }
  return match
}

/** How many tries the top-down search gets before the matching found by the blossom algorithm is used instead. */
const SEARCH_BUDGET = 20_000

/**
 * Pairs `list` (ordered best first, an even count) without a rematch and with the smallest possible largest point gap.
 * Returns index pairs [i, j] with i < j, ordered by i, or null when no pairing without a rematch exists.
 */
function pairEven(list: readonly PairingEntry[], metBy: ReadonlyMap<number, ReadonlySet<number>>): [number, number][] | null {
  const n = list.length
  if (n === 0) return []
  const unmet = (i: number, j: number) => !metBy.get(list[i]!.id)?.has(list[j]!.id)

  // The candidates for the largest gap: every difference of points between two entries that have not met.
  const gaps = new Set<number>()
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (unmet(i, j)) gaps.add(Math.abs(list[i]!.points - list[j]!.points))
  const sorted = [...gaps].sort((x, y) => x - y)

  const graphWithin = (gap: number) => {
    const adj: number[][] = Array.from({ length: n }, () => [])
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (unmet(i, j) && Math.abs(list[i]!.points - list[j]!.points) <= gap) {
          adj[i]!.push(j)
          adj[j]!.push(i)
        }
      }
    }
    return adj
  }
  const perfect = (gap: number) => {
    const adj = graphWithin(gap)
    const match = maxMatching(n, adj)
    return match.every((m) => m !== -1) ? { adj, match } : null
  }

  if (sorted.length === 0 || !perfect(sorted.at(-1)!)) return null
  let lo = 0
  let hi = sorted.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (perfect(sorted[mid]!)) hi = mid
    else lo = mid + 1
  }
  const { adj, match } = perfect(sorted[lo]!)!

  // Top-down: the best-placed entry still free takes the highest-placed partner it can have, backing up when that
  // strands someone. A budget guards the rare case of a long dead end; the matching above is then used as it is.
  const used = new Array<boolean>(n).fill(false)
  const pairs: [number, number][] = []
  let budget = SEARCH_BUDGET
  const search = (): boolean => {
    let i = 0
    while (i < n && used[i]) i++
    if (i === n) return true
    if (--budget < 0) return false
    used[i] = true
    for (const j of adj[i]!) {
      if (j < i || used[j]) continue
      used[j] = true
      pairs.push([i, j])
      if (search()) return true
      pairs.pop()
      used[j] = false
    }
    used[i] = false
    return false
  }
  if (search()) return pairs
  const fallback: [number, number][] = []
  for (let i = 0; i < n; i++) if (match[i]! > i) fallback.push([i, match[i]!])
  return fallback
}

/** Pairs the next round of the active `entries`, or returns null when no pairing without a rematch exists. */
export function pairRound(entries: readonly PairingEntry[], history: PairingHistory, seed: number): PairedMatch[] | null {
  if (entries.length === 0) return []

  const metBy = new Map<number, Set<number>>()
  const hadBye = new Set<number>()
  const meet = (x: number, y: number) => {
    if (!metBy.has(x)) metBy.set(x, new Set())
    metBy.get(x)!.add(y)
  }
  for (const round of history) {
    for (const m of round) {
      if (m.b === null) hadBye.add(m.a)
      else {
        meet(m.a, m.b)
        meet(m.b, m.a)
      }
    }
  }

  const ranking =
    history.length === 0
      ? shuffled([...entries].sort((x, y) => x.order - y.order || x.id - y.id), seed)
      : [...entries].sort((x, y) => y.points - x.points || x.order - y.order || x.id - y.id)

  // Odd field: the lowest entry without a bye sits out, and the next one up if that leaves no pairing.
  const byes = ranking.length % 2 === 1 ? [...ranking].reverse().filter((e) => !hadBye.has(e.id)) : [null]
  for (const bye of byes) {
    const list = bye === null ? ranking : ranking.filter((e) => e !== bye)
    const pairs = pairEven(list, metBy)
    if (!pairs) continue
    const matches: PairedMatch[] = pairs.map(([i, j], t) => ({ table: t + 1, a: list[i]!.id, b: list[j]!.id }))
    if (bye !== null) matches.push({ table: matches.length + 1, a: bye.id, b: null })
    return matches
  }
  return null
}
