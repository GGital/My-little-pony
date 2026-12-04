import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { resetNow, setNow } from '../../src/clock.js'
import { makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb, tableCounts } from '../helpers/db.js'

// Feature-Q, E-20 GET /api/organizer/events/:id/attendance (Sprint 3 contracts §2, §0.1, §0.2). STS §2.2: TEST-Q-01 …
// Q-04 (I). The unit rules are in unit/attendance-rules.unit.test.ts. Every number is compared with an independent SQL
// count (STS §1.1 rule 3): the endpoint picks each participant's latest registration, the check below asks the table
// "is there a newer one?", so the two cannot share a mistake.
const app = makeApp()
const SEED_PASSWORD = 'test-only-seed-password'
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const T = new Date('2030-03-01T10:02:00.000Z') // "now" for most tests, 17:02 Bangkok
const E20 = (id: number | string) => `/api/organizer/events/${id}/attendance`

const cookies = { quantum: '', dragon: '', mint: '' }
const ids = { quantum: 0 }
let players: number[] = [] // 24 extra participants, so one event can be filled to its 24 seats

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}
const report = (id: number | string, cookie?: string) => {
  const req = request(app).get(E20(id))
  return cookie ? req.set('Cookie', cookie) : req
}

type Status = 'REGISTERED' | 'CHECKED_IN' | 'CANCELLED' | 'EVENT_CANCELLED'
let n = 0
/** An event of Quantum Cards written straight to the database (CH-13 forbids E-06 starts this close; STS §1.3). */
const makeEvent = (startAt: Date, endAt: Date, over: { status?: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'; capacity?: number } = {}) =>
  prisma.event.create({
    data: {
      organizerId: ids.quantum,
      title: `Attendance test ${++n}`,
      type: 'CASUAL',
      format: 'CONSTRUCTED',
      venueName: 'Quantum Cards',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt,
      capacity: over.capacity ?? 24,
      status: over.status ?? 'PUBLISHED',
      publishedAt: over.status === 'DRAFT' ? null : new Date(startAt.getTime() - 14 * DAY),
      ...(over.status === 'CANCELLED' ? { cancelledAt: T, cancelledById: ids.quantum, cancelReason: 'Store closed for repairs.' } : {}),
    },
  })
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

type SqlCounts = { active: number; checkedIn: number; registered: number; cancelled: number; eventCancelled: number }
/** Counts one row per participant, the newest, by asking the table whether a newer row exists (D-28). Not the endpoint's method. */
async function sqlCounts(eventId: number): Promise<SqlCounts> {
  const [row] = await prisma.$queryRaw<SqlCounts[]>`
    SELECT count(*) FILTER (WHERE r."status" IN ('REGISTERED', 'CHECKED_IN'))::int AS "active",
           count(*) FILTER (WHERE r."status" = 'CHECKED_IN')::int AS "checkedIn",
           count(*) FILTER (WHERE r."status" = 'REGISTERED')::int AS "registered",
           count(*) FILTER (WHERE r."status" = 'CANCELLED')::int AS "cancelled",
           count(*) FILTER (WHERE r."status" = 'EVENT_CANCELLED')::int AS "eventCancelled"
    FROM "Registration" r
    WHERE r."eventId" = ${eventId}
      AND NOT EXISTS (
        SELECT 1 FROM "Registration" newer
        WHERE newer."eventId" = r."eventId" AND newer."participantId" = r."participantId"
          AND (newer."createdAt" > r."createdAt" OR (newer."createdAt" = r."createdAt" AND newer."id" > r."id")))`
  return row!
}

/** AC-Q-01: ended, capacity 24: 15 CHECKED_IN, 5 REGISTERED, 3 CANCELLED, and one who cancelled, came back and checked in. */
const START = new Date(T.getTime() - 5 * HOUR)
const END = new Date(T.getTime() - 1 * HOUR)
let acEvent = { id: 0 }

beforeAll(async () => {
  await resetDb()
  await seed(prisma, SEED_PASSWORD)
  // Sign in on the fixed clock: a session made on the real clock has expired by T (2030).
  setNow(T)
  cookies.quantum = await sessionFor('quantum@organizer.example')
  cookies.dragon = await sessionFor('dragon@organizer.example')
  cookies.mint = await sessionFor('mint@player.example')
  ids.quantum = (await prisma.user.findUniqueOrThrow({ where: { email: 'quantum@organizer.example' } })).id

  await prisma.user.createMany({
    data: Array.from({ length: 24 }, (_, i) => ({
      email: `q-player-${i + 1}@test.example`,
      displayName: `Q Player ${i + 1}`,
      passwordHash: 'scrypt$test',
      role: 'PARTICIPANT' as const,
    })),
  })
  players = (await prisma.user.findMany({ where: { email: { startsWith: 'q-player-' } }, orderBy: { id: 'asc' }, select: { id: true } })).map((u) => u.id)

  acEvent = await makeEvent(START, END)
  for (const p of players.slice(0, 15)) await register(acEvent.id, p, 'CHECKED_IN')
  for (const p of players.slice(15, 20)) await register(acEvent.id, p, 'REGISTERED')
  for (const p of players.slice(20, 23)) await register(acEvent.id, p, 'CANCELLED')
  // The 24th player cancelled, registered again and was checked in: counted once, as checked in (D-28).
  await register(acEvent.id, players[23]!, 'CANCELLED', new Date(T.getTime() - 30 * DAY))
  await register(acEvent.id, players[23]!, 'CHECKED_IN', new Date(T.getTime() - 20 * DAY))
}, 120_000)
afterAll(async () => {
  resetNow()
  await prisma.$disconnect()
})

describe('TEST-Q-01 (I) · AC-Q-01, FR-23, BR-20, D-28: the report of an ended event', () => {
  it('the test data is what the AC says: 21 active, 16 checked in, 5 registered, 3 cancelled (independent SQL)', async () => {
    expect(await sqlCounts(acEvent.id)).toEqual({ active: 21, checkedIn: 16, registered: 5, cancelled: 3, eventCancelled: 0 })
  })

  it('200 ENDED with active 21, checkedIn 16, noShow 5, cancelled 3, attendanceRate 16/21, fillRate 21/24, each equal to the SQL count', async () => {
    setNow(T)
    const res = await report(acEvent.id, cookies.quantum)
    expect(res.status).toBe(200)
    const sql = await sqlCounts(acEvent.id)
    expect(res.body).toMatchObject({
      phase: 'ENDED',
      capacity: 24,
      active: sql.active,
      checkedIn: sql.checkedIn,
      noShow: sql.registered,
      cancelled: sql.cancelled,
      eventCancelled: sql.eventCancelled,
    })
    expect([res.body.active, res.body.checkedIn, res.body.noShow, res.body.cancelled]).toEqual([21, 16, 5, 3])
    expect(res.body.attendanceRate).toBe(16 / 21)
    expect(res.body.fillRate).toBe(21 / 24)
    expect(res.body.event).toMatchObject({ id: acEvent.id, capacity: 24, status: 'PUBLISHED', registeredCount: 21 })
  })

  it('a re-registered player is not counted as cancelled (D-28): 3, not 4', async () => {
    setNow(T)
    expect((await report(acEvent.id, cookies.quantum)).body.cancelled).toBe(3)
  })

  it('returns only the contract fields: no participant, email or id leaks (BR-16)', async () => {
    setNow(T)
    const res = await report(acEvent.id, cookies.quantum)
    expect(Object.keys(res.body).sort()).toEqual(
      ['active', 'attendanceRate', 'cancelReason', 'cancelled', 'capacity', 'checkedIn', 'event', 'eventCancelled', 'fillRate', 'noShow', 'phase'],
    )
    expect(JSON.stringify(res.body)).not.toMatch(/@|participantId|Q Player/)
  })

  it('reads the database each time (SD-13): a check-in made after the first read shows in the next one', async () => {
    setNow(T)
    const event = await makeEvent(START, END, { capacity: 8 })
    const [a, b] = players as [number, number]
    await register(event.id, a, 'CHECKED_IN')
    const reg = await register(event.id, b, 'REGISTERED')
    expect((await report(event.id, cookies.quantum)).body).toMatchObject({ checkedIn: 1, noShow: 1, attendanceRate: 0.5 })
    await prisma.registration.update({ where: { id: reg.id }, data: { status: 'CHECKED_IN', checkedInAt: T, checkedInById: ids.quantum } })
    expect((await report(event.id, cookies.quantum)).body).toMatchObject({ checkedIn: 2, noShow: 0, attendanceRate: 1 })
  })
})

describe('TEST-Q-02 (I) · AC-Q-02, BR-20, NFR-11: no-shows count only after the end, on the server clock', () => {
  it('at endAt − 1 min: IN_PROGRESS, noShow null, attendanceRate null, the other numbers already there', async () => {
    setNow(new Date(END.getTime() - MIN))
    const res = await report(acEvent.id, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ phase: 'IN_PROGRESS', noShow: null, attendanceRate: null, active: 21, checkedIn: 16, cancelled: 3, fillRate: 21 / 24 })
  })

  it('at endAt: ENDED with the numbers of AC-Q-01', async () => {
    setNow(END)
    const res = await report(acEvent.id, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ phase: 'ENDED', noShow: 5, attendanceRate: 16 / 21, active: 21, checkedIn: 16, cancelled: 3 })
  })

  it('before the start the phase is UPCOMING and the no-show fields are null too', async () => {
    setNow(new Date(START.getTime() - MIN))
    expect((await report(acEvent.id, cookies.quantum)).body).toMatchObject({ phase: 'UPCOMING', noShow: null, attendanceRate: null })
    setNow(T)
  })
})

describe('TEST-Q-03 (I) · AC-Q-03, BR-20: nothing to divide is null, never an error', () => {
  it('an ended event with no registrations: 200, zeros, attendanceRate null, noShow 0', async () => {
    setNow(T)
    const event = await makeEvent(START, END)
    const res = await report(event.id, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ phase: 'ENDED', active: 0, checkedIn: 0, noShow: 0, cancelled: 0, eventCancelled: 0, attendanceRate: null, fillRate: 0 })
  })

  it('an ended event where all 4 registrations were cancelled: cancelled 4, attendanceRate null', async () => {
    setNow(T)
    const event = await makeEvent(START, END)
    for (const p of players.slice(0, 4)) await register(event.id, p, 'CANCELLED')
    const res = await report(event.id, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ phase: 'ENDED', active: 0, checkedIn: 0, noShow: 0, cancelled: 4, attendanceRate: null })
    expect(await sqlCounts(event.id)).toMatchObject({ active: 0, cancelled: 4 })
  })

  it('a cancelled event with 3 EVENT_CANCELLED: phase CANCELLED, eventCancelled 3, both rates null, and the reason', async () => {
    setNow(T)
    // Its time has also passed: CANCELLED wins over ENDED.
    const event = await makeEvent(START, END, { status: 'CANCELLED' })
    for (const p of players.slice(0, 3)) await register(event.id, p, 'EVENT_CANCELLED')
    const res = await report(event.id, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      phase: 'CANCELLED',
      eventCancelled: 3,
      active: 0,
      checkedIn: 0,
      noShow: null,
      attendanceRate: null,
      fillRate: null,
      cancelReason: 'Store closed for repairs.',
    })
    expect((await sqlCounts(event.id)).eventCancelled).toBe(3)
  })

  it('a draft works too: 200 with all zeros, phase UPCOMING, no reason (an owner never meets an error page)', async () => {
    setNow(T)
    const event = await makeEvent(new Date(T.getTime() + 3 * DAY), new Date(T.getTime() + 3 * DAY + 4 * HOUR), { status: 'DRAFT' })
    const res = await report(event.id, cookies.quantum)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      phase: 'UPCOMING', active: 0, checkedIn: 0, noShow: null, cancelled: 0, eventCancelled: 0, fillRate: 0, attendanceRate: null, cancelReason: null,
    })
    expect(res.body.event.status).toBe('DRAFT')
  })

  it('an ended event is not CANCELLED and carries no reason', async () => {
    setNow(T)
    expect((await report(acEvent.id, cookies.quantum)).body.cancelReason).toBeNull()
  })
})

describe('TEST-Q-04 (I) · AC-Q-04, BR-14, NFR-02: who may read the report', () => {
  it('another organizer 404 byte-identical to 999999; participant 403; visitor 401; abc 400; nothing is written', async () => {
    setNow(T)
    const before = await tableCounts()

    const missing = await report(999999, cookies.quantum)
    expect([missing.status, missing.body.error?.code]).toEqual([404, 'EVENT_NOT_FOUND'])
    const other = await report(acEvent.id, cookies.dragon)
    expect(other.status).toBe(404)
    expect(other.text).toBe(missing.text)

    const player = await report(acEvent.id, cookies.mint)
    expect([player.status, player.body.error?.code]).toEqual([403, 'FORBIDDEN'])
    expect((await report(acEvent.id)).status).toBe(401)
    const bad = await report('abc', cookies.quantum)
    expect([bad.status, bad.body.error?.code]).toEqual([400, 'INVALID_PATH_PARAMETER'])

    expect(await tableCounts()).toEqual(before)
  })

  it("a draft of another organizer is the same 404 (the owner's drafts are the only ones that exist for the caller)", async () => {
    setNow(T)
    const draft = await makeEvent(new Date(T.getTime() + 3 * DAY), new Date(T.getTime() + 3 * DAY + 4 * HOUR), { status: 'DRAFT' })
    const missing = await report(999999, cookies.dragon)
    const res = await report(draft.id, cookies.dragon)
    expect(res.status).toBe(404)
    expect(res.text).toBe(missing.text)
  })
})

// TEST-B-03 rows (E-20), SDS §7.1: the permission-matrix cells of the new endpoint. TEST-SR2-03 has its route row in
// helpers/routes.ts.
describe('TEST-B-03 rows (E-20) GET /api/organizer/events/:id/attendance', () => {
  it('visitor 401; participant 403; another organizer 404; the owner 200', async () => {
    setNow(T)
    expect((await report(acEvent.id)).status).toBe(401)
    expect((await report(acEvent.id, cookies.mint)).status).toBe(403)
    expect((await report(acEvent.id, cookies.dragon)).status).toBe(404)
    expect((await report(acEvent.id, cookies.quantum)).status).toBe(200)
  })
})
