import type { PrismaClient } from '@prisma/client'
import { now } from '../clock.js'
import type { Actor } from './actor.js'
import { ownedEventWhere } from './actor.js'
import { attendanceRate, eventPhase, fillRate, type EventPhase } from './attendance-rules.js'
import { summarySelect, toSummary, type EventSummary } from './events.read.js'

/** E-20 (Sprint 3 contracts §0.2). `noShow` and `attendanceRate` are null until the event has ended. */
export type AttendanceReport = {
  event: EventSummary
  phase: EventPhase
  capacity: number
  active: number
  checkedIn: number
  noShow: number | null
  cancelled: number
  eventCancelled: number
  fillRate: number | null
  attendanceRate: number | null
  /** Contract change S3-02: the reason an owner typed when cancelling, so the page can show it; null unless CANCELLED. */
  cancelReason: string | null
}

type StatusCounts = { checkedIn: number; registered: number; cancelled: number; eventCancelled: number }

/**
 * E-20 (Sprint 3 contracts §2): one event's attendance, every number counted by SQL when it is read (SD-13). Each
 * participant counts once per event: the latest registration (by createdAt, then id) decides their status (D-28), so a
 * player who cancelled and came back is not "cancelled" as well. Owner only: another organizer's event and a missing
 * id are the same null (D-08, BR-14). Drafts work too (all zeros).
 */
export async function getAttendanceReport(db: PrismaClient, actor: Actor, eventId: number): Promise<AttendanceReport | null> {
  const event = await db.event.findFirst({
    where: ownedEventWhere(actor, eventId),
    select: { ...summarySelect, cancelReason: true },
  })
  if (!event) return null

  const [counts] = await db.$queryRaw<StatusCounts[]>`
    SELECT count(*) FILTER (WHERE latest."status" = 'CHECKED_IN')::int AS "checkedIn",
           count(*) FILTER (WHERE latest."status" = 'REGISTERED')::int AS "registered",
           count(*) FILTER (WHERE latest."status" = 'CANCELLED')::int AS "cancelled",
           count(*) FILTER (WHERE latest."status" = 'EVENT_CANCELLED')::int AS "eventCancelled"
    FROM (
      SELECT DISTINCT ON ("participantId") "status"
      FROM "Registration"
      WHERE "eventId" = ${eventId}
      ORDER BY "participantId", "createdAt" DESC, "id" DESC
    ) latest`
  const { checkedIn, registered, cancelled, eventCancelled } = counts!

  const phase = eventPhase(event, now())
  const ended = phase === 'ENDED'
  const active = checkedIn + registered
  return {
    event: toSummary(event),
    phase,
    capacity: event.capacity,
    active,
    checkedIn,
    noShow: ended ? registered : null,
    cancelled,
    eventCancelled,
    fillRate: phase === 'CANCELLED' ? null : fillRate(active, event.capacity),
    attendanceRate: ended ? attendanceRate(checkedIn, registered) : null,
    cancelReason: phase === 'CANCELLED' ? event.cancelReason : null,
  }
}
