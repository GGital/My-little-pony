import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { resetNow, setNow } from '../../src/clock.js'
import { pairRound } from '../../src/domain/tournament/pairing.js'
import { resetSeedSource, setSeedSource } from '../../src/domain/tournament/seed.js'
import { TEST_ORIGIN, makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb, tableCounts } from '../helpers/db.js'
import { metPairs, oracle, problemsWith } from '../helpers/swiss.js'

// Feature-W, E-26 start, E-27 pair the next round, E-29 drop, E-31 read (Sprint 3 contracts §7, §0.4; BR-21, BR-22, D-31,
// D-35). STS §2.7: TEST-W-01, W-02, W-04, W-05 (I). The pure rules are in unit/, the race in
// tournament.concurrency.api.test.ts. Results are entered straight into the table here: E-28 is Feature-X (S3-11). Every
// count is compared with an independent read of the tables (STS §1.1 rule 3).
const app = makeApp()
const SEED_PASSWORD = 'test-only-seed-password'
const MIN = 60_000
const HOUR = 60 * MIN
const T = new Date('2030-03-01T10:00:00.000Z') // 17:00 Bangkok
const START = new Date(T.getTime() - 30 * MIN) // the tournaments started half an hour ago
const END = new Date(START.getTime() + 5 * HOUR)
const FOREIGN = 'https://evil.example'
const MISSING = 999999

const cookies = { quantum: '', dragon: '', mint: '' }
const ids = { quantum: 0, dragon: 0 }
let players: number[] = []

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}

type Opts = { cookie?: string; origin?: string | null; body?: unknown }
function post(path: string, { cookie, origin = TEST_ORIGIN, body = {} }: Opts = {}) {
  const req = request(app).post(path)
  if (origin) req.set('Origin', origin)
  if (cookie) req.set('Cookie', cookie)
  return body === undefined ? req : req.send(body as object)
}
const start = (eventId: number | string, o: Opts = {}) => post(`/api/organizer/events/${eventId}/tournament/start`, { cookie: cookies.dragon, ...o })
const nextRound = (eventId: number | string, o: Opts = {}) => post(`/api/organizer/events/${eventId}/tournament/rounds`, { cookie: cookies.dragon, ...o })
const drop = (entryId: number | string, o: Opts = {}) => post(`/api/organizer/tournament-entries/${entryId}/drop`, { cookie: cookies.dragon, ...o })
/** E-31. `null` is a visitor (no cookie); no argument is the owner. */
const view = (eventId: number | string, cookie: string | null = cookies.dragon) => {
  const req = request(app).get(`/api/organizer/events/${eventId}/tournament`)
  return cookie ? req.set('Cookie', cookie) : req
}

let n = 0
type Make = { owner?: 'dragon' | 'quantum'; type?: 'CASUAL' | 'TOURNAMENT'; status?: 'PUBLISHED' | 'CANCELLED'; startAt?: Date; checkedIn?: number; registered?: number }
/**
 * An event written straight to the database (CH-13 forbids E-06 starts this close; STS §1.3), with `checkedIn` CHECKED_IN
 * and then `registered` REGISTERED players, registered one second apart so the registration order is known.
 */
async function makeTournament({ owner = 'dragon', type = 'TOURNAMENT', status = 'PUBLISHED', startAt = START, checkedIn = 0, registered = 0 }: Make = {}) {
  const organizerId = ids[owner]
  const event = await prisma.event.create({
    data: {
      organizerId,
      title: `Tournament test ${++n}`,
      type,
      format: 'CONSTRUCTED',
      venueName: 'Dragon Test',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt: new Date(startAt.getTime() + 5 * HOUR),
      capacity: 32,
      status,
      publishedAt: new Date(startAt.getTime() - 14 * 24 * HOUR),
      ...(status === 'CANCELLED' ? { cancelledAt: T, cancelledById: organizerId, cancelReason: 'Store closed for repairs.' } : {}),
    },
  })
  const base = T.getTime() - 3 * 24 * HOUR
  const regs: { id: number; participantId: number; status: string }[] = []
  for (let i = 0; i < checkedIn + registered; i++) {
    const isIn = i < checkedIn
    regs.push(
      await prisma.registration.create({
        data: {
          eventId: event.id,
          participantId: players[i]!,
          status: isIn ? 'CHECKED_IN' : 'REGISTERED',
          createdAt: new Date(base + i * 1000),
          ...(isIn ? { checkedInAt: new Date(startAt.getTime() + 5 * MIN), checkedInById: organizerId } : {}),
        },
      }),
    )
  }
  return { event, regs }
}

/**
 * A RUNNING tournament written straight to the database from a list of rounds, each a list of [position, position | null]
 * tables (positions are 1-based among the entries; null is a bye). Every table is reported as 2–0 for its first player
 * unless `open` names a round to leave without results. The rounds can be any history, even an impossible one: that is
 * how a position the engine would never create is built.
 */
async function runningFixture(o: { n: number; rounds: number; history: [number, number | null][][]; open?: number; dropped?: number[] }) {
  const { event, regs } = await makeTournament({ checkedIn: o.n })
  await prisma.event.update({ where: { id: event.id }, data: { tournamentStatus: 'RUNNING', tournamentRounds: o.rounds } })
  const entries: number[] = []
  for (const reg of regs) entries.push((await prisma.tournamentEntry.create({ data: { eventId: event.id, registrationId: reg.id } })).id)
  for (const [i, tables] of o.history.entries()) {
    const round = await prisma.tournamentRound.create({ data: { eventId: event.id, number: i + 1, seed: 1, pairedAt: T, pairedById: ids.dragon } })
    for (const [t, [a, b]] of tables.entries()) {
      const reported = b === null || o.open !== i + 1
      await prisma.match.create({
        data: {
          roundId: round.id,
          table: t + 1,
          entryAId: entries[a - 1]!,
          entryBId: b === null ? null : entries[b - 1]!,
          ...(reported ? { aWins: 2, bWins: 0, draws: 0 } : {}),
          ...(reported && b !== null ? { reportedAt: T, reportedById: ids.dragon } : {}),
        },
      })
    }
  }
  for (const position of o.dropped ?? []) {
    await prisma.tournamentEntry.update({ where: { id: entries[position - 1]! }, data: { droppedAt: T, droppedAfterRound: o.history.length } })
  }
  return { event, entries }
}

/** What the tables say, read independently of the code under test: entries, rounds, matches, and the event's fields. */
async function tournamentState(eventId: number) {
  const [event, entries, rounds, changes] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { tournamentStatus: true, tournamentRounds: true, tournamentFinishedAt: true } }),
    prisma.tournamentEntry.findMany({ where: { eventId }, include: { registration: true }, orderBy: { id: 'asc' } }),
    prisma.tournamentRound.findMany({ where: { eventId }, include: { matches: { orderBy: { table: 'asc' } } }, orderBy: { number: 'asc' } }),
    prisma.eventChange.findMany({ where: { eventId }, orderBy: { id: 'asc' } }),
  ])
  return { event, entries, rounds, changes }
}
/** The same, as one comparable value, for "nothing changes". */
const fingerprint = async (eventId: number) => JSON.stringify(await tournamentState(eventId))

/** Points of every entry from the stored results (win 3, draw 1, a bye is a win), read from the tables. */
async function pointsOf(eventId: number) {
  const { entries, rounds } = await tournamentState(eventId)
  const points = new Map(entries.map((e) => [e.id, 0]))
  for (const round of rounds) {
    for (const m of round.matches) {
      if (m.aWins === null || m.bWins === null) continue
      if (m.entryBId === null || m.aWins > m.bWins) points.set(m.entryAId, points.get(m.entryAId)! + 3)
      else if (m.bWins > m.aWins) points.set(m.entryBId, points.get(m.entryBId)! + 3)
      else {
        points.set(m.entryAId, points.get(m.entryAId)! + 1)
        points.set(m.entryBId, points.get(m.entryBId)! + 1)
      }
    }
  }
  return points
}
/** The inputs of the pairing oracle for the next round, built from the tables: the active entries, history and byes. */
async function nextRoundInputs(eventId: number) {
  const { entries, rounds } = await tournamentState(eventId)
  const points = await pointsOf(eventId)
  const order = new Map([...entries].sort((x, y) => x.registration.createdAt.getTime() - y.registration.createdAt.getTime() || x.registrationId - y.registrationId).map((e, i) => [e.id, i + 1]))
  const active = entries.filter((e) => e.droppedAt === null).map((e) => ({ id: e.id, points: points.get(e.id)!, order: order.get(e.id)! }))
  const history = rounds.map((r) => r.matches.map((m) => ({ a: m.entryAId, b: m.entryBId })))
  const byes = new Set(rounds.flatMap((r) => r.matches.filter((m) => m.entryBId === null).map((m) => m.entryAId)))
  return { active, history, byes }
}
/** Reports every open match of a round as a win for its first player. */
async function finishRound(eventId: number, number: number) {
  const round = await prisma.tournamentRound.findUniqueOrThrow({ where: { eventId_number: { eventId, number } }, include: { matches: true } })
  for (const m of round.matches.filter((x) => x.aWins === null)) {
    await prisma.match.update({ where: { id: m.id }, data: { aWins: 2, bWins: 0, draws: 0, reportedAt: T, reportedById: ids.dragon } })
  }
}

beforeAll(async () => {
  await resetDb()
  await seed(prisma, SEED_PASSWORD)
  // Sign in on the fixed clock: a session made on the real clock has expired by T (2030).
  setNow(T)
  cookies.quantum = await sessionFor('quantum@organizer.example')
  cookies.dragon = await sessionFor('dragon@organizer.example')
  cookies.mint = await sessionFor('mint@player.example')
  ids.quantum = (await prisma.user.findUniqueOrThrow({ where: { email: 'quantum@organizer.example' } })).id
  ids.dragon = (await prisma.user.findUniqueOrThrow({ where: { email: 'dragon@organizer.example' } })).id
  await prisma.user.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({
      email: `w-player-${i + 1}@test.example`,
      displayName: `W Player ${i + 1}`,
      passwordHash: 'scrypt$test',
      role: 'PARTICIPANT' as const,
    })),
  })
  players = (await prisma.user.findMany({ where: { email: { startsWith: 'w-player-' } }, orderBy: { id: 'asc' }, select: { id: true } })).map((u) => u.id)
}, 120_000)
afterEach(() => {
  setNow(T)
  resetSeedSource()
})
afterAll(async () => {
  resetNow()
  await prisma.$disconnect()
})

describe('TEST-W-01 (I) · AC-W-01, FR-32, BR-21, D-31, D-35: starting a tournament', () => {
  it('5 checked in, 2 registered: 201 with exactly the 5 checked-in as entries, 3 rounds, 3 tables with one bye stored 2–0–0', async () => {
    setSeedSource(() => 777)
    const { event, regs } = await makeTournament({ checkedIn: 5, registered: 2 })
    const res = await start(event.id)
    expect(res.status).toBe(201)

    const state = await tournamentState(event.id)
    expect(state.entries.map((e) => e.registrationId).sort((x, y) => x - y)).toEqual(regs.slice(0, 5).map((r) => r.id))
    expect(state.entries.some((e) => regs.slice(5).some((r) => r.id === e.registrationId))).toBe(false)
    expect(state.event).toMatchObject({ tournamentStatus: 'RUNNING', tournamentRounds: 3, tournamentFinishedAt: null })

    expect(state.rounds).toHaveLength(1)
    const round = state.rounds[0]!
    expect([round.number, round.seed, round.pairedById, round.pairedAt.toISOString()]).toEqual([1, 777, ids.dragon, T.toISOString()])
    expect(round.matches).toHaveLength(3)
    expect(round.matches.map((m) => m.table)).toEqual([1, 2, 3])
    const byes = round.matches.filter((m) => m.entryBId === null)
    expect(byes).toHaveLength(1)
    expect(byes[0]).toMatchObject({ table: 3, aWins: 2, bWins: 0, draws: 0, reportedAt: null, reportedById: null })
    for (const m of round.matches.filter((x) => x.entryBId !== null)) expect([m.aWins, m.bWins, m.draws]).toEqual([null, null, null])

    const seen = round.matches.flatMap((m) => [m.entryAId, m.entryBId]).filter((x): x is number => x !== null)
    expect([...seen].sort((x, y) => x - y)).toEqual(state.entries.map((e) => e.id))
  })

  it('the stored seed reproduces the same pairings when pairRound is called again with the same entries (D-35)', async () => {
    setSeedSource(() => 31337)
    const { event } = await makeTournament({ checkedIn: 5, registered: 2 })
    expect((await start(event.id)).status).toBe(201)
    const { entries, rounds } = await tournamentState(event.id)
    const order = [...entries].sort((x, y) => x.registration.createdAt.getTime() - y.registration.createdAt.getTime() || x.registrationId - y.registrationId)
    const again = pairRound(order.map((e, i) => ({ id: e.id, points: 0, order: i + 1 })), [], rounds[0]!.seed)!
    expect(again).toEqual(rounds[0]!.matches.map((m) => ({ table: m.table, a: m.entryAId, b: m.entryBId })))
  })

  it('without a fixed source each start draws its own seed, so two tournaments of the same players are paired differently', async () => {
    const seeds = new Set<number>()
    for (let i = 0; i < 4; i++) {
      const { event } = await makeTournament({ checkedIn: 8 })
      expect((await start(event.id)).status).toBe(201)
      seeds.add((await tournamentState(event.id)).rounds[0]!.seed)
    }
    expect(seeds.size).toBeGreaterThan(1)
  })

  it('writes one EventChange, status NOT_STARTED → RUNNING, by the owner, at the server time', async () => {
    const { event } = await makeTournament({ checkedIn: 4 })
    expect((await start(event.id)).status).toBe(201)
    const { changes } = await tournamentState(event.id)
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ field: 'status', oldValue: 'NOT_STARTED', newValue: 'RUNNING', changedById: ids.dragon, registrationId: null })
    expect(changes[0]!.changedAt.toISOString()).toBe(T.toISOString())
  })

  it('the rounds asked for are stored, and an absent body works like {}', async () => {
    const a = await makeTournament({ checkedIn: 9 })
    expect((await start(a.event.id, { body: { rounds: 5 } })).status).toBe(201) // 9 players: up to 10 ÷ 2 = 5
    expect((await tournamentState(a.event.id)).event.tournamentRounds).toBe(5)
    const b = await makeTournament({ checkedIn: 9 })
    expect((await start(b.event.id, { body: undefined })).status).toBe(201)
    expect((await tournamentState(b.event.id)).event.tournamentRounds).toBe(4) // ⌈log₂ 9⌉
  })

  it('the response is the TournamentView: the round-1 tables with names and the standings, and no email or participant id (BR-16)', async () => {
    setSeedSource(() => 777)
    const { event } = await makeTournament({ checkedIn: 5 })
    const res = await start(event.id)
    expect(Object.keys(res.body).sort()).toEqual(
      ['candidates', 'currentRound', 'defaultRounds', 'event', 'matches', 'maxRounds', 'roundComplete', 'rounds', 'standings', 'status', 'winner'],
    )
    expect(res.body).toMatchObject({ status: 'RUNNING', rounds: 3, currentRound: 1, roundComplete: false, candidates: [] })
    expect(res.body.event).toMatchObject({ id: event.id, type: 'TOURNAMENT' })
    expect(res.body.matches).toHaveLength(3)
    expect(Object.keys(res.body.matches[0]).sort()).toEqual(['a', 'b', 'id', 'result', 'table'])
    expect(Object.keys(res.body.matches[0].a).sort()).toEqual(['displayName', 'entryId'])
    expect(res.body.matches[2].b).toBeNull()
    expect(res.body.matches[2].result).toEqual({ aWins: 2, bWins: 0, draws: 0 })
    expect(res.body.matches[0].result).toBeNull()
    expect(res.body.standings).toHaveLength(5)
    expect(Object.keys(res.body.standings[0]).sort()).toEqual(['displayName', 'draws', 'dropped', 'entryId', 'gw', 'losses', 'ogw', 'omw', 'points', 'rank', 'wins'])
    expect(res.body.standings.map((s: { rank: number }) => s.rank)).toEqual([1, 2, 3, 4, 5])
    expect(res.body.standings[0]).toMatchObject({ points: 3, wins: 1 }) // the bye is a win: the player with it leads
    expect(JSON.stringify(res.body)).not.toMatch(/@|participantId|registrationId/)
  })

  it('E-31 before the start lists the checked-in players, with the default and the most rounds; after it, the same view as E-26', async () => {
    const { event, regs } = await makeTournament({ checkedIn: 5, registered: 2 })
    const before = await view(event.id)
    expect(before.status).toBe(200)
    expect(before.body).toMatchObject({ status: 'NOT_STARTED', rounds: null, maxRounds: 3, defaultRounds: 3, currentRound: null, roundComplete: null, matches: [], standings: [] })
    expect(before.body.candidates.map((c: { registrationId: number }) => c.registrationId)).toEqual(regs.slice(0, 5).map((r) => r.id))
    expect(before.body.candidates[0]).toEqual({ registrationId: regs[0]!.id, displayName: 'W Player 1' })

    const started = await start(event.id)
    expect((await view(event.id)).body).toEqual(started.body)
  })

  it('E-31 before the start with fewer than 2 checked in: no rounds to choose yet', async () => {
    const { event } = await makeTournament({ checkedIn: 1, registered: 3 })
    const res = await view(event.id)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ status: 'NOT_STARTED', maxRounds: null, defaultRounds: null })
    expect(res.body.candidates).toHaveLength(1)
  })

  it('E-31 on a cancelled tournament still answers (the owner can read it)', async () => {
    const { event } = await makeTournament({ checkedIn: 3, status: 'CANCELLED' })
    expect((await view(event.id)).status).toBe(200)
  })
})

describe('TEST-W-02 (I) · AC-W-02, BR-21: what E-26 refuses, and that nothing is created', () => {
  it('CASUAL → 409 NOT_A_TOURNAMENT; cancelled → 409 ALREADY_CANCELLED; before startAt → 409 EVENT_NOT_IN_PROGRESS; 1 checked in → 409 NOT_ENOUGH_PLAYERS; already RUNNING → 409 TOURNAMENT_STARTED', async () => {
    const casual = await makeTournament({ type: 'CASUAL', checkedIn: 4 })
    const cancelled = await makeTournament({ status: 'CANCELLED', checkedIn: 4 })
    const early = await makeTournament({ startAt: new Date(T.getTime() + HOUR), checkedIn: 4 })
    const alone = await makeTournament({ checkedIn: 1, registered: 5 })
    const running = await makeTournament({ checkedIn: 4 })
    await prisma.event.update({ where: { id: running.event.id }, data: { tournamentStatus: 'RUNNING', tournamentRounds: 2 } })

    const cases: [string, number, string][] = [
      ['CASUAL', casual.event.id, 'NOT_A_TOURNAMENT'],
      ['cancelled', cancelled.event.id, 'ALREADY_CANCELLED'],
      ['before the start', early.event.id, 'EVENT_NOT_IN_PROGRESS'],
      ['1 checked in', alone.event.id, 'NOT_ENOUGH_PLAYERS'],
      ['RUNNING', running.event.id, 'TOURNAMENT_STARTED'],
    ]
    for (const [label, eventId, code] of cases) {
      const before = await fingerprint(eventId)
      const counts = await tableCounts()
      const res = await start(eventId)
      expect([label, res.status, res.body.error?.code]).toEqual([label, 409, code])
      expect(await fingerprint(eventId), label).toBe(before)
      expect(await tableCounts(), label).toEqual(counts)
    }
  })

  it('an event that has ended is not in progress (D-26): 409 EVENT_NOT_IN_PROGRESS', async () => {
    const { event } = await makeTournament({ startAt: new Date(T.getTime() - 6 * HOUR), checkedIn: 4 })
    const res = await start(event.id)
    expect([res.status, res.body.error?.code]).toEqual([409, 'EVENT_NOT_IN_PROGRESS'])
  })

  it('exactly at startAt it has started: 201; one millisecond before: 409', async () => {
    const a = await makeTournament({ checkedIn: 3 })
    setNow(a.event.startAt)
    expect((await start(a.event.id)).status).toBe(201)
    const b = await makeTournament({ checkedIn: 3 })
    setNow(new Date(b.event.startAt.getTime() - 1))
    expect((await start(b.event.id)).body.error?.code).toBe('EVENT_NOT_IN_PROGRESS')
  })

  it('a 4-player tournament: rounds 0 and 3 are 422 ROUNDS_OUT_OF_RANGE naming "rounds"; 2 is 201 (the most is 4 ÷ 2)', async () => {
    const { event } = await makeTournament({ checkedIn: 4 })
    for (const rounds of [0, 3, -1, 100]) {
      const before = await fingerprint(event.id)
      const counts = await tableCounts()
      const res = await start(event.id, { body: { rounds } })
      expect([rounds, res.status, res.body.error?.code]).toEqual([rounds, 422, 'ROUNDS_OUT_OF_RANGE'])
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(['rounds'])
      expect(await fingerprint(event.id), `rounds ${rounds}`).toBe(before)
      expect(await tableCounts(), `rounds ${rounds}`).toEqual(counts)
    }
    const ok = await start(event.id, { body: { rounds: 2 } })
    expect([ok.status, ok.body.rounds]).toEqual([201, 2])
  })

  it('a body that is not {rounds?: whole number} is 400 VALIDATION_FAILED and creates nothing', async () => {
    const { event } = await makeTournament({ checkedIn: 4 })
    for (const body of [{ rounds: '2' }, { rounds: 2.5 }, { rounds: null }, { rounds: 2, extra: 1 }, { organizerId: 1 }]) {
      const before = await fingerprint(event.id)
      const res = await start(event.id, { body })
      expect([JSON.stringify(body), res.status, res.body.error?.code]).toEqual([JSON.stringify(body), 400, 'VALIDATION_FAILED'])
      expect(await fingerprint(event.id)).toBe(before)
    }
  })

  it('the order of the checks: path 400 → missing event 404 → cancelled → not a tournament → started → in progress → players → rounds', async () => {
    expect((await start('abc')).body.error?.code).toBe('INVALID_PATH_PARAMETER')
    expect((await start(MISSING)).body.error?.code).toBe('EVENT_NOT_FOUND')
    // Everything wrong at once: the cancelled event answers ALREADY_CANCELLED, before its type, start, players and rounds.
    const worst = await makeTournament({ status: 'CANCELLED', type: 'CASUAL', startAt: new Date(T.getTime() + HOUR), checkedIn: 0 })
    expect((await start(worst.event.id, { body: { rounds: 99 } })).body.error?.code).toBe('ALREADY_CANCELLED')
    const casual = await makeTournament({ type: 'CASUAL', startAt: new Date(T.getTime() + HOUR), checkedIn: 0 })
    expect((await start(casual.event.id, { body: { rounds: 99 } })).body.error?.code).toBe('NOT_A_TOURNAMENT')
    const few = await makeTournament({ checkedIn: 1 })
    expect((await start(few.event.id, { body: { rounds: 99 } })).body.error?.code).toBe('NOT_ENOUGH_PLAYERS')
  })
})

describe('TEST-W-04 (I) · AC-W-04, FR-33, FR-37: the next round, and drops', () => {
  it('a 6-player tournament: ROUND_NOT_COMPLETE with a result missing; then round 2 by points with no rematch; a drop leaves round 3 and stays in the standings; then NO_ROUNDS_LEFT', async () => {
    setSeedSource(() => 424242)
    const { event } = await makeTournament({ checkedIn: 6 })
    const started = await start(event.id)
    expect([started.status, started.body.rounds]).toEqual([201, 3])

    // Round 1: every table but the last is reported (A wins). E-27 refuses and creates nothing.
    const round1 = (await tournamentState(event.id)).rounds[0]!
    for (const m of round1.matches.slice(0, 2)) {
      await prisma.match.update({ where: { id: m.id }, data: { aWins: 2, bWins: 0, draws: 0, reportedAt: T, reportedById: ids.dragon } })
    }
    const before = await fingerprint(event.id)
    const refused = await nextRound(event.id)
    expect([refused.status, refused.body.error?.code]).toEqual([409, 'ROUND_NOT_COMPLETE'])
    expect(await fingerprint(event.id)).toBe(before)

    // The last result arrives: round 2 is paired by points, nobody meets twice.
    await finishRound(event.id, 1)
    const points = await pointsOf(event.id)
    const second = await nextRound(event.id)
    expect([second.status, second.body.currentRound]).toEqual([201, 2])
    const state = await tournamentState(event.id)
    expect(state.rounds).toHaveLength(2)
    const round2 = state.rounds[1]!
    expect(round2.matches).toHaveLength(3)
    const { active, history, byes } = await nextRoundInputs(event.id)
    const problems = problemsWith(
      active,
      history.slice(0, 1),
      round2.matches.map((m) => ({ table: m.table, a: m.entryAId, b: m.entryBId })),
      byes,
    )
    expect(problems).toEqual([])
    const crossings = round2.matches.filter((m) => points.get(m.entryAId) !== points.get(m.entryBId!))
    expect(crossings, 'three winners and three losers: exactly one float').toHaveLength(1)
    expect(second.body.matches).toHaveLength(3)

    // Round 2 is played; one entry drops. The engine and the independent search must agree on every entry tried.
    await finishRound(event.id, 2)
    const inputs = await nextRoundInputs(event.id)
    let dropped: number | null = null
    for (const candidate of inputs.active) {
      const feasible = oracle(inputs.active.filter((e) => e.id !== candidate.id), inputs.history, inputs.byes) !== null
      const res = await drop(candidate.id)
      if (res.status === 200) {
        expect(feasible, `entry ${candidate.id} was dropped, so a pairing must exist`).toBe(true)
        dropped = candidate.id
        break
      }
      expect([res.status, res.body.error?.code]).toEqual([409, 'PAIRING_IMPOSSIBLE'])
      expect(feasible, `entry ${candidate.id} was refused, so no pairing may exist`).toBe(false)
    }
    expect(dropped, 'at least one entry can drop').not.toBeNull()
    const entry = await prisma.tournamentEntry.findUniqueOrThrow({ where: { id: dropped! } })
    expect([entry.droppedAt?.toISOString(), entry.droppedAfterRound]).toEqual([T.toISOString(), 2])

    const third = await nextRound(event.id)
    expect([third.status, third.body.currentRound]).toEqual([201, 3])
    const round3 = (await tournamentState(event.id)).rounds[2]!
    const paired = round3.matches.flatMap((m) => [m.entryAId, m.entryBId]).filter((x): x is number => x !== null)
    expect(paired).toHaveLength(5)
    expect(paired).not.toContain(dropped)
    expect(round3.matches.filter((m) => m.entryBId === null)).toHaveLength(1)
    const met = metPairs((await nextRoundInputs(event.id)).history.slice(0, 2))
    for (const m of round3.matches.filter((x) => x.entryBId !== null)) {
      expect(met.has([m.entryAId, m.entryBId!].sort((x, y) => x - y).join(':')), `rematch ${m.entryAId} v ${m.entryBId}`).toBe(false)
    }
    // The dropped entry is still in the standings, with its points and its place, marked dropped.
    const row = third.body.standings.find((s: { entryId: number }) => s.entryId === dropped)
    expect(row).toMatchObject({ dropped: true })
    expect(third.body.standings).toHaveLength(6)
    expect(row.points).toBe((await pointsOf(event.id)).get(dropped!))

    // The final round is played; there is no round 4.
    await finishRound(event.id, 3)
    const after = await fingerprint(event.id)
    const last = await nextRound(event.id)
    expect([last.status, last.body.error?.code]).toEqual([409, 'NO_ROUNDS_LEFT'])
    expect(await fingerprint(event.id)).toBe(after)
  })

  it('dropping a player whose match has no result gives the other player a 2–0 win, reported by the owner (the drop rule, S3-10)', async () => {
    setSeedSource(() => 99)
    const { event } = await makeTournament({ checkedIn: 4 })
    expect((await start(event.id)).status).toBe(201)
    const { rounds } = await tournamentState(event.id)
    const [first, second] = rounds[0]!.matches as [(typeof rounds)[0]['matches'][0], (typeof rounds)[0]['matches'][0]]

    // A player on side B drops: A wins 2–0.
    const a = await drop(first.entryBId!)
    expect(a.status).toBe(200)
    let stored = await prisma.match.findUniqueOrThrow({ where: { id: first.id } })
    expect([stored.aWins, stored.bWins, stored.draws, stored.reportedById]).toEqual([2, 0, 0, ids.dragon])
    expect(stored.reportedAt?.toISOString()).toBe(T.toISOString())
    expect(a.body.matches.find((m: { id: number }) => m.id === first.id).result).toEqual({ aWins: 2, bWins: 0, draws: 0 })
    expect(a.body.roundComplete).toBe(false) // the other table is still open

    // A player on side A drops: B wins 2–0.
    const b = await drop(second.entryAId)
    expect(b.status).toBe(200)
    stored = await prisma.match.findUniqueOrThrow({ where: { id: second.id } })
    expect([stored.aWins, stored.bWins, stored.draws, stored.reportedById]).toEqual([0, 2, 0, ids.dragon])
    expect(b.body.roundComplete).toBe(true)

    const entries = await prisma.tournamentEntry.findMany({ where: { eventId: event.id } })
    expect(entries.filter((e) => e.droppedAt !== null)).toHaveLength(2)
  })

  it('dropping a player whose match already has a result leaves that result alone', async () => {
    setSeedSource(() => 99)
    const { event } = await makeTournament({ checkedIn: 4 })
    expect((await start(event.id)).status).toBe(201)
    const first = (await tournamentState(event.id)).rounds[0]!.matches[0]!
    await prisma.match.update({ where: { id: first.id }, data: { aWins: 1, bWins: 1, draws: 1, reportedAt: T, reportedById: ids.dragon } })
    expect((await drop(first.entryAId)).status).toBe(200)
    const stored = await prisma.match.findUniqueOrThrow({ where: { id: first.id } })
    expect([stored.aWins, stored.bWins, stored.draws]).toEqual([1, 1, 1])
  })

  it('dropping the player who has the bye changes no result', async () => {
    setSeedSource(() => 5)
    const { event } = await makeTournament({ checkedIn: 5 })
    expect((await start(event.id)).status).toBe(201)
    const bye = (await tournamentState(event.id)).rounds[0]!.matches.find((m) => m.entryBId === null)!
    expect((await drop(bye.entryAId)).status).toBe(200)
    const stored = await prisma.match.findUniqueOrThrow({ where: { id: bye.id } })
    expect([stored.aWins, stored.bWins, stored.draws, stored.reportedAt]).toEqual([2, 0, 0, null])
  })

  it('a second drop of the same entry is 409 ALREADY_DROPPED and changes nothing', async () => {
    const { event } = await makeTournament({ checkedIn: 6 })
    expect((await start(event.id)).status).toBe(201)
    const entry = (await tournamentState(event.id)).entries[0]!
    expect((await drop(entry.id)).status).toBe(200)
    const before = await fingerprint(event.id)
    const again = await drop(entry.id)
    expect([again.status, again.body.error?.code]).toEqual([409, 'ALREADY_DROPPED'])
    expect(await fingerprint(event.id)).toBe(before)
  })

  it('E-27 and E-29 on a tournament that is not running are 409 TOURNAMENT_NOT_RUNNING (not started, finished)', async () => {
    const fresh = await makeTournament({ checkedIn: 4 })
    expect((await nextRound(fresh.event.id)).body.error?.code).toBe('TOURNAMENT_NOT_RUNNING')

    const finished = await runningFixture({ n: 4, rounds: 2, history: [[[1, 2], [3, 4]], [[1, 3], [2, 4]]] })
    await prisma.event.update({ where: { id: finished.event.id }, data: { tournamentStatus: 'FINISHED', tournamentFinishedAt: T } })
    const before = await fingerprint(finished.event.id)
    expect((await nextRound(finished.event.id)).body.error?.code).toBe('TOURNAMENT_NOT_RUNNING')
    const res = await drop(finished.entries[0]!)
    expect([res.status, res.body.error?.code]).toEqual([409, 'TOURNAMENT_NOT_RUNNING'])
    expect(await fingerprint(finished.event.id)).toBe(before)
  })

  it('E-27 and E-29 on a cancelled or CASUAL event are 409 ALREADY_CANCELLED / NOT_A_TOURNAMENT, before the tournament checks', async () => {
    const cancelled = await runningFixture({ n: 4, rounds: 2, history: [[[1, 2], [3, 4]]] })
    await prisma.$executeRaw`UPDATE "Event" SET "status" = 'CANCELLED', "cancelledAt" = ${T}, "cancelledById" = ${ids.dragon}, "cancelReason" = 'Store closed for repairs.' WHERE id = ${cancelled.event.id}`
    expect((await nextRound(cancelled.event.id)).body.error?.code).toBe('ALREADY_CANCELLED')
    expect((await drop(cancelled.entries[0]!)).body.error?.code).toBe('ALREADY_CANCELLED')

    const casual = await makeTournament({ type: 'CASUAL', checkedIn: 4 })
    expect((await nextRound(casual.event.id)).body.error?.code).toBe('NOT_A_TOURNAMENT')
  })

  it('E-27 with fewer than 2 players left: 409 NOT_ENOUGH_PLAYERS and no round is made', async () => {
    const { event } = await runningFixture({ n: 2, rounds: 3, history: [[[1, 2]]], dropped: [2] })
    const before = await fingerprint(event.id)
    const res = await nextRound(event.id)
    expect([res.status, res.body.error?.code]).toEqual([409, 'NOT_ENOUGH_PLAYERS'])
    expect(await fingerprint(event.id)).toBe(before)
  })

  // The star of SD-14: 1, 2 and 3 have met each other and 4 only met players who dropped, so the only pairing left would
  // be a rematch (BR-22). E-29 refuses the drop that would make it; E-27 refuses the round if it happens anyway.
  const STAR = [
    [[1, 2], [3, 5], [4, 6]],
    [[1, 3], [2, 6], [4, 5]],
    [[2, 3], [1, 5], [4, 6]],
  ] as [number, number | null][][]

  it('E-29 refuses a drop that leaves no rematch-free pairing for the next round: 409 PAIRING_IMPOSSIBLE, nothing changes', async () => {
    const { event, entries } = await runningFixture({ n: 6, rounds: 4, history: STAR, dropped: [5] })
    const before = await fingerprint(event.id)
    const res = await drop(entries[5]!) // position 6: leaves 1, 2, 3, 4
    expect([res.status, res.body.error?.code]).toEqual([409, 'PAIRING_IMPOSSIBLE'])
    expect(await fingerprint(event.id)).toBe(before)
    // The independent search agrees: no pairing exists without that entry, and one does with it.
    const inputs = await nextRoundInputs(event.id)
    expect(oracle(inputs.active.filter((e) => e.id !== entries[5]), inputs.history, inputs.byes)).toBeNull()
    expect(oracle(inputs.active, inputs.history, inputs.byes)).not.toBeNull()
  })

  it('E-27 refuses a round it cannot pair without a rematch even if the drops were made another way: 409 PAIRING_IMPOSSIBLE', async () => {
    const { event } = await runningFixture({ n: 6, rounds: 4, history: STAR, dropped: [5, 6] })
    const before = await fingerprint(event.id)
    const res = await nextRound(event.id)
    expect([res.status, res.body.error?.code]).toEqual([409, 'PAIRING_IMPOSSIBLE'])
    expect(await fingerprint(event.id)).toBe(before)
  })

  it('a drop that would leave fewer than 2 players for a round still to come is refused; in the final round any drop is allowed', async () => {
    const more = await runningFixture({ n: 2, rounds: 2, history: [[[1, 2]]] })
    const before = await fingerprint(more.event.id)
    const refused = await drop(more.entries[0]!)
    expect([refused.status, refused.body.error?.code]).toEqual([409, 'PAIRING_IMPOSSIBLE'])
    expect(await fingerprint(more.event.id)).toBe(before)

    const last = await runningFixture({ n: 2, rounds: 1, history: [[[1, 2]]] })
    expect((await drop(last.entries[0]!)).status).toBe(200)
  })

  it('a drop with a result still open is allowed while the round is open, and the round then completes without that player', async () => {
    const { entries } = await runningFixture({ n: 6, rounds: 3, history: [[[1, 2], [3, 4], [5, 6]]], open: 1 })
    const res = await drop(entries[0]!)
    expect(res.status).toBe(200)
    expect(res.body.roundComplete).toBe(false) // two tables are still open
    const m = await prisma.match.findFirstOrThrow({ where: { entryAId: entries[0]! } })
    expect([m.aWins, m.bWins, m.draws]).toEqual([0, 2, 0]) // position 2 wins the table position 1 left
  })
})

describe('TEST-W-05 (I) · AC-W-05, BR-14, NFR-02: who may call E-26, E-27, E-29 and E-31', () => {
  type Call = { name: string; call: (o?: Opts, target?: 'real' | 'missing') => ReturnType<typeof post>; get?: boolean }

  async function setup() {
    setSeedSource(() => 1)
    const { event } = await makeTournament({ checkedIn: 4 })
    const fresh = await makeTournament({ checkedIn: 4 })
    expect((await start(event.id)).status).toBe(201)
    const entry = (await tournamentState(event.id)).entries[0]!
    await finishRound(event.id, 1)
    const calls: Call[] = [
      { name: 'E-26', call: (o, t) => start(t === 'missing' ? MISSING : fresh.event.id, o) },
      { name: 'E-27', call: (o, t) => nextRound(t === 'missing' ? MISSING : event.id, o) },
      { name: 'E-29', call: (o, t) => drop(t === 'missing' ? MISSING : entry.id, o) },
      { name: 'E-31', get: true, call: (o, t) => view(t === 'missing' ? MISSING : event.id, o && 'cookie' in o ? (o.cookie ?? null) : undefined) as never },
    ]
    return { event, fresh, entry, calls }
  }

  it("Quantum Cards on Dragon's Den's tournament: 404, byte-identical to a missing id; nothing changes", async () => {
    const { event, fresh, calls } = await setup()
    const before = [await fingerprint(event.id), await fingerprint(fresh.event.id), await tableCounts()]
    for (const c of calls) {
      const other = await c.call({ cookie: cookies.quantum })
      const missing = await c.call({ cookie: cookies.quantum }, 'missing')
      expect([c.name, other.status], c.name).toEqual([c.name, 404])
      expect(other.text, c.name).toBe(missing.text)
      expect(other.body.error.code, c.name).toBe(c.name === 'E-29' ? 'NOT_FOUND' : 'EVENT_NOT_FOUND')
    }
    expect([await fingerprint(event.id), await fingerprint(fresh.event.id), await tableCounts()]).toEqual(before)
  })

  it('Mint (a player) is 403, a visitor 401, a foreign Origin on a POST 403; nothing changes', async () => {
    const { event, fresh, calls } = await setup()
    const before = [await fingerprint(event.id), await fingerprint(fresh.event.id), await tableCounts()]
    for (const c of calls) {
      expect((await c.call({ cookie: cookies.mint })).status, `${c.name} player`).toBe(403)
      expect((await c.call({ cookie: undefined })).status, `${c.name} visitor`).toBe(401)
      if (!c.get) {
        const foreign = await c.call({ cookie: cookies.dragon, origin: FOREIGN })
        expect([c.name, foreign.status, foreign.body.error?.code]).toEqual([c.name, 403, 'FORBIDDEN'])
        const none = await c.call({ cookie: cookies.dragon, origin: null })
        expect([c.name, none.status]).toEqual([c.name, 403])
      }
    }
    expect([await fingerprint(event.id), await fingerprint(fresh.event.id), await tableCounts()]).toEqual(before)
  })

  it('the order is 401 → 403 role → 403 Origin → 400 → 404: a visitor, a player or a foreign Origin never sees a validation or not-found answer', async () => {
    const { event } = await setup()
    const bad = '/api/organizer/events/abc/tournament/start'
    expect((await post(bad, { cookie: undefined, body: { rounds: 'x' } })).status).toBe(401)
    expect((await post(bad, { cookie: cookies.mint, body: { rounds: 'x' } })).status).toBe(403)
    expect((await post(bad, { cookie: cookies.dragon, origin: FOREIGN, body: { rounds: 'x' } })).status).toBe(403)
    expect((await start(event.id, { body: { rounds: 'x' } })).body.error.code).toBe('VALIDATION_FAILED')
    expect((await start('abc')).body.error.code).toBe('INVALID_PATH_PARAMETER')
    expect((await drop('abc')).body.error.code).toBe('INVALID_PATH_PARAMETER')
    expect((await view('abc')).body.error.code).toBe('INVALID_PATH_PARAMETER')
    expect((await post(`/api/organizer/events/${event.id}/tournament/rounds`, { cookie: cookies.dragon, body: { x: 1 } })).body.error.code).toBe('VALIDATION_FAILED')
    expect((await post(`/api/organizer/tournament-entries/1/drop`, { cookie: cookies.dragon, body: { x: 1 } })).body.error.code).toBe('VALIDATION_FAILED')
  })

  it('E-31 on a CASUAL event is 409 NOT_A_TOURNAMENT; a missing or malformed id is 404 / 400', async () => {
    const casual = await makeTournament({ type: 'CASUAL', checkedIn: 2 })
    expect((await view(casual.event.id)).body.error.code).toBe('NOT_A_TOURNAMENT')
    expect((await view(MISSING)).status).toBe(404)
    expect((await view('abc')).status).toBe(400)
  })
})

// TEST-B-03 rows (E-26, E-27, E-29, E-31), SDS §7.1: the permission-matrix cells of the new endpoints. TEST-SR2-03 has its
// route rows in helpers/routes.ts.
describe('TEST-B-03 rows (E-26, E-27, E-29, E-31) the tournament endpoints', () => {
  it('visitor 401; participant 403; another organizer 404; the owner succeeds', async () => {
    const { event } = await makeTournament({ checkedIn: 4 })
    const path = `/api/organizer/events/${event.id}/tournament`
    expect((await request(app).get(path)).status).toBe(401)
    expect((await request(app).get(path).set('Cookie', cookies.mint)).status).toBe(403)
    expect((await request(app).get(path).set('Cookie', cookies.quantum)).status).toBe(404)
    expect((await request(app).get(path).set('Cookie', cookies.dragon)).status).toBe(200)

    expect((await start(event.id, { cookie: undefined })).status).toBe(401)
    expect((await start(event.id, { cookie: cookies.mint })).status).toBe(403)
    expect((await start(event.id, { cookie: cookies.quantum })).status).toBe(404)
    expect((await start(event.id)).status).toBe(201)

    const entry = (await tournamentState(event.id)).entries[0]!
    expect((await drop(entry.id, { cookie: undefined })).status).toBe(401)
    expect((await drop(entry.id, { cookie: cookies.mint })).status).toBe(403)
    expect((await drop(entry.id, { cookie: cookies.quantum })).status).toBe(404)
    expect((await drop(entry.id)).status).toBe(200)

    await finishRound(event.id, 1)
    expect((await nextRound(event.id, { cookie: undefined })).status).toBe(401)
    expect((await nextRound(event.id, { cookie: cookies.mint })).status).toBe(403)
    expect((await nextRound(event.id, { cookie: cookies.quantum })).status).toBe(404)
    expect((await nextRound(event.id)).status).toBe(201)
  })
})
