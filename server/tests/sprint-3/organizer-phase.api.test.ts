import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { resetNow, setNow } from '../../src/clock.js'
import { makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb } from '../helpers/db.js'

// TEST-Y-01 (I) · Feature-Y, E-07 GET /api/organizer/events gains `phase` (Sprint 3 contracts §8a; AC-Y-01, FR-07, NFR-11).
// The phase is decided on the server clock (§0.1): a draft is DRAFT, a cancelled event is CANCELLED, otherwise UPCOMING
// below startAt, IN_PROGRESS from startAt to just before endAt, ENDED from endAt. The order and every other field are
// the ones E-07 already sent, and another organizer's events never appear.
const app = makeApp()
const SEED_PASSWORD = 'test-only-seed-password'
const HOUR = 3_600_000
const T = new Date('2030-11-20T10:00:00.000Z')

let quantum = ''
let ids = { quantum: 0, dragon: 0 }

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}
const makeEvent = (title: string, startAt: Date, endAt: Date, over: { status?: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'; owner?: 'quantum' | 'dragon' } = {}) => {
  const organizerId = ids[over.owner ?? 'quantum']
  const status = over.status ?? 'PUBLISHED'
  return prisma.event.create({
    data: {
      organizerId,
      title,
      type: 'CASUAL',
      format: 'CONSTRUCTED',
      venueName: 'Phase Venue',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt,
      capacity: 8,
      status,
      publishedAt: status === 'DRAFT' ? null : new Date(T.getTime() - 14 * 24 * HOUR),
      ...(status === 'CANCELLED' ? { cancelledAt: T, cancelledById: organizerId, cancelReason: 'Store closed for repairs.' } : {}),
    },
  })
}
const list = async (cookie = quantum) => {
  const res = await request(app).get('/api/organizer/events').set('Cookie', cookie)
  expect(res.status).toBe(200)
  return res.body.items as { id: number; title: string; status: string; phase?: string; startAt: string; capacity: number; registeredCount: number }[]
}
const phaseOf = (items: Awaited<ReturnType<typeof list>>, title: string) => items.find((i) => i.title === title)?.phase

beforeAll(async () => {
  await resetDb()
  await seed(prisma, SEED_PASSWORD)
  setNow(T)
  quantum = await sessionFor('quantum@organizer.example')
  ids = {
    quantum: (await prisma.user.findUniqueOrThrow({ where: { email: 'quantum@organizer.example' } })).id,
    dragon: (await prisma.user.findUniqueOrThrow({ where: { email: 'dragon@organizer.example' } })).id,
  }
  await makeEvent('Y draft', new Date(T.getTime() + 48 * HOUR), new Date(T.getTime() + 50 * HOUR), { status: 'DRAFT' })
  await makeEvent('Y upcoming', new Date(T.getTime() + 24 * HOUR), new Date(T.getTime() + 27 * HOUR))
  await makeEvent('Y in progress', new Date(T.getTime() - HOUR), new Date(T.getTime() + 2 * HOUR))
  await makeEvent('Y ended', new Date(T.getTime() - 6 * HOUR), new Date(T.getTime() - 3 * HOUR))
  await makeEvent('Y cancelled upcoming', new Date(T.getTime() + 24 * HOUR), new Date(T.getTime() + 26 * HOUR), { status: 'CANCELLED' })
  await makeEvent('Y cancelled past', new Date(T.getTime() - 6 * HOUR), new Date(T.getTime() - 3 * HOUR), { status: 'CANCELLED' })
  await makeEvent('Y starts exactly now', T, new Date(T.getTime() + 3 * HOUR))
  await makeEvent('Y ends exactly now', new Date(T.getTime() - 3 * HOUR), T)
  await makeEvent('Y one ms before the start', new Date(T.getTime() + 1), new Date(T.getTime() + 3 * HOUR))
  await makeEvent('Y one ms before the end', new Date(T.getTime() - 3 * HOUR), new Date(T.getTime() + 1))
  await makeEvent('Y other organizer', new Date(T.getTime() + 24 * HOUR), new Date(T.getTime() + 26 * HOUR), { owner: 'dragon' })
})
afterAll(() => resetNow())

describe('TEST-Y-01 (I) E-07 phase (AC-Y-01)', () => {
  it('each owned event carries its phase on the server clock', async () => {
    const items = await list()
    expect(phaseOf(items, 'Y draft')).toBe('DRAFT')
    expect(phaseOf(items, 'Y upcoming')).toBe('UPCOMING')
    expect(phaseOf(items, 'Y in progress')).toBe('IN_PROGRESS')
    expect(phaseOf(items, 'Y ended')).toBe('ENDED')
    expect(phaseOf(items, 'Y cancelled upcoming')).toBe('CANCELLED')
    expect(phaseOf(items, 'Y cancelled past')).toBe('CANCELLED')
  })

  it('at exactly startAt it is IN_PROGRESS and at exactly endAt it is ENDED; one millisecond earlier it is the other side', async () => {
    const items = await list()
    expect(phaseOf(items, 'Y starts exactly now')).toBe('IN_PROGRESS')
    expect(phaseOf(items, 'Y ends exactly now')).toBe('ENDED')
    expect(phaseOf(items, 'Y one ms before the start')).toBe('UPCOMING')
    expect(phaseOf(items, 'Y one ms before the end')).toBe('IN_PROGRESS')
  })

  it('moves with the clock: the same upcoming event is IN_PROGRESS at its start and ENDED at its end', async () => {
    const upcoming = (await list()).find((i) => i.title === 'Y upcoming')!
    const start = new Date(upcoming.startAt).getTime()
    try {
      // A session made at T has expired a day later, so each moment signs in again on the moved clock.
      setNow(new Date(start))
      expect(phaseOf(await list(await sessionFor('quantum@organizer.example')), 'Y upcoming')).toBe('IN_PROGRESS')
      setNow(new Date(start + 3 * HOUR))
      expect(phaseOf(await list(await sessionFor('quantum@organizer.example')), 'Y upcoming')).toBe('ENDED')
    } finally {
      setNow(T)
      quantum = await sessionFor('quantum@organizer.example') // a new sign-in replaces the earlier session
    }
  })

  it('keeps the order (startAt, then id) and the other fields, and never lists another organizer\'s event', async () => {
    const items = await list()
    const starts = items.map((i) => new Date(i.startAt).getTime())
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    const row = items.find((i) => i.title === 'Y upcoming')!
    expect(row).toMatchObject({ status: 'PUBLISHED', capacity: 8, registeredCount: 0 })
    expect(items.map((i) => i.title)).not.toContain('Y other organizer')
    for (const i of items) expect(i.phase).toBeTruthy()
  })
})
