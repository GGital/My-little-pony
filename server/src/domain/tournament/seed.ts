import { randomInt } from 'node:crypto'

/**
 * Where each round's pairing seed comes from (Sprint 3 contracts §7 Behaviour 2, D-35): a new random seed, stored on the
 * round so the same pairing can be reproduced. Tests fix it, as they fix the clock, to get the same tournament every run.
 */
let source: (() => number) | null = null

export function newSeed(): number {
  return source ? source() : randomInt(1, 2 ** 31 - 1)
}

/** Fixes the seed. Tests only: refuses outside NODE_ENV=test. */
export function setSeedSource(next: () => number): void {
  if (process.env.NODE_ENV !== 'test') throw new Error('setSeedSource() is only allowed when NODE_ENV=test')
  source = next
}

export function resetSeedSource(): void {
  source = null
}
