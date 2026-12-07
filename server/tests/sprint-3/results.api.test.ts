import request from 'supertest'
import { beforeAll, afterEach, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { setNow } from '../../src/clock.js'
import { TEST_ORIGIN, makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb } from '../helpers/db.js'

// Feature-X, E-28 enter a result, E-30 finish, E-32 the player's own view, E-31 standings, E-22 placing (Sprint 3 contracts
// §8, §0.4; FR-34, FR-35, FR-36, BR-23, BR-24, BR-16, D-32, D-34). STS §2.7: TEST-X-01 … 06 (I). The pure rules are in unit/.
// Pairings are written straight to the database (that is Feature-W's test); only the results go through E-28. Every count
// is compared with an independent read of the tables (STS §1.1 rule 3).
const app = makeApp()
const SEED_PASSWORD = 'test-only-seed-password'
const MIN = 60_000
const HOUR = 60 * MIN
const T = new Date('2030-03-01T10:00:00.000Z')
const START = new Date(T.getTime() - 30 * MIN)
const END = new Date(START.getTime() + 5 * HOUR)
const FOREIGN = 'https://evil.example'
const MISSING = 999999

const cookies = { quantum: '', dragon: '', mint: '', ploy: '' }
const ids = { quantum: 0, dragon: 0, mint: 0, ploy: 0 }
let extras: number[] = [] // x-player-1 … 8

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}
const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id

type Opts = { cookie?: string | null; origin?: string | null; body?: unknown }
const owner = (o: Opts): Opts => ({ cookie: 'cookie' in o ? o.cookie : cookies.dragon, origin: 'origin' in o ? o.origin : TEST_ORIGIN, body: o.body })
/** E-28. `null` cookie is a visitor; no cookie is the owner. */
function result(matchId: number | string, body: unknown, o: Opts = {}) {
  const x = owner({ ...o, body })
  const req = request(app).put(`/api/organizer/matches/${matchId}/result`)
  if (x.origin) req.set('Origin', x.origin)
  if (x.cookie) req.set('Cookie', x.cookie)
  return req.send(x.body as object)
}
const score = (matchId: number | string, aWins: number, bWins: number, draws: number, o: Opts = {}) => result(matchId, { aWins, bWins, draws }, o)
/** E-30. */
function finish(eventId: number | string, o: Opts = {}) {
  const x = owner({ ...o, body: o.body ?? {} })
  const req = request(app).post(`/api/organizer/events/${eventId}/tournament/finish`)
  if (x.origin) req.set('Origin', x.origin)
  if (x.cookie) req.set('Cookie', x.cookie)
  return req.send(x.body as object)
}
/** E-31 as the owner or `cookie`; E-32 as `cookie`; E-27, E-29, E-26 for the "writes after finish" row. */
const view = (eventId: number | string, cookie: string | null = cookies.dragon) => {
  const req = request(app).get(`/api/organizer/events/${eventId}/tournament`)
  return cookie ? req.set('Cookie', cookie) : req
}
const mine = (registrationId: number | string, cookie: string | null) => {
  const req = request(app).get(`/api/me/registrations/${registrationId}/tournament`)
  return cookie ? req.set('Cookie', cookie) : req
}
const post = (path: string, cookie = cookies.dragon) => request(app).post(path).set('Origin', TEST_ORIGIN).set('Cookie', cookie).send({})

let n = 0
/** `[a, b | null, result?]` with 1-based positions among the players; a bye has no result (it is stored 2–0). */
type Spec = [a: number, b: number | null, res?: [number, number, number]]
type Built = { eventId: number; regs: number[]; entries: number[]; rounds: { id: number; matches: { id: number; table: number }[] }[] }

async function makeEvent(o: { owner?: 'dragon' | 'quantum'; type?: 'CASUAL' | 'TOURNAMENT'; running?: boolean; rounds?: number }) {
  const organizerId = o.owner === 'quantum' ? ids.quantum : ids.dragon
  return prisma.event.create({
    data: {
      organizerId,
      title: `Results test ${++n}`,
      type: o.type ?? 'TOURNAMENT',
      format: 'CONSTRUCTED',
      venueName: 'Dragon Test',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt: START,
      endAt: END,
      capacity: 32,
      status: 'PUBLISHED',
      publishedAt: new Date(START.getTime() - 14 * 24 * HOUR),
      ...(o.running === false ? {} : { tournamentStatus: 'RUNNING' as const, tournamentRounds: o.rounds ?? 3 }),
    },
  })
}

/** Adds round `number` with the tables of `specs`; results are written as if reported by the owner. */
async function addRound(b: Built, number: number, specs: Spec[]) {
  const round = await prisma.tournamentRound.create({ data: { eventId: b.eventId, number, seed: 1, pairedAt: T, pairedById: ids.dragon } })
  const matches: { id: number; table: number }[] = []
  for (const [t, [a, bPos, res]] of specs.entries()) {
    const bye = bPos === null
    const m = await prisma.match.create({
      data: {
        roundId: round.id,
        table: t + 1,
        entryAId: b.entries[a - 1]!,
        entryBId: bye ? null : b.entries[bPos - 1]!,
        ...(bye ? { aWins: 2, bWins: 0, draws: 0 } : res ? { aWins: res[0], bWins: res[1], draws: res[2], reportedAt: T, reportedById: ids.dragon } : {}),
      },
    })
    matches.push({ id: m.id, table: m.table })
  }
  b.rounds.push({ id: round.id, matches })
}

/** A running tournament of `users` (user ids, registration order = array order) with the rounds in `history`. */
async function build(users: number[], rounds: number, history: Spec[][], o: { owner?: 'dragon' | 'quantum' } = {}): Promise<Built> {
  const event = await makeEvent({ owner: o.owner, rounds })
  const base = T.getTime() - 3 * 24 * HOUR
  const b: Built = { eventId: event.id, regs: [], entries: [], rounds: [] }
  for (const [i, participantId] of users.entries()) {
    const reg = await prisma.registration.create({
      data: { eventId: event.id, participantId, status: 'CHECKED_IN', createdAt: new Date(base + i * 1000), checkedInAt: new Date(START.getTime() + 5 * MIN), checkedInById: ids.dragon },
    })
    b.regs.push(reg.id)
    b.entries.push((await prisma.tournamentEntry.create({ data: { eventId: event.id, registrationId: reg.id } })).id)
  }
  for (const [i, specs] of history.entries()) await addRound(b, i + 1, specs)
  return b
}

const matchRow = (id: number) => prisma.match.findUniqueOrThrow({ where: { id } })
const fingerprint = async (eventId: number) =>
  JSON.stringify(
    await Promise.all([
      prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { tournamentStatus: true, tournamentFinishedAt: true } }),
      prisma.match.findMany({ where: { round: { eventId } }, orderBy: { id: 'asc' } }),
      prisma.eventChange.findMany({ where: { eventId }, orderBy: { id: 'asc' } }),
    ]),
  )
/** Points per entry read from the stored results alone (win 3, draw 1, a bye is a win). */
async function pointsOf(eventId: number) {
  const matches = await prisma.match.findMany({ where: { round: { eventId } } })
  const points = new Map<number, number>((await prisma.tournamentEntry.findMany({ where: { eventId }, select: { id: true } })).map((e) => [e.id, 0]))
  const add = (id: number, p: number) => points.set(id, points.get(id)! + p)
  for (const m of matches) {
    if (m.aWins === null || m.bWins === null) continue
    if (m.entryBId === null || m.aWins > m.bWins) add(m.entryAId, 3)
    else if (m.bWins > m.aWins) add(m.entryBId, 3)
    else {
      add(m.entryAId, 1)
      add(m.entryBId, 1)
    }
  }
  return points
}

beforeAll(async () => {
  await resetDb()
  await seed(prisma, SEED_PASSWORD)
  setNow(T)
  cookies.quantum = await sessionFor('quantum@organizer.example')
  cookies.dragon = await sessionFor('dragon@organizer.example')
  cookies.mint = await sessionFor('mint@player.example')
  cookies.ploy = await sessionFor('ploy@player.example')
  ids.quantum = await userId('quantum@organizer.example')
  ids.dragon = await userId('dragon@organizer.example')
  ids.mint = await userId('mint@player.example')
  ids.ploy = await userId('ploy@player.example')
  await prisma.user.createMany({
    data: Array.from({ length: 8 }, (_, i) => ({ email: `x-player-${i + 1}@test.example`, displayName: `X Player ${i + 1}`, passwordHash: 'scrypt$test', role: 'PARTICIPANT' as const })),
  })
  extras = (await prisma.user.findMany({ where: { email: { startsWith: 'x-player-' } }, orderBy: { id: 'asc' }, select: { id: true } })).map((u) => u.id)
}, 120_000)
afterEach(() => setNow(T))

type Standing = { rank: number; entryId: number; displayName: string; points: number; wins: number; losses: number; draws: number; dropped: boolean; omw: number; gw: number; ogw: number }
type View = { status: string; currentRound: number; roundComplete: boolean; winner: { entryId: number; displayName: string } | null; matches: { id: number; table: number; result: unknown }[]; standings: Standing[] }

// ---------------------------------------------------------------------------------------------------------------------
describe('TEST-X-01 (I) E-28 enter a result (AC-X-01, FR-34, BR-23)', () => {
  it('saves 2–1–0, 0–2–0 and 1–1–1 with points 3/0, 0/3, 1/1, reported by the owner, and answers with the view', async () => {
    // Round 1 of 7 players: tables 1–3 open, player 7 has the bye.
    const b = await build([...extras.slice(0, 7)], 3, [[[1, 2], [3, 4], [5, 6], [7, null]]])
    const [t1, t2, t3] = b.rounds[0]!.matches
    const first = await score(t1!.id, 2, 1, 0)
    expect(first.status).toBe(200)
    expect((first.body as View).matches.find((m) => m.id === t1!.id)!.result).toEqual({ aWins: 2, bWins: 1, draws: 0 })
    expect((await score(t2!.id, 0, 2, 0)).status).toBe(200)
    const last = await score(t3!.id, 1, 1, 1)
    expect(last.status).toBe(200)
    expect((last.body as View).roundComplete).toBe(true)

    const points = await pointsOf(b.eventId)
    expect([b.entries[0], b.entries[1], b.entries[2], b.entries[3], b.entries[4], b.entries[5]].map((id) => points.get(id!))).toEqual([3, 0, 0, 3, 1, 1])
    const standings = (last.body as View).standings
    expect(new Map(standings.map((s) => [s.entryId, s.points]))).toEqual(new Map(b.entries.map((id) => [id, points.get(id)!])))
    for (const m of [t1!, t2!, t3!]) {
      const row = await matchRow(m.id)
      expect(row.reportedById).toBe(ids.dragon)
      expect(row.reportedAt).toBeInstanceOf(Date)
    }
  })

  it('answers 400 on the field for {3,3,0}, {0,0,0}, {2,-1,0}, {1.5,0,0}, a missing field and an unknown key, and stores nothing', async () => {
    const b = await build(extras.slice(0, 4), 2, [[[1, 2], [3, 4]]])
    const id = b.rounds[0]!.matches[0]!.id
    const before = await fingerprint(b.eventId)
    const cases: [unknown, string][] = [
      [{ aWins: 3, bWins: 3, draws: 0 }, 'draws'],
      [{ aWins: 0, bWins: 0, draws: 0 }, 'draws'],
      [{ aWins: 2, bWins: -1, draws: 0 }, 'bWins'],
      [{ aWins: 1.5, bWins: 0, draws: 0 }, 'aWins'],
      [{ aWins: 2, bWins: 0 }, 'draws'],
      [{ aWins: 2, bWins: 0, draws: 0, winner: 'a' }, 'winner'],
    ]
    for (const [body, field] of cases) {
      const res = await result(id, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_FAILED')
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field)
    }
    expect((await result(id, { aWins: 3, bWins: 3, draws: 0 })).body.error.details[0].message).toBe('Enter between 1 and 5 games.')
    expect((await result(id, { aWins: 2, bWins: 0 })).body.error.details[0].message).toBe('Enter a whole number from 0 to 3.') // not a raw zod message
    expect(await fingerprint(b.eventId)).toBe(before)
  })

  it('answers 409 ROUND_LOCKED on a bye, and the bye stays 2–0 with no reporter', async () => {
    const b = await build(extras.slice(0, 3), 2, [[[1, 2], [3, null]]])
    const bye = b.rounds[0]!.matches[1]!
    const res = await score(bye.id, 0, 2, 0)
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('ROUND_LOCKED')
    expect(await matchRow(bye.id)).toMatchObject({ aWins: 2, bWins: 0, draws: 0, reportedById: null })
  })

  it('a missing match is 404, a bad id 400, a non-JSON body 415', async () => {
    expect((await score(MISSING, 2, 0, 0)).status).toBe(404)
    expect((await score('abc', 2, 0, 0)).status).toBe(400)
    const b = await build(extras.slice(0, 2), 1, [[[1, 2]]])
    const res = await request(app).put(`/api/organizer/matches/${b.rounds[0]!.matches[0]!.id}/result`).set('Origin', TEST_ORIGIN).set('Cookie', cookies.dragon).set('Content-Type', 'text/plain').send('2-0')
    expect(res.status).toBe(415)
  })
})

describe('TEST-X-02 (I) results of an earlier round are locked (AC-X-02, BR-23)', () => {
  it('round 1 answers 409 ROUND_LOCKED and stays as it was; round 2 can be changed twice and the last value wins', async () => {
    const b = await build(extras.slice(0, 4), 3, [[[1, 2, [2, 0, 0]], [3, 4, [2, 0, 0]]], [[1, 3], [2, 4]]])
    const old = b.rounds[0]!.matches[0]!
    const before = await matchRow(old.id)
    const locked = await score(old.id, 0, 2, 0)
    expect(locked.status).toBe(409)
    expect(locked.body.error.code).toBe('ROUND_LOCKED')
    expect(await matchRow(old.id)).toEqual(before)

    const current = b.rounds[1]!.matches[0]!
    expect((await score(current.id, 2, 0, 0)).status).toBe(200)
    expect((await score(current.id, 1, 2, 0)).status).toBe(200)
    expect(await matchRow(current.id)).toMatchObject({ aWins: 1, bWins: 2, draws: 0, reportedById: ids.dragon })
  })
})

describe('TEST-X-03 (I) the standings fixture through E-28 and E-31 (AC-X-03, BR-24, D-34)', () => {
  it('equals the hand-computed table of STS §1.3 to 4 decimal places: order C, A, E, D, B', async () => {
    // A, B, C, D, E are registered in that order; D drops after round 2. Each round is paired by hand and entered through E-28.
    const [A, B, C, D, E] = [1, 2, 3, 4, 5]
    const b = await build(extras.slice(0, 5), 3, [])
    const enter = async (number: number, specs: [number, number | null, [number, number, number]?][]) => {
      await addRound(b, number, specs.map(([x, y]) => [x, y] as Spec))
      for (const [t, [, y, res]] of specs.entries()) if (y !== null) expect((await score(b.rounds[number - 1]!.matches[t]!.id, ...res!)).status).toBe(200)
    }
    await enter(1, [[A, B, [2, 0, 0]], [C, D, [1, 1, 1]], [E, null]])
    await enter(2, [[A, E, [2, 1, 0]], [C, B, [2, 0, 0]], [D, null]])
    await prisma.tournamentEntry.update({ where: { id: b.entries[D - 1]! }, data: { droppedAt: T, droppedAfterRound: 2 } })
    await enter(3, [[A, C, [0, 2, 0]], [E, B, [2, 1, 0]]])

    const res = await view(b.eventId)
    expect(res.status).toBe(200)
    const rows = (res.body as View).standings
    const name = (pos: number) => b.entries[pos - 1]
    expect(rows.map((r) => r.entryId)).toEqual([C, A, E, D, B].map(name))
    expect(rows.map((r) => [r.rank, r.points, r.wins, r.losses, r.draws, r.dropped])).toEqual([
      [1, 7, 2, 0, 1, false], [2, 6, 2, 1, 0, false], [3, 6, 2, 1, 0, false], [4, 4, 1, 0, 1, true], [5, 0, 0, 3, 0, false],
    ])
    expect(rows.map((r) => [r.omw, r.gw, r.ogw])).toEqual([
      [55.5556, 76.1905, 52.381], [59.2593, 57.1429, 57.3413], [50, 62.5, 45.2381], [77.7778, 66.6667, 76.1905], [70.3704, 33.3333, 65.2778],
    ])
  })
})

describe('TEST-X-04 (I) E-30 finish the tournament (AC-X-04, FR-35, FR-36)', () => {
  it('sets FINISHED with the winner = rank 1, logs the change, and every later write is 409', async () => {
    // One round of four players: Mint beats X1, Ploy beats X2; Mint (registered first) takes the tie on registration order.
    const b = await build([ids.mint, ids.ploy, extras[0]!, extras[1]!], 1, [[[1, 3, [2, 0, 0]], [2, 4, [2, 1, 0]]]])
    const done = await finish(b.eventId)
    expect(done.status).toBe(200)
    const body = done.body as View & { status: string }
    expect(body.status).toBe('FINISHED')
    expect(body.winner).toEqual({ entryId: b.entries[0], displayName: 'Mint' })
    expect(body.standings[0]!.entryId).toBe(b.entries[0])

    const event = await prisma.event.findUniqueOrThrow({ where: { id: b.eventId } })
    expect(event.tournamentStatus).toBe('FINISHED')
    expect(event.tournamentFinishedAt).toEqual(T)
    const changes = await prisma.eventChange.findMany({ where: { eventId: b.eventId, field: 'status' } })
    expect(changes.map((c) => [c.oldValue, c.newValue, c.changedById])).toEqual([['RUNNING', 'FINISHED', ids.dragon]])

    const frozen = await fingerprint(b.eventId)
    const standings = JSON.stringify((await view(b.eventId)).body.standings)
    const matchId = b.rounds[0]!.matches[0]!.id
    const attempts = [
      score(matchId, 0, 2, 0),
      post(`/api/organizer/events/${b.eventId}/tournament/rounds`),
      post(`/api/organizer/tournament-entries/${b.entries[0]}/drop`),
      post(`/api/organizer/events/${b.eventId}/tournament/start`),
    ]
    const codes = (await Promise.all(attempts)).map((r) => [r.status, r.body.error.code])
    expect(codes).toEqual([[409, 'TOURNAMENT_NOT_RUNNING'], [409, 'TOURNAMENT_NOT_RUNNING'], [409, 'TOURNAMENT_NOT_RUNNING'], [409, 'TOURNAMENT_STARTED']])
    expect((await finish(b.eventId)).body.error.code).toBe('TOURNAMENT_NOT_RUNNING')
    expect(await fingerprint(b.eventId)).toBe(frozen)
    expect(JSON.stringify((await view(b.eventId)).body.standings)).toBe(standings)
  })

  it("shows Ploy's placing in her history once the event has ended (E-22)", async () => {
    const b = await build([ids.mint, ids.ploy, extras[2]!, extras[3]!], 1, [[[1, 3, [2, 0, 0]], [2, 4, [2, 1, 0]]]])
    expect((await finish(b.eventId)).status).toBe(200)
    setNow(new Date(END.getTime() + HOUR))
    const res = await request(app).get('/api/me/history').set('Cookie', cookies.ploy)
    expect(res.status).toBe(200)
    const item = (res.body.items as { event: { id: number }; placing: { rank: number; of: number } | null }[]).find((i) => i.event.id === b.eventId)!
    expect(item.placing).toEqual({ rank: 2, of: 4 })
  })

  it('history items of other events have placing null', async () => {
    setNow(new Date(END.getTime() + HOUR))
    const res = await request(app).get('/api/me/history').set('Cookie', cookies.mint)
    expect(res.status).toBe(200)
    const items = res.body.items as { placing: unknown }[]
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) expect(item).toHaveProperty('placing')
    expect(items.some((i) => i.placing === null)).toBe(true)
  })
})

describe('TEST-X-05 (I) E-32 the player sees only their own table (AC-X-05, FR-36, BR-16, D-32)', () => {
  it("Mint sees table 2, opponent Ploy, her own record, points and rank, and nothing of anybody else", async () => {
    const b = await build([ids.mint, ids.ploy, extras[4]!, extras[5]!], 3, [[[1, 3, [2, 0, 0]], [2, 4, [2, 0, 0]]], [[3, 4], [1, 2]]])
    // Round 2: X Player 5 v X Player 6 at table 1, Mint v Ploy at table 2.
    const res = await mine(b.regs[0]!, cookies.mint)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      status: 'RUNNING',
      round: 2,
      table: 2,
      opponent: { displayName: 'Ploy' },
      record: { wins: 1, losses: 0, draws: 0 },
      points: 3,
      rank: 1,
      of: 4,
      finalPlacing: null,
    })
    const text = JSON.stringify(res.body)
    for (const other of ['X Player 5', 'X Player 6', 'standings', '@', 'email', 'matches']) expect(text).not.toContain(other)
  })

  it("is 404 for Ploy on Mint's registration, 403 for an organizer, 401 for a visitor, 404 for an unknown or entry-less registration, 400 for a bad id", async () => {
    const b = await build([ids.mint, ids.ploy, extras[6]!, extras[7]!], 3, [[[1, 2], [3, 4]]])
    expect((await mine(b.regs[0]!, cookies.ploy)).status).toBe(404)
    expect((await mine(b.regs[0]!, cookies.quantum)).status).toBe(403)
    expect((await mine(b.regs[0]!, null)).status).toBe(401)
    expect((await mine(MISSING, cookies.mint)).status).toBe(404)
    expect((await mine('abc', cookies.mint)).status).toBe(400)
    // A registration with no entry: Mint at a casual event.
    const casual = await prisma.event.findFirstOrThrow({ where: { type: 'CASUAL', registrations: { some: { participantId: ids.mint } } }, include: { registrations: { where: { participantId: ids.mint } } } })
    expect((await mine(casual.registrations[0]!.id, cookies.mint)).status).toBe(404)
  })

  it('a player with the bye sees no opponent, and after the finish the final placing', async () => {
    const b = await build([extras[0]!, ids.ploy, ids.mint], 1, [[[1, 2, [2, 0, 0]], [3, null]]])
    const running = await mine(b.regs[2]!, cookies.mint)
    expect(running.status).toBe(200)
    expect(running.body).toMatchObject({ status: 'RUNNING', round: 1, opponent: null, record: { wins: 1, losses: 0, draws: 0 }, points: 3, finalPlacing: null })
    expect((await finish(b.eventId)).status).toBe(200)
    const done = await mine(b.regs[2]!, cookies.mint)
    expect(done.status).toBe(200)
    expect(done.body).toMatchObject({ status: 'FINISHED', finalPlacing: { rank: 2, of: 3 } })
  })
})

describe('TEST-X-06 (I) E-30 permissions and preconditions (AC-X-06, BR-14)', () => {
  it('another organizer 404, a participant 403, a visitor 401, a foreign Origin 403, and nothing changes', async () => {
    const b = await build(extras.slice(0, 2), 1, [[[1, 2, [2, 0, 0]]]])
    const before = await fingerprint(b.eventId)
    expect((await finish(b.eventId, { cookie: cookies.quantum })).status).toBe(404)
    expect((await finish(b.eventId, { cookie: cookies.mint })).status).toBe(403)
    expect((await finish(b.eventId, { cookie: null })).status).toBe(401)
    expect((await finish(b.eventId, { origin: FOREIGN })).status).toBe(403)
    expect((await finish(MISSING)).status).toBe(404)
    expect((await finish('abc')).status).toBe(400)
    expect(await fingerprint(b.eventId)).toBe(before)
  })

  it('409 ROUND_NOT_COMPLETE in the final round with a missing result and before the final round', async () => {
    const open = await build(extras.slice(0, 4), 1, [[[1, 2, [2, 0, 0]], [3, 4]]])
    const early = await build(extras.slice(0, 4), 2, [[[1, 2, [2, 0, 0]], [3, 4, [0, 2, 0]]]])
    for (const b of [open, early]) {
      const before = await fingerprint(b.eventId)
      const res = await finish(b.eventId)
      expect([res.status, res.body.error.code]).toEqual([409, 'ROUND_NOT_COMPLETE'])
      expect(await fingerprint(b.eventId)).toBe(before)
    }
  })

  it('409 for a casual event and a tournament that has not started', async () => {
    const casual = await makeEvent({ type: 'CASUAL', running: false })
    const waiting = await makeEvent({ running: false })
    await prisma.event.update({ where: { id: waiting.id }, data: { tournamentStatus: 'NOT_STARTED' } })
    expect((await finish(casual.id)).body.error.code).toBe('NOT_A_TOURNAMENT')
    expect((await finish(waiting.id)).body.error.code).toBe('TOURNAMENT_NOT_RUNNING')
  })

  it('E-28 by another organizer 404, a participant 403, a visitor 401, a foreign Origin 403; nothing changes', async () => {
    const b = await build(extras.slice(0, 2), 1, [[[1, 2]]])
    const id = b.rounds[0]!.matches[0]!.id
    expect((await score(id, 2, 0, 0, { cookie: cookies.quantum })).status).toBe(404)
    expect((await score(id, 2, 0, 0, { cookie: cookies.mint })).status).toBe(403)
    expect((await score(id, 2, 0, 0, { cookie: null })).status).toBe(401)
    expect((await score(id, 2, 0, 0, { origin: FOREIGN })).status).toBe(403)
    expect((await matchRow(id)).aWins).toBeNull()
  })
})

// TEST-B-03 rows (E-28, E-30, E-32), SDS §7.1: the permission-matrix cells of the new endpoints. TEST-SR2-03 has their
// route rows in helpers/routes.ts.
describe('TEST-B-03 rows (E-28, E-30, E-32) results, finish and the player view', () => {
  it('E-28: visitor 401, participant 403, other organizer 404, owner 200', async () => {
    const b = await build(extras.slice(0, 2), 1, [[[1, 2]]])
    const id = b.rounds[0]!.matches[0]!.id
    expect((await score(id, 2, 0, 0, { cookie: null })).status).toBe(401)
    expect((await score(id, 2, 0, 0, { cookie: cookies.mint })).status).toBe(403)
    expect((await score(id, 2, 0, 0, { cookie: cookies.quantum })).status).toBe(404)
    expect((await score(id, 2, 0, 0)).status).toBe(200)
  })
  it('E-30: visitor 401, participant 403, other organizer 404, owner 200', async () => {
    const b = await build(extras.slice(0, 2), 1, [[[1, 2, [2, 0, 0]]]])
    expect((await finish(b.eventId, { cookie: null })).status).toBe(401)
    expect((await finish(b.eventId, { cookie: cookies.mint })).status).toBe(403)
    expect((await finish(b.eventId, { cookie: cookies.quantum })).status).toBe(404)
    expect((await finish(b.eventId)).status).toBe(200)
  })
  it('E-32: visitor 401, organizer 403, another participant 404, the owner 200', async () => {
    const b = await build([ids.mint, extras[0]!], 1, [[[1, 2]]])
    expect((await mine(b.regs[0]!, null)).status).toBe(401)
    expect((await mine(b.regs[0]!, cookies.quantum)).status).toBe(403)
    expect((await mine(b.regs[0]!, cookies.ploy)).status).toBe(404)
    expect((await mine(b.regs[0]!, cookies.mint)).status).toBe(200)
  })
})
