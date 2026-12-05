import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { resetNow, setNow } from '../../src/clock.js'
import { makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb, tableCounts } from '../helpers/db.js'

// Feature-R, E-21 GET /api/organizer/summary?from&to (Sprint 3 contracts §3, §0.1, §0.2). STS §2.2: TEST-R-01 … R-04
// (I). The unit rules are in unit/summary.unit.test.ts. Every number is compared with an independent SQL count (STS §1.1
// rule 3): the endpoint picks each participant's latest registration, the check below asks the table "is there a newer
// one?", so the two cannot share a mistake.
const app = makeApp()
const SEED_PASSWORD = 'test-only-seed-password'
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const T = new Date('2030-11-20T10:00:00.000Z') // "now": 17:00 Bangkok on 20 Nov 2030
const E21 = (query: string) => `/api/organizer/summary${query}`
const NOV = '?from=2030-11-01&to=2030-11-30'

const cookies = { quantum: '', dragon: '', mint: '' }
const ids = { quantum: 0, dragon: 0 }
let players: number[] = []

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}
const summary = (query: string, cookie?: string) => {
  const req = request(app).get(E21(query))
  return cookie ? req.set('Cookie', cookie) : req
}

type Status = 'REGISTERED' | 'CHECKED_IN' | 'CANCELLED' | 'EVENT_CANCELLED'
type Owner = 'quantum' | 'dragon'
let n = 0
/** An event written straight to the database (CH-13 forbids E-06 starts this close; STS §1.3). */
const makeEvent = (
  startAt: Date,
  over: { owner?: Owner; hours?: number; status?: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'; capacity?: number; title?: string } = {},
) => {
  const organizerId = ids[over.owner ?? 'quantum']
  return prisma.event.create({
    data: {
      organizerId,
      title: over.title ?? `Summary test ${++n}`,
      type: 'CASUAL',
      format: 'CONSTRUCTED',
      venueName: 'Test Venue',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt: new Date(startAt.getTime() + (over.hours ?? 3) * HOUR),
      capacity: over.capacity ?? 8,
      status: over.status ?? 'PUBLISHED',
      publishedAt: over.status === 'DRAFT' ? null : new Date(startAt.getTime() - 14 * DAY),
      ...(over.status === 'CANCELLED' ? { cancelledAt: T, cancelledById: organizerId, cancelReason: 'Store closed for repairs.' } : {}),
    },
  })
}
const register = (eventId: number, participantId: number, status: Status, createdAt?: Date) =>
  prisma.registration.create({
    data: {
      eventId,
      participantId,
      status,
      ...(createdAt ? { createdAt } : {}),
      ...(status === 'CANCELLED' || status === 'EVENT_CANCELLED' ? { cancelledAt: T } : {}),
      ...(status === 'CHECKED_IN' ? { checkedInAt: T, checkedInById: ids.quantum } : {}),
    },
  })
/** Registers `players[from..from+count)` with one status. */
const fill = async (eventId: number, status: Status, from: number, count: number) => {
  for (const p of players.slice(from, from + count)) await register(eventId, p, status)
}

type SqlCounts = { active: number; checkedIn: number }
/** One row per participant, the newest, by asking the table whether a newer one exists (D-28). Not the endpoint's method. */
async function sqlCounts(eventId: number): Promise<SqlCounts> {
  const [row] = await prisma.$queryRaw<SqlCounts[]>`
    SELECT count(*) FILTER (WHERE r."status" IN ('REGISTERED', 'CHECKED_IN'))::int AS "active",
           count(*) FILTER (WHERE r."status" = 'CHECKED_IN')::int AS "checkedIn"
    FROM "Registration" r
    WHERE r."eventId" = ${eventId}
      AND NOT EXISTS (
        SELECT 1 FROM "Registration" newer
        WHERE newer."eventId" = r."eventId" AND newer."participantId" = r."participantId"
          AND (newer."createdAt" > r."createdAt" OR (newer."createdAt" = r."createdAt" AND newer."id" > r."id")))`
  return row!
}

// AC-R-01, Quantum Cards in November 2030 (Bangkok days). Three ended events, one upcoming, one cancelled, one draft.
// Fills 0.75, 0.5, 1 and 0.25; checked in 5 + 3 + 3 = 11 of (6 + 5 + 4) = 15. The AC lists the per-event attendance as
// 8/10, 3/5 and 0/0, which cannot go with those fills (an ended event's active seats are its checked-in plus its
// no-shows), so the counts here keep the fills and the totals of the AC (11/15) and drop only the per-event split.
const ev: Record<'A' | 'B' | 'C' | 'D' | 'F' | 'G', { id: number }> = { A: { id: 0 }, B: { id: 0 }, C: { id: 0 }, D: { id: 0 }, F: { id: 0 }, G: { id: 0 } }
const at = (day: number, hour = 12) => new Date(Date.UTC(2030, 10, day, hour, 0))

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
    data: Array.from({ length: 10 }, (_, i) => ({
      email: `r-player-${i + 1}@test.example`,
      displayName: `R Player ${i + 1}`,
      passwordHash: 'scrypt$test',
      role: 'PARTICIPANT' as const,
    })),
  })
  players = (await prisma.user.findMany({ where: { email: { startsWith: 'r-player-' } }, orderBy: { id: 'asc' }, select: { id: true } })).map((u) => u.id)

  // A: capacity 8, fill 6/8 = 0.75. 5 checked in (one of them cancelled first and came back, D-28), 1 no-show, 1 cancelled.
  ev.A = await makeEvent(at(3), { capacity: 8 })
  await fill(ev.A.id, 'CHECKED_IN', 0, 4)
  await register(ev.A.id, players[4]!, 'CANCELLED', new Date(T.getTime() - 40 * DAY))
  await register(ev.A.id, players[4]!, 'CHECKED_IN', new Date(T.getTime() - 30 * DAY))
  await fill(ev.A.id, 'REGISTERED', 5, 1)
  await fill(ev.A.id, 'CANCELLED', 6, 1)
  // B: capacity 10, fill 5/10 = 0.5. 3 checked in, 2 no-shows.
  ev.B = await makeEvent(at(5), { capacity: 10 })
  await fill(ev.B.id, 'CHECKED_IN', 0, 3)
  await fill(ev.B.id, 'REGISTERED', 3, 2)
  // C: capacity 4, fill 4/4 = 1. 3 checked in, 1 no-show.
  ev.C = await makeEvent(at(7), { capacity: 4 })
  await fill(ev.C.id, 'CHECKED_IN', 0, 3)
  await fill(ev.C.id, 'REGISTERED', 3, 1)
  // D: upcoming (25 Nov), capacity 8, fill 2/8 = 0.25.
  ev.D = await makeEvent(at(25), { capacity: 8 })
  await fill(ev.D.id, 'REGISTERED', 0, 2)
  // F: cancelled (10 Nov) with three registrations that the cancellation turned into EVENT_CANCELLED. In no number but cancelledEvents.
  ev.F = await makeEvent(at(10), { status: 'CANCELLED' })
  await fill(ev.F.id, 'EVENT_CANCELLED', 0, 3)
  // G: a draft (12 Nov). Absent everywhere.
  ev.G = await makeEvent(at(12), { status: 'DRAFT' })
}, 120_000)
afterAll(async () => {
  resetNow()
  await prisma.$disconnect()
})

describe('TEST-R-01 (I) · AC-R-01, FR-24, BR-20, D-28: Quantum Cards in November', () => {
  it('the test data is what the AC says: fills 6/8, 5/10, 4/4 and 2/8, 11 checked in (independent SQL)', async () => {
    expect(await Promise.all([ev.A, ev.B, ev.C, ev.D].map((e) => sqlCounts(e.id)))).toEqual([
      { active: 6, checkedIn: 5 },
      { active: 5, checkedIn: 3 },
      { active: 4, checkedIn: 3 },
      { active: 2, checkedIn: 0 },
    ])
  })

  it('200: events 4, cancelledEvents 1, registrations and checkIns equal the SQL sums, averageFillRate 0.625, attendanceRate 11/15', async () => {
    setNow(T)
    const res = await summary(NOV, cookies.quantum)
    expect(res.status).toBe(200)
    const sql = await Promise.all([ev.A, ev.B, ev.C, ev.D].map((e) => sqlCounts(e.id)))
    expect(res.body.from).toBe('2030-11-01')
    expect(res.body.to).toBe('2030-11-30')
    expect(res.body.events).toBe(4)
    expect(res.body.cancelledEvents).toBe(1)
    expect(res.body.registrations).toBe(sql.reduce((sum, c) => sum + c.active, 0))
    expect(res.body.checkIns).toBe(sql.reduce((sum, c) => sum + c.checkedIn, 0))
    expect([res.body.registrations, res.body.checkIns]).toEqual([17, 11])
    expect(res.body.averageFillRate).toBe(0.625)
    expect(res.body.attendanceRate).toBe(11 / 15)
  })

  it('has 4 rows in startAt order, the draft and the cancelled event absent, each with its own phase and rates', async () => {
    setNow(T)
    const { rows } = (await summary(NOV, cookies.quantum)).body
    expect(rows.map((r: { id: number }) => r.id)).toEqual([ev.A.id, ev.B.id, ev.C.id, ev.D.id])
    expect(rows.map((r: { id: number }) => r.id)).not.toContain(ev.G.id)
    expect(rows.map((r: { id: number }) => r.id)).not.toContain(ev.F.id)
    expect(rows).toEqual([
      expect.objectContaining({ phase: 'ENDED', fillRate: 0.75, attendanceRate: 5 / 6, startAt: at(3).toISOString() }),
      expect.objectContaining({ phase: 'ENDED', fillRate: 0.5, attendanceRate: 3 / 5 }),
      expect.objectContaining({ phase: 'ENDED', fillRate: 1, attendanceRate: 3 / 4 }),
      expect.objectContaining({ phase: 'UPCOMING', fillRate: 0.25, attendanceRate: null }),
    ])
  })

  it('a player who cancelled and came back is counted once, as checked in (D-28): A has 5 check-ins and 6 active, not 7', async () => {
    setNow(T)
    const row = (await summary(NOV, cookies.quantum)).body.rows[0]
    expect(row.fillRate).toBe(6 / 8)
    expect(row.attendanceRate).toBe(5 / 6)
  })

  it('returns only the contract fields: no participant, email or registration id leaks (BR-16)', async () => {
    setNow(T)
    const res = await summary(NOV, cookies.quantum)
    expect(Object.keys(res.body).sort()).toEqual(
      ['attendanceRate', 'averageFillRate', 'cancelledEvents', 'checkIns', 'events', 'from', 'registrations', 'rows', 'to'],
    )
    expect(Object.keys(res.body.rows[0]).sort()).toEqual(['attendanceRate', 'fillRate', 'id', 'phase', 'startAt', 'title'])
    expect(JSON.stringify(res.body)).not.toMatch(/@|participantId|R Player/)
  })

  it('reads the database each time (SD-13): a check-in made after the first read shows in the next one', async () => {
    setNow(T)
    const before = (await summary(NOV, cookies.quantum)).body
    const reg = await register(ev.D.id, players[2]!, 'REGISTERED')
    const during = (await summary(NOV, cookies.quantum)).body
    expect(during.registrations).toBe(before.registrations + 1)
    await prisma.registration.update({ where: { id: reg.id }, data: { status: 'CHECKED_IN', checkedInAt: T, checkedInById: ids.quantum } })
    const after = (await summary(NOV, cookies.quantum)).body
    expect(after.checkIns).toBe(before.checkIns + 1)
    await prisma.registration.delete({ where: { id: reg.id } })
  })

  it('an event in progress is counted but has no attendance rate; at exactly its endAt it has ended (D-26)', async () => {
    // 20 Nov 2030, 08:00Z to 12:00Z (15:00 to 19:00 Bangkok): in progress at T (10:00Z). The one-day range keeps it out of NOV.
    const live = await makeEvent(new Date('2030-11-20T08:00:00.000Z'), { hours: 4, capacity: 4 })
    await fill(live.id, 'CHECKED_IN', 0, 1)
    await fill(live.id, 'REGISTERED', 1, 1)
    const day = '?from=2030-11-20&to=2030-11-20'

    setNow(T)
    const during = (await summary(day, cookies.quantum)).body
    expect(during).toMatchObject({ events: 1, registrations: 2, checkIns: 1, averageFillRate: 0.5, attendanceRate: null })
    expect(during.rows[0]).toMatchObject({ id: live.id, phase: 'IN_PROGRESS', fillRate: 0.5, attendanceRate: null })

    setNow(new Date('2030-11-20T11:59:59.999Z'))
    expect((await summary(day, cookies.quantum)).body.rows[0].phase).toBe('IN_PROGRESS')
    setNow(new Date('2030-11-20T12:00:00.000Z'))
    const ended = (await summary(day, cookies.quantum)).body
    expect(ended.rows[0]).toMatchObject({ phase: 'ENDED', attendanceRate: 0.5 })
    expect(ended.attendanceRate).toBe(0.5)
    setNow(T)
  })
})

// AC-R-02, D-22: the range is Bangkok days. Four Quantum events around the edges of February 2031, and Dragon's Den's own.
describe('TEST-R-02 (I) · AC-R-02, D-22, BR-14: Bangkok days, and only the caller\'s events', () => {
  const FEB = '?from=2031-02-01&to=2031-02-28'
  const edge = { beforeFrom: { id: 0 }, atFrom: { id: 0 }, atTo: { id: 0 }, afterTo: { id: 0 }, dragon1: { id: 0 }, dragon2: { id: 0 } }

  beforeAll(async () => {
    // 23:30 Bangkok on 31 Jan = 16:30Z; 00:30 Bangkok on 1 Feb = 17:30Z on 31 Jan; 23:30 on 28 Feb = 16:30Z; 00:30 on 1 Mar = 17:30Z on 28 Feb.
    edge.beforeFrom = await makeEvent(new Date('2031-01-31T16:30:00.000Z'), { title: 'Edge before from' })
    edge.atFrom = await makeEvent(new Date('2031-01-31T17:30:00.000Z'), { title: 'Edge at from' })
    edge.atTo = await makeEvent(new Date('2031-02-28T16:30:00.000Z'), { title: 'Edge at to' })
    edge.afterTo = await makeEvent(new Date('2031-02-28T17:30:00.000Z'), { title: 'Edge after to' })
    edge.dragon1 = await makeEvent(new Date('2031-02-10T10:00:00.000Z'), { owner: 'dragon', title: 'Dragon event one' })
    edge.dragon2 = await makeEvent(new Date('2031-02-20T10:00:00.000Z'), { owner: 'dragon', title: 'Dragon event two' })
    await register(edge.dragon1.id, players[0]!, 'CHECKED_IN')
  })

  it('23:30 Bangkok on the last day is included and 00:30 the next day is not; 00:30 on the first day is included and 23:30 the day before is not', async () => {
    setNow(T)
    const res = await summary(FEB, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body.rows.map((r: { id: number }) => r.id)).toEqual([edge.atFrom.id, edge.atTo.id])
    expect(res.body.events).toBe(2)
  })

  it('no Dragon\'s Den event, id or title appears, and its check-in is in no number', async () => {
    setNow(T)
    const res = await summary(FEB, cookies.quantum)
    const text = JSON.stringify(res.body)
    expect(res.body.rows.map((r: { id: number }) => r.id)).not.toContain(edge.dragon1.id)
    expect(res.body.rows.map((r: { id: number }) => r.id)).not.toContain(edge.dragon2.id)
    expect(text).not.toContain('Dragon event')
    expect(res.body.checkIns).toBe(0)
  })

  it("Dragon's Den, asking the same range, sees its own two events and none of Quantum Cards'", async () => {
    setNow(T)
    const res = await summary(FEB, cookies.dragon)
    expect(res.body.rows.map((r: { id: number }) => r.id)).toEqual([edge.dragon1.id, edge.dragon2.id])
    expect(res.body.checkIns).toBe(1)
  })

  it('one day is a range: 23:30 on 31 Jan (Bangkok) is in from=to=2031-01-31, 00:30 on 1 Feb is not', async () => {
    setNow(T)
    const res = await summary('?from=2031-01-31&to=2031-01-31', cookies.quantum)
    expect(res.body.rows.map((r: { id: number }) => r.id)).toEqual([edge.beforeFrom.id])
  })
})

// AC-R-03, D-30: five bad queries name their key, and an empty range is a 200.
describe('TEST-R-03 (I) · AC-R-03, D-30: bad queries and an empty range', () => {
  const bad: [string, string, string, string][] = [
    ['from after to', '?from=2030-11-30&to=2030-11-01', 'to', 'The end date must be on or after the start date.'],
    ['a 367-day range', '?from=2030-01-01&to=2031-01-02', 'to', 'Choose at most one year.'],
    ['from=2026-02-30', '?from=2026-02-30&to=2026-03-31', 'from', 'Invalid calendar date.'],
    ['no "to"', '?from=2030-11-01', 'to', ''],
    ['organizerId=2', '?from=2030-11-01&to=2030-11-30&organizerId=2', 'organizerId', 'This value cannot be set.'],
  ]

  it.each(bad)('%s: 400 VALIDATION_FAILED naming the key "%s"', async (_label, query, key, message) => {
    setNow(T)
    const res = await summary(query, cookies.quantum)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_FAILED')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual([key])
    if (message) expect(res.body.error.details[0].message).toBe(message)
    else expect(res.body.error.details[0].message).toEqual(expect.any(String))
  })

  it('no query at all: 400 on both "from" and "to"', async () => {
    setNow(T)
    const res = await summary('', cookies.quantum)
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['from', 'to'])
  })

  it('a repeated key is 400 on that key, not a 500', async () => {
    setNow(T)
    const res = await summary('?from=2030-11-01&from=2030-11-02&to=2030-11-30', cookies.quantum)
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(['from'])
  })

  it('the longest range is 366 days counting both ends: 366 is 200, 367 is 400', async () => {
    setNow(T)
    expect((await summary('?from=2030-01-01&to=2031-01-01', cookies.quantum)).status).toBe(200)
    expect((await summary('?from=2030-01-01&to=2031-01-02', cookies.quantum)).status).toBe(400)
  })

  it('a bad query writes nothing', async () => {
    setNow(T)
    const before = await tableCounts()
    for (const [, query] of bad) await summary(query, cookies.quantum)
    expect(await tableCounts()).toEqual(before)
  })

  it('a range with no events: 200 with zero counts, both rates null and no rows', async () => {
    setNow(T)
    const res = await summary('?from=2040-01-01&to=2040-01-31', cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      from: '2040-01-01',
      to: '2040-01-31',
      events: 0,
      cancelledEvents: 0,
      registrations: 0,
      checkIns: 0,
      averageFillRate: null,
      attendanceRate: null,
      rows: [],
    })
  })

  it('a range that holds only a cancelled event: 200, 0 events, 1 cancelled, rates null', async () => {
    setNow(T)
    const res = await summary('?from=2030-11-10&to=2030-11-10', cookies.quantum)
    expect(res.body).toMatchObject({ events: 0, cancelledEvents: 1, registrations: 0, checkIns: 0, averageFillRate: null, attendanceRate: null, rows: [] })
  })
})

describe('TEST-R-04 (I) · AC-R-04, NFR-01, NFR-02: who may ask', () => {
  it('a participant gets 403 and a visitor 401', async () => {
    setNow(T)
    expect((await summary(NOV, cookies.mint)).status).toBe(403)
    expect((await summary(NOV)).status).toBe(401)
  })

  it('the order is 401, then 403, then 400: a visitor or a participant with a bad query never sees the validation', async () => {
    setNow(T)
    expect((await summary('?from=nope')).status).toBe(401)
    expect((await summary('?from=nope', cookies.mint)).status).toBe(403)
    expect((await summary('?from=nope', cookies.quantum)).status).toBe(400)
  })

  it('the 403 and 401 bodies carry no numbers', async () => {
    setNow(T)
    const forbidden = await summary(NOV, cookies.mint)
    const visitor = await summary(NOV)
    expect(forbidden.body).toEqual({ error: { code: 'FORBIDDEN', message: expect.any(String) } })
    expect(visitor.body).toEqual({ error: { code: 'UNAUTHENTICATED', message: expect.any(String) } })
  })
})

// TEST-B-03 rows (E-21), SDS §7.1: the permission-matrix cells of the new endpoint. TEST-SR2-03 has its route row in
// helpers/routes.ts.
describe('TEST-B-03 rows (E-21) GET /api/organizer/summary', () => {
  it('visitor 401; participant 403; an organizer 200 and sees only their own events', async () => {
    setNow(T)
    expect((await summary(NOV)).status).toBe(401)
    expect((await summary(NOV, cookies.mint)).status).toBe(403)
    expect((await summary(NOV, cookies.quantum)).status).toBe(200)
    const dragon = await summary(NOV, cookies.dragon)
    expect(dragon.status).toBe(200)
    expect(dragon.body.events).toBe(0)
    expect(dragon.body.rows).toEqual([])
  })
})
