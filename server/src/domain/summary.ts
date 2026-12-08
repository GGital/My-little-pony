import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { now } from '../clock.js'
import type { Actor } from './actor.js'
import { attendanceRate, eventPhase, fillRate, type EventPhase } from './attendance-rules.js'
import { bangkokDayRange, isValidDateString } from './search-query.js'

/** The longest range, counting the first and the last day (D-30: a leap year fits). */
const MAX_DAYS = 366
const DAY_MS = 24 * 3_600_000

/**
 * E-21's query (Sprint 3 contracts §3). Both ends are real `YYYY-MM-DD` dates (a Bangkok day each, D-22), `from` is not
 * after `to`, and the range is at most 366 days counting both ends (D-30). `.strict()` so an unknown key such as
 * `organizerId` fails too (BR-17).
 */
const day = (missing: string) =>
  z
    .string({ error: missing })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Date must be in YYYY-MM-DD format.', abort: true })
    .refine(isValidDateString, 'Invalid calendar date.')

export const summaryQuerySchema = z
  .object({ from: day('Choose a start date.'), to: day('Choose an end date.') })
  .strict()
  .superRefine(({ from, to }, ctx) => {
    // Only two real dates can be compared; a bad one has already been reported on its own key.
    if (typeof from !== 'string' || typeof to !== 'string' || !isValidDateString(from) || !isValidDateString(to)) return
    if (from > to) {
      ctx.addIssue({ code: 'custom', message: 'The end date must be on or after the start date.', path: ['to'] })
      return
    }
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1
    if (days > MAX_DAYS) ctx.addIssue({ code: 'custom', message: 'Choose at most one year.', path: ['to'] })
  })

export type SummaryQuery = z.infer<typeof summaryQuerySchema>

/** What E-21 needs to know about one event in the range: its status, capacity and its latest-registration counts (D-28). */
export type SummaryFacts = {
  id: number
  title: string
  startAt: Date
  endAt: Date
  status: 'PUBLISHED' | 'CANCELLED'
  capacity: number
  checkedIn: number
  /** `REGISTERED` registrations: once the event has ended these are the no-shows (D-26). */
  registered: number
}
export type SummaryRow = { id: number; title: string; startAt: string; phase: EventPhase; fillRate: number | null; attendanceRate: number | null }
/** E-21 (Sprint 3 contracts §0.2). */
export type OrganizerSummary = {
  from: string
  to: string
  events: number
  cancelledEvents: number
  registrations: number
  checkIns: number
  averageFillRate: number | null
  attendanceRate: number | null
  rows: SummaryRow[]
}

/**
 * The E-21 body from each event's facts (Sprint 3 contracts §3 Rules). A cancelled event is only counted in
 * `cancelledEvents`. `registrations` are the active seats and `checkIns` the checked-in over the other events;
 * `averageFillRate` is the mean of their own fill rates; `attendanceRate` is Σ checked in ÷ Σ (checked in + no-show)
 * over the ended ones, so a big event weighs more than a small one. Rows are in `startAt` order, ties by id.
 */
export function summarise(range: { from: string; to: string }, facts: SummaryFacts[], at: Date): OrganizerSummary {
  const counted = facts
    .filter((f) => f.status !== 'CANCELLED')
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id - b.id)

  let registrations = 0
  let checkIns = 0
  let endedCheckedIn = 0
  let endedNoShow = 0
  const fills: number[] = []
  const rows = counted.map((f): SummaryRow => {
    const phase = eventPhase(f, at)
    const active = f.checkedIn + f.registered
    const fill = fillRate(active, f.capacity)
    registrations += active
    checkIns += f.checkedIn
    if (fill !== null) fills.push(fill)
    const ended = phase === 'ENDED'
    if (ended) {
      endedCheckedIn += f.checkedIn
      endedNoShow += f.registered
    }
    return {
      id: f.id,
      title: f.title,
      startAt: f.startAt.toISOString(),
      phase,
      fillRate: fill,
      attendanceRate: ended ? attendanceRate(f.checkedIn, f.registered) : null,
    }
  })

  return {
    from: range.from,
    to: range.to,
    events: counted.length,
    cancelledEvents: facts.length - counted.length,
    registrations,
    checkIns,
    averageFillRate: fills.length ? fills.reduce((sum, r) => sum + r, 0) / fills.length : null,
    attendanceRate: attendanceRate(endedCheckedIn, endedNoShow),
    rows,
  }
}

type StatusCounts = { eventId: number; checkedIn: number; registered: number }

/**
 * E-21 (Sprint 3 contracts §3): the caller's own published or cancelled events that start in the Bangkok days
 * `from` … `to` (both included, D-22), never drafts, counted by SQL when read (SD-13). Two queries however many events:
 * the events, then every event's counts at once. Each participant counts once per event, by their latest registration
 * (D-28). Only the caller's events are asked for, so another organizer's are never in the result (BR-14).
 */
export async function getOrganizerSummary(db: PrismaClient, actor: Actor, query: SummaryQuery): Promise<OrganizerSummary> {
  const [start] = bangkokDayRange(query.from)
  const [, end] = bangkokDayRange(query.to)
  const events = await db.event.findMany({
    where: { organizerId: actor.id, status: { in: ['PUBLISHED', 'CANCELLED'] }, startAt: { gte: start, lt: end } },
    select: { id: true, title: true, startAt: true, endAt: true, status: true, capacity: true },
  })

  // A cancelled event is in no number but its own count, so only the others need their registrations read.
  const ids = events.filter((e) => e.status === 'PUBLISHED').map((e) => e.id)
  const counts = ids.length
    ? await db.$queryRaw<StatusCounts[]>`
        SELECT latest."eventId",
               count(*) FILTER (WHERE latest."status" = 'CHECKED_IN')::int AS "checkedIn",
               count(*) FILTER (WHERE latest."status" = 'REGISTERED')::int AS "registered"
        FROM (
          SELECT DISTINCT ON ("eventId", "participantId") "eventId", "status"
          FROM "Registration"
          WHERE "eventId" = ANY(${ids}::int[])
          ORDER BY "eventId", "participantId", "createdAt" DESC, "id" DESC
        ) latest
        GROUP BY latest."eventId"`
    : []
  const byEvent = new Map(counts.map((c) => [c.eventId, c]))

  const facts = events.map((e): SummaryFacts => {
    const c = byEvent.get(e.id)
    return { ...e, status: e.status === 'CANCELLED' ? 'CANCELLED' : 'PUBLISHED', checkedIn: c?.checkedIn ?? 0, registered: c?.registered ?? 0 }
  })
  return summarise(query, facts, now())
}
