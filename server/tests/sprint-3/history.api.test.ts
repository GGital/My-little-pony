import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { resetNow, setNow } from '../../src/clock.js'
import { makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb } from '../helpers/db.js'

// Feature-S, E-22 GET /api/me/history?page (Sprint 3 contracts §4, §0.1, §0.2). STS §2.4: TEST-S-01 … S-04 (I).
// TEST-S-05 is the client and E2E test. Each player below is a fresh account that copies Mint's password hash, so the
// lists are exactly what each test writes and the seed's own registrations (EV-1 … EV-11) never leak into a count.
const app = makeApp()
const SEED_PASSWORD = 'test-only-seed-password'
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const T = new Date('2030-03-01T10:02:00.000Z') // "now" for most tests
const at = (ms: number) => new Date(T.getTime() + ms)
const E22 = (query = '') => `/api/me/history${query}`

type Status = 'REGISTERED' | 'CHECKED_IN' | 'CANCELLED' | 'EVENT_CANCELLED'
type Who = 'mint' | 'ploy' | 'nok' | 'ria' | 'sam' | 'pia'
const users = {} as Record<Who, { id: number; email: string; name: string; cookie: string }>
const cookies = { quantum: '' }
let quantumId = 0
let n = 0

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}
const history = (cookie?: string, query = '') => {
  const req = request(app).get(E22(query))
  return cookie ? req.set('Cookie', cookie) : req
}

/** An event of Quantum Cards written straight to the database (CH-13 forbids E-06 starts this close; STS §1.3). */
const makeEvent = (startAt: Date, endAt: Date, over: { status?: 'PUBLISHED' | 'CANCELLED'; title?: string } = {}) =>
  prisma.event.create({
    data: {
      organizerId: quantumId,
      title: over.title ?? `History test ${++n}`,
      type: 'CASUAL',
      format: 'CONSTRUCTED',
      venueName: 'Quantum Cards',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt,
      capacity: 24,
      status: over.status ?? 'PUBLISHED',
      publishedAt: new Date(startAt.getTime() - 14 * DAY),
      ...(over.status === 'CANCELLED' ? { cancelledAt: T, cancelledById: quantumId, cancelReason: 'Store closed for repairs.' } : {}),
    },
  })
const register = (eventId: number, who: Who, status: Status, createdAt?: Date) =>
  prisma.registration.create({
    data: {
      eventId,
      participantId: users[who].id,
      status,
      ...(createdAt ? { createdAt } : {}),
      ...(status === 'CANCELLED' || status === 'EVENT_CANCELLED' ? { cancelledAt: T } : {}),
      ...(status === 'CHECKED_IN' ? { checkedInAt: T, checkedInById: quantumId } : {}),
    },
  })
/** A finished event that ended `daysAgo` days before T. */
const endedEvent = (daysAgo: number, title?: string) => makeEvent(at(-daysAgo * DAY - 4 * HOUR), at(-daysAgo * DAY), { title })

type Item = {
  registrationId: number
  finalStatus: string
  event: { id: number; title: string }
  cancelReason: string | null
}
type Body = { items: Item[]; meta: { page: number; pageSize: number; totalItems: number } }

const ids = { a: 0, b: 0, c: 0, d: 0, y: 0, inProgress: 0, upcoming: 0 }
const regIds = { ploy: [] as number[] }

beforeAll(async () => {
  await resetDb()
  await seed(prisma, SEED_PASSWORD)
  setNow(T) // sign in on the fixed clock: a session made on the real clock has expired by 2030
  quantumId = (await prisma.user.findUniqueOrThrow({ where: { email: 'quantum@organizer.example' } })).id
  cookies.quantum = await sessionFor('quantum@organizer.example')

  const mint = await prisma.user.findUniqueOrThrow({ where: { email: 'mint@player.example' } })
  const people: [Who, string][] = [
    ['mint', 'Hist Mint'],
    ['ploy', 'Hist Ploy'],
    ['nok', 'Hist Nok'],
    ['ria', 'Hist Ria'],
    ['sam', 'Hist Sam'],
    ['pia', 'Hist Pia'],
  ]
  for (const [who, name] of people) {
    const email = `hist-${who}@player.example`
    const user = await prisma.user.create({
      data: { email, displayName: name, passwordHash: mint.passwordHash, role: 'PARTICIPANT' },
    })
    users[who] = { id: user.id, email, name, cookie: await sessionFor(email) }
  }

  // AC-S-01: Mint's four registrations, one of each final status, and an event of each kind.
  const a = await endedEvent(3, 'History A attended')
  const b = await endedEvent(2, 'History B no-show')
  const c = await makeEvent(at(3 * DAY), at(3 * DAY + 4 * HOUR), { title: 'History C cancelled' })
  const d = await makeEvent(at(1 * DAY), at(1 * DAY + 4 * HOUR), { status: 'CANCELLED', title: 'History D event cancelled' })
  Object.assign(ids, { a: a.id, b: b.id, c: c.id, d: d.id })
  await register(a.id, 'mint', 'CHECKED_IN')
  await register(b.id, 'mint', 'REGISTERED')
  await register(c.id, 'mint', 'CANCELLED')
  await register(d.id, 'mint', 'EVENT_CANCELLED')

  // AC-S-02: Ria cancelled, registered again and was checked in on event Y, which has ended.
  const y = await endedEvent(5, 'History Y re-registered')
  ids.y = y.id
  await register(y.id, 'ria', 'CANCELLED', at(-30 * DAY))
  await register(y.id, 'ria', 'CHECKED_IN', at(-20 * DAY))

  // AC-S-03: Sam is registered on an upcoming event and checked in on an event that is in progress at T.
  const upcoming = await makeEvent(at(2 * DAY), at(2 * DAY + 4 * HOUR), { title: 'History upcoming' })
  const inProgress = await makeEvent(at(-1 * HOUR), at(3 * HOUR), { title: 'History in progress' })
  ids.upcoming = upcoming.id
  ids.inProgress = inProgress.id
  await register(upcoming.id, 'sam', 'REGISTERED')
  await register(inProgress.id, 'sam', 'CHECKED_IN')

  // AC-S-04: Ploy also has history (one attended, one cancelled).
  const p1 = await endedEvent(4, 'History Ploy attended')
  const p2 = await endedEvent(6, 'History Ploy no-show')
  regIds.ploy.push((await register(p1.id, 'ploy', 'CHECKED_IN')).id, (await register(p2.id, 'ploy', 'REGISTERED')).id)

  // AC-S-05 (paging): Pia has 25 finished events, one per day, the newest 10 days ago.
  for (let i = 0; i < 25; i++) {
    const e = await endedEvent(10 + i, `History Pia ${String(i + 1).padStart(2, '0')}`)
    await register(e.id, 'pia', 'CANCELLED')
  }
}, 180_000)
afterAll(async () => {
  resetNow()
  await prisma.$disconnect()
})

describe('TEST-S-01 (I) · AC-S-01, FR-25, BR-20: the four final statuses, newest event first', () => {
  it('200 with 4 items: CANCELLED, EVENT_CANCELLED, NO_SHOW, ATTENDED, newest event first', async () => {
    setNow(T)
    const res = await history(users.mint.cookie)
    expect(res.status).toBe(200)
    const body = res.body as Body
    expect(body.items.map((i) => i.finalStatus)).toEqual(['CANCELLED', 'EVENT_CANCELLED', 'NO_SHOW', 'ATTENDED'])
    expect(body.items.map((i) => i.event.id)).toEqual([ids.c, ids.d, ids.b, ids.a])
    expect(body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 4 })
  })

  it('the EVENT_CANCELLED item carries the owner\'s reason; the other three carry null', async () => {
    setNow(T)
    const body = (await history(users.mint.cookie)).body as Body
    const byStatus = Object.fromEntries(body.items.map((i) => [i.finalStatus, i.cancelReason]))
    expect(byStatus).toEqual({
      CANCELLED: null,
      EVENT_CANCELLED: 'Store closed for repairs.',
      NO_SHOW: null,
      ATTENDED: null,
    })
  })

  it('each item is the event card (EventSummary) plus registrationId, with the stored registration id', async () => {
    setNow(T)
    const body = (await history(users.mint.cookie)).body as Body
    const stored = await prisma.registration.findMany({ where: { participantId: users.mint.id } })
    expect(body.items.map((i) => i.registrationId).sort()).toEqual(stored.map((r) => r.id).sort())
    expect(body.items[0]!.event).toMatchObject({ id: ids.c, title: 'History C cancelled', venueName: 'Quantum Cards', city: 'Bangkok' })
  })

  it('paging: 25 items give 20 on page 1 and 5 on page 2, newest event first, totalItems 25', async () => {
    setNow(T)
    const p1 = (await history(users.pia.cookie)).body as Body
    const p2 = (await history(users.pia.cookie, '?page=2')).body as Body
    expect(p1.items).toHaveLength(20)
    expect(p1.meta).toEqual({ page: 1, pageSize: 20, totalItems: 25 })
    expect(p2.items).toHaveLength(5)
    expect(p2.meta).toEqual({ page: 2, pageSize: 20, totalItems: 25 })
    const titles = [...p1.items, ...p2.items].map((i) => i.event.title)
    expect(titles).toEqual(Array.from({ length: 25 }, (_, i) => `History Pia ${String(i + 1).padStart(2, '0')}`))
  })
})

describe('TEST-S-02 (I) · AC-S-02, D-28: a re-registered player counts once per event', () => {
  it('cancelled, then registered again and checked in on an ended event: one item, ATTENDED', async () => {
    setNow(T)
    const body = (await history(users.ria.cookie)).body as Body
    const forY = body.items.filter((i) => i.event.id === ids.y)
    expect(forY).toHaveLength(1)
    expect(forY[0]!.finalStatus).toBe('ATTENDED')
    expect(body.items).toHaveLength(1)
    expect(body.meta.totalItems).toBe(1)
  })

  it('the latest registration decides, not the oldest: the item is the checked-in row', async () => {
    setNow(T)
    const body = (await history(users.ria.cookie)).body as Body
    const latest = await prisma.registration.findFirstOrThrow({
      where: { eventId: ids.y, participantId: users.ria.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    })
    expect(body.items[0]!.registrationId).toBe(latest.id)
  })
})

describe('TEST-S-03 (I) · AC-S-03, NFR-11: upcoming and in-progress registrations are not history yet', () => {
  it('before the in-progress event ends: neither the upcoming nor the in-progress registration appears', async () => {
    setNow(T)
    const res = await history(users.sam.cookie)
    expect(res.status).toBe(200)
    expect((res.body as Body).items).toEqual([])
    expect((res.body as Body).meta.totalItems).toBe(0)
  })

  it('one millisecond before endAt it is still absent; at endAt it appears as ATTENDED; the upcoming one stays absent', async () => {
    const end = (await prisma.event.findUniqueOrThrow({ where: { id: ids.inProgress } })).endAt
    setNow(new Date(end.getTime() - 1))
    expect(((await history(users.sam.cookie)).body as Body).items).toEqual([])
    setNow(end) // at exactly endAt the event has ended (§0.1)
    const body = (await history(users.sam.cookie)).body as Body
    expect(body.items.map((i) => [i.event.id, i.finalStatus])).toEqual([[ids.inProgress, 'ATTENDED']])
    setNow(T)
  })
})

describe('TEST-S-04 (I) · AC-S-04, BR-16, NFR-02: own history only', () => {
  it('Mint\'s response holds only Mint\'s items and no trace of Ploy: no name, no id, none of her registrations', async () => {
    setNow(T)
    const res = await history(users.mint.cookie)
    expect(res.status).toBe(200)
    const text = JSON.stringify(res.body)
    expect(text).not.toContain(users.ploy.name)
    expect(text).not.toContain(users.ploy.email)
    expect(text).not.toContain(`"participantId":${users.ploy.id}`)
    expect(text).not.toContain('participantId')
    const returned = (res.body as Body).items.map((i) => i.registrationId)
    for (const ployReg of regIds.ploy) expect(returned).not.toContain(ployReg)
    const owners = await prisma.registration.findMany({ where: { id: { in: returned } }, select: { participantId: true } })
    expect(new Set(owners.map((o) => o.participantId))).toEqual(new Set([users.mint.id]))
  })

  it('an organizer gets 403, a visitor 401', async () => {
    setNow(T)
    expect((await history(cookies.quantum)).status).toBe(403)
    expect((await history()).status).toBe(401)
  })

  it('page=0 is 400; so are page=-1, page=abc and page=1.5; a page past the end is 200 with no items', async () => {
    setNow(T)
    for (const q of ['?page=0', '?page=-1', '?page=abc', '?page=1.5']) {
      expect((await history(users.mint.cookie, q)).status, q).toBe(400)
    }
    const past = await history(users.mint.cookie, '?page=2')
    expect(past.status).toBe(200)
    expect((past.body as Body).items).toEqual([])
    expect((past.body as Body).meta.totalItems).toBe(4)
  })

  it('a player with no history gets 200 with no items (the empty state is the page\'s job)', async () => {
    setNow(T)
    const res = await history(users.nok.cookie)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ items: [], meta: { page: 1, pageSize: 20, totalItems: 0 } })
  })
})

// TEST-B-03 rows (E-22), SDS §7.1: the permission-matrix cells of the new endpoint. TEST-SR2-03 has its route row in
// helpers/routes.ts.
describe('TEST-B-03 rows (E-22) GET /api/me/history', () => {
  it('visitor 401; organizer 403; the participant 200', async () => {
    setNow(T)
    expect((await history()).status).toBe(401)
    expect((await history(cookies.quantum)).status).toBe(403)
    expect((await history(users.mint.cookie)).status).toBe(200)
  })
})
