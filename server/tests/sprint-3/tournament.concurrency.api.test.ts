import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from '../../src/domain/password.js'
import { TEST_ORIGIN, makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { HOUR, MINUTE, makeUser, prisma, resetDb } from '../helpers/db.js'

// TEST-W-06 (AC-W-06, NFR-05), Sprint 3 STS §1.4. E-26 … E-30 lock the event row as E-09, E-13, E-15, E-16 and E-18 do
// (SDS §4.3a), so two "pair the next round" clicks at the same moment give one 201 and one 409, one new round and every
// entry paired once. 20 rounds, on the real clock: every event started 30 minutes ago, so it is in progress.
const app = makeApp()
const ROUNDS = 20
const PLAYERS = 5 // 5 entries: 3 rounds by default, a bye every round, so a double pairing would show

let ownerId = 0
let owner = ''
const playerIds: number[] = []

beforeAll(async () => {
  await resetDb()
  const password = 'race-test-password'
  const passwordHash = await hashPassword(password)
  const organizer = await makeUser('ORGANIZER', 'Race Owner', { passwordHash })
  ownerId = organizer.id
  for (let i = 0; i < PLAYERS; i++) playerIds.push((await makeUser('PARTICIPANT', `Race Player ${i + 1}`, { passwordHash })).id)
  const res = await signIn(request(app), organizer.email, password)
  expect(res.status).toBe(200)
  owner = cookieHeader(readSessionCookie(res)!.value)
}, 120_000)
afterAll(() => prisma.$disconnect())

const post = (path: string) => request(app).post(path).set('Origin', TEST_ORIGIN).set('Cookie', owner).send({})

/** A tournament started through E-26 with round 1 fully reported, ready for round 2. */
async function roundOneDone() {
  const startAt = new Date(Date.now() - 30 * MINUTE)
  const event = await prisma.event.create({
    data: {
      organizerId: ownerId,
      title: 'Race tournament',
      type: 'TOURNAMENT',
      format: 'CONSTRUCTED',
      venueName: 'Race Venue',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt: new Date(startAt.getTime() + 5 * HOUR),
      capacity: 32,
      publishedAt: new Date(startAt.getTime() - 24 * HOUR),
    },
  })
  for (const [i, participantId] of playerIds.entries()) {
    await prisma.registration.create({
      data: { eventId: event.id, participantId, status: 'CHECKED_IN', createdAt: new Date(startAt.getTime() - 2 * HOUR + i * 1000), checkedInAt: startAt, checkedInById: ownerId },
    })
  }
  const started = await post(`/api/organizer/events/${event.id}/tournament/start`)
  expect(started.status).toBe(201)
  await prisma.match.updateMany({ where: { round: { eventId: event.id }, aWins: null }, data: { aWins: 2, bWins: 0, draws: 0, reportedAt: new Date(), reportedById: ownerId } })
  return event
}

describe('TEST-W-06 — two E-27 calls at once (AC-W-06, NFR-05)', () => {
  it(`${ROUNDS} rounds: one 201 and one 409 ROUND_NOT_COMPLETE, exactly one round 2, every entry paired once`, async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const event = await roundOneDone()
      const results = await Promise.all([post(`/api/organizer/events/${event.id}/tournament/rounds`), post(`/api/organizer/events/${event.id}/tournament/rounds`)])
      const outcome = results.map((r) => `${r.status} ${r.body.error?.code ?? r.body.currentRound}`).sort()
      expect(outcome, `round ${round}`).toEqual(['201 2', '409 ROUND_NOT_COMPLETE'])

      const rounds = await prisma.tournamentRound.findMany({ where: { eventId: event.id }, include: { matches: true }, orderBy: { number: 'asc' } })
      expect(rounds.map((r) => r.number), `round ${round}`).toEqual([1, 2])
      const second = rounds[1]!.matches
      const entries = second.flatMap((m) => [m.entryAId, m.entryBId]).filter((x): x is number => x !== null)
      expect(entries.length, `round ${round}: entries paired`).toBe(PLAYERS)
      expect(new Set(entries).size, `round ${round}: each entry once`).toBe(PLAYERS)
      expect(second.filter((m) => m.entryBId === null), `round ${round}: one bye`).toHaveLength(1)
    }
  }, 300_000)
})
