import { pathToFileURL } from 'node:url'
import { Prisma, PrismaClient, type EventFormat, type EventType, type Game, type RegistrationStatus } from '@prisma/client'
import { hashPassword } from '../src/domain/password.js'
import { assertPerfDatabase } from './perf-guard.mjs'

// SR-06 (S3-08, contracts §10): fills a SEPARATE database with 20 organizers, 500 events and 5,000 registrations for
// the performance run (NFR-12). `npm --prefix server run seed:perf`. All values are synthetic.
//   - It needs DATABASE_URL_PERF, refuses to run when that equals DATABASE_URL or DATABASE_URL_TEST, and refuses a
//     URL that does not name "perf", so it can never empty a development or test database.
//   - It first empties the perf database, so a second run gives the same data again.
//   - Deterministic: a fixed-seed generator makes every choice, so the same rows come out each time. Times are
//     relative to the moment the seed runs (as in prisma/seed.ts), so "upcoming" stays upcoming.
//   - Organizer 01 is the busiest (30% of the events). Event 1 is the largest: ended, 200 registrations (E-20).
export const PERF_EVENTS = 500
export const PERF_REGISTRATIONS = 5000
export const PERF_ORGANIZERS = 20
export const PERF_PARTICIPANTS = 300
/** The contract's filtered E-04 request (q=store, game=MAGIC, seatsAvailable, page 3) needs rows 41-60 to exist. */
export const PERF_MIN_FILTER_MATCHES = 41
export const BUSIEST_ORGANIZER_EMAIL = 'perf-organizer-01@perf.example'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** mulberry32: a tiny seeded generator, so no `Math.random` ever decides the data. */
function generator(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)] as T
  const chance = (p: number) => next() < p
  return { next, int, pick, chance }
}

const GAMES: Game[] = ['MAGIC', 'POKEMON', 'YUGIOH', 'ONE_PIECE', 'DIGIMON', 'LORCANA', 'OTHER']
const TYPES: EventType[] = ['CASUAL', 'TOURNAMENT', 'RELEASE']
const FORMATS: EventFormat[] = ['CONSTRUCTED', 'SEALED', 'DRAFT']
const KINDS = ['Friday Night', 'Sunday League', 'Store Championship', 'Draft Night', 'Release Weekend', 'Casual Meetup']
const STORES = ['Card Store', 'Hobby Store', 'Game Store', 'Dragon Hall', 'Quantum Corner']
const CITIES = ['Bangkok', 'Nonthaburi', 'Chiang Mai', 'Phuket', 'Khon Kaen']

export { assertPerfDatabase }

export async function seedPerf(prisma: PrismaClient, password = process.env.SEED_PASSWORD, now = new Date()): Promise<void> {
  if (!password || password.length < 12) throw new Error('SEED_PASSWORD (at least 12 characters) is required')
  const r = generator(20261206)
  const t0 = now.getTime()

  await prisma.$executeRawUnsafe(
    'TRUNCATE "Registration", "EventChange", "TournamentEntry", "TournamentRound", "Event", "Session", "LoginAttempt", "User" RESTART IDENTITY CASCADE',
  )

  const passwordHash = await hashPassword(password)
  const pad = (n: number) => String(n).padStart(2, '0')
  await prisma.user.createMany({
    data: [
      ...Array.from({ length: PERF_ORGANIZERS }, (_, i) => ({
        email: `perf-organizer-${pad(i + 1)}@perf.example`,
        displayName: `Perf Store ${pad(i + 1)}`,
        passwordHash,
        role: 'ORGANIZER' as const,
        games: ['MAGIC' as const, 'POKEMON' as const],
      })),
      ...Array.from({ length: PERF_PARTICIPANTS }, (_, i) => ({
        email: `perf-player-${String(i + 1).padStart(3, '0')}@perf.example`,
        displayName: `Perf Player ${i + 1}`,
        passwordHash,
        role: 'PARTICIPANT' as const,
      })),
    ],
  })
  const organizers = await prisma.user.findMany({ where: { role: 'ORGANIZER' }, orderBy: { id: 'asc' }, select: { id: true } })
  const participants = await prisma.user.findMany({ where: { role: 'PARTICIPANT' }, orderBy: { id: 'asc' }, select: { id: true } })

  // 500 events from 330 days ago to 90 days ahead. Event 1 is the largest one (ended, in the busiest organizer's range).
  type PlannedEvent = { organizerId: number; startAt: Date; status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'; capacity: number; ended: boolean }
  const planned: PlannedEvent[] = []
  const eventData: Prisma.EventCreateManyInput[] = []
  for (let i = 0; i < PERF_EVENTS; i++) {
    const big = i === 0
    const organizerId = (big || r.chance(0.3) ? organizers[0] : organizers[r.int(1, PERF_ORGANIZERS - 1)])!.id
    const startAt = new Date(t0 + (big ? -20 * DAY : r.int(-330, 90) * DAY + r.int(0, 12) * HOUR))
    const roll = r.next()
    const status = big ? 'PUBLISHED' : roll < 0.07 ? 'DRAFT' : roll < 0.15 ? 'CANCELLED' : 'PUBLISHED'
    const type = big ? 'TOURNAMENT' : r.pick(TYPES)
    const capacity = big ? 256 : r.pick([8, 12, 16, 24, 32, 64])
    const game = r.chance(0.4) ? 'MAGIC' : r.pick(GAMES)
    const store = r.pick(STORES)
    const endAt = new Date(startAt.getTime() + 4 * HOUR)
    planned.push({ organizerId, startAt, status, capacity, ended: endAt.getTime() <= t0 })
    eventData.push({
      organizerId,
      title: big ? 'Perf Grand Championship' : `${r.pick(KINDS)} ${i + 1}`,
      type,
      format: r.pick(FORMATS),
      venueName: big ? 'Perf Card Store' : r.chance(0.9) ? `${store} ${pad(r.int(1, 20))}` : `Arena ${pad(r.int(1, 20))}`,
      venueAddress: `${r.int(1, 999)} Perf Road`,
      city: r.pick(CITIES),
      startAt,
      endAt,
      capacity,
      status,
      publishedAt: status === 'DRAFT' ? null : new Date(startAt.getTime() - 14 * DAY),
      game,
      tournamentStatus: type === 'TOURNAMENT' ? 'NOT_STARTED' : null,
      ...(status === 'CANCELLED'
        ? { cancelledAt: new Date(startAt.getTime() - 2 * DAY), cancelledById: organizerId, cancelReason: 'Cancelled for the perf data.' }
        : {}),
    })
  }
  // Every second upcoming published event is a MAGIC event at a "Store" venue and takes no registrations, so the
  // filtered E-04 request (q=store, game=MAGIC, seatsAvailable=true) always has a full page 3.
  const forced = new Set<number>()
  planned.forEach((e, i) => {
    if (i > 0 && i % 2 === 0 && e.status === 'PUBLISHED' && e.startAt.getTime() > t0) {
      forced.add(i)
      eventData[i]!.game = 'MAGIC'
      eventData[i]!.venueName = `Card Store ${pad((i % 20) + 1)}`
    }
  })
  if (forced.size < PERF_MIN_FILTER_MATCHES) throw new Error(`seed:perf planned only ${forced.size} filter matches, need ${PERF_MIN_FILTER_MATCHES}`)
  await prisma.event.createMany({ data: eventData })
  const events = await prisma.event.findMany({ orderBy: { id: 'asc' }, select: { id: true } })

  // 5,000 registrations: 200 on the big event, the rest spread over the published and cancelled events.
  const regs: Prisma.RegistrationCreateManyInput[] = []
  const takenBy = new Map<number, Set<number>>()
  const addRegistrations = (index: number, count: number) => {
    const ev = planned[index]!
    const eventId = events[index]!.id
    const taken = takenBy.get(eventId) ?? new Set<number>()
    takenBy.set(eventId, taken)
    for (let n = 0; n < count; n++) {
      let participant = r.pick(participants)
      while (taken.has(participant.id)) participant = r.pick(participants)
      taken.add(participant.id)
      const createdAt = new Date(ev.startAt.getTime() - r.int(1, 13) * DAY)
      let status: RegistrationStatus
      if (ev.status === 'CANCELLED') status = 'EVENT_CANCELLED'
      else if (r.chance(0.12)) status = 'CANCELLED'
      else status = ev.ended ? (r.chance(0.7) ? 'CHECKED_IN' : 'REGISTERED') : r.chance(0.2) ? 'CHECKED_IN' : 'REGISTERED'
      const cancelled = status === 'CANCELLED' || status === 'EVENT_CANCELLED'
      regs.push({
        eventId,
        participantId: participant.id,
        status,
        createdAt,
        cancelledAt: cancelled ? new Date(createdAt.getTime() + HOUR) : null,
        checkedInAt: status === 'CHECKED_IN' ? new Date(ev.startAt.getTime() - 10 * 60_000) : null,
        checkedInById: status === 'CHECKED_IN' ? ev.organizerId : null,
      })
    }
  }
  addRegistrations(0, 200)
  const open = planned.map((e, i) => ({ e, i })).filter(({ e, i }) => i > 0 && e.status !== 'DRAFT' && !forced.has(i))
  while (regs.length < PERF_REGISTRATIONS) {
    const { e, i } = r.pick(open)
    if ((takenBy.get(events[i]!.id)?.size ?? 0) >= Math.min(e.capacity, 40)) continue
    addRegistrations(i, 1)
  }
  for (let from = 0; from < regs.length; from += 1000) {
    await prisma.registration.createMany({ data: regs.slice(from, from + 1000) })
  }
  await prisma.$executeRawUnsafe('ANALYZE')
  console.log(`seed:perf done: ${PERF_ORGANIZERS} organizers, ${PERF_EVENTS} events, ${regs.length} registrations.`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const url = assertPerfDatabase()
  const prisma = new PrismaClient({ datasourceUrl: url })
  seedPerf(prisma)
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
