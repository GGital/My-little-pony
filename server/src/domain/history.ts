import type { PrismaClient } from '@prisma/client'
import { now } from '../clock.js'
import type { Actor } from './actor.js'
import { summarySelect, toSummary } from './events.read.js'

/** Page size is fixed at 20 (Sprint 3 contracts §4, E-22). */
export const HISTORY_PAGE_SIZE = 20

export type RegistrationStatus = 'REGISTERED' | 'CHECKED_IN' | 'CANCELLED' | 'EVENT_CANCELLED'
export type FinalStatus = 'ATTENDED' | 'NO_SHOW' | 'CANCELLED' | 'EVENT_CANCELLED'

/**
 * The final status of a registration (Sprint 3 contracts §0.1, BR-20), or null while it has none yet. "Ended" is
 * `now ≥ endAt`: at exactly `endAt` the event has ended. A cancelled registration is final at once.
 */
export function finalStatus(status: RegistrationStatus, endAt: Date, at: Date): FinalStatus | null {
  if (status === 'CANCELLED' || status === 'EVENT_CANCELLED') return status
  if (at.getTime() < endAt.getTime()) return null
  return status === 'CHECKED_IN' ? 'ATTENDED' : 'NO_SHOW'
}

/**
 * E-22: the caller's history, newest event first, 20 a page (contracts §4). One row per event: the participant's
 * latest registration decides (D-28). The owner is in the where clause, so nothing of another participant can appear
 * (BR-16). The latest-per-event choice, the final-status filter, the count and the page are one SQL statement, so
 * totalItems counts only what the page can show.
 */
export async function listMyHistory(db: PrismaClient, actor: Actor, page: number) {
  const at = now()
  const rows = await db.$queryRaw<{ registrationId: number; finalStatus: FinalStatus; total: number }[]>`
    WITH latest AS (
      SELECT DISTINCT ON (r."eventId") r."id", r."eventId", r."status"
      FROM "Registration" r
      WHERE r."participantId" = ${actor.id}
      ORDER BY r."eventId", r."createdAt" DESC, r."id" DESC
    ),
    final AS (
      SELECT l."id", l."eventId", e."startAt",
        CASE
          WHEN l."status" IN ('CANCELLED', 'EVENT_CANCELLED') THEN l."status"::text
          WHEN e."endAt" <= ${at} AND l."status" = 'CHECKED_IN' THEN 'ATTENDED'
          WHEN e."endAt" <= ${at} AND l."status" = 'REGISTERED' THEN 'NO_SHOW'
        END AS "finalStatus"
      FROM latest l
      JOIN "Event" e ON e."id" = l."eventId"
    )
    SELECT f."id" AS "registrationId", f."finalStatus", (count(*) OVER ())::int AS "total"
    FROM final f
    WHERE f."finalStatus" IS NOT NULL
    ORDER BY f."startAt" DESC, f."eventId" DESC
    LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(page - 1) * HISTORY_PAGE_SIZE}`

  const totalItems = rows[0]?.total ?? (await countHistory(db, actor, at))
  const ids = rows.map((r) => r.registrationId)
  const found = await db.registration.findMany({
    where: { id: { in: ids }, participantId: actor.id },
    select: { id: true, event: { select: { ...summarySelect, cancelReason: true } } },
  })
  const byId = new Map(found.map((r) => [r.id, r.event]))
  const items = rows.map((r) => {
    const { cancelReason, ...event } = byId.get(r.registrationId)!
    return {
      registrationId: r.registrationId,
      finalStatus: r.finalStatus,
      event: toSummary(event),
      cancelReason: r.finalStatus === 'EVENT_CANCELLED' ? cancelReason : null,
    }
  })
  return { items, meta: { page, pageSize: HISTORY_PAGE_SIZE, totalItems } }
}

/** A page past the end has no rows to carry the window count, so ask for the total on its own. */
async function countHistory(db: PrismaClient, actor: Actor, at: Date): Promise<number> {
  const [row] = await db.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS "total" FROM (
      SELECT DISTINCT ON (r."eventId") r."status", e."endAt"
      FROM "Registration" r JOIN "Event" e ON e."id" = r."eventId"
      WHERE r."participantId" = ${actor.id}
      ORDER BY r."eventId", r."createdAt" DESC, r."id" DESC
    ) latest
    WHERE latest."status" IN ('CANCELLED', 'EVENT_CANCELLED') OR latest."endAt" <= ${at}`
  return row?.total ?? 0
}
