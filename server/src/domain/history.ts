import type { PrismaClient } from '@prisma/client'
import { now } from '../clock.js'
import type { Actor } from './actor.js'
import { summarySelect, toSummary } from './events.read.js'
import { loadTournament } from './tournament/tournament.js'

/** Page size is fixed at 20 (Sprint 3 contracts §4, E-22). */
export const HISTORY_PAGE_SIZE = 20

export type FinalStatus = 'ATTENDED' | 'NO_SHOW' | 'CANCELLED' | 'EVENT_CANCELLED'

/**
 * E-22: the caller's history, newest event first, 20 a page (contracts §4). One row per event: the participant's
 * latest registration decides (D-28). The final status (contracts §0.1, BR-20) is decided once, in the SQL CASE below: a cancelled registration is final at
 * once; ATTENDED and NO_SHOW need `endAt <= now` (at exactly `endAt` the event has ended). The owner is in the where clause, so nothing of another participant can appear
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
    select: { id: true, tournamentEntry: { select: { id: true } }, event: { select: { ...summarySelect, cancelReason: true, tournamentStatus: true } } },
  })
  const byId = new Map(found.map((r) => [r.id, r.event]))
  const placings = await finishedPlacings(db, found)
  const items = rows.map((r) => {
    const { cancelReason, tournamentStatus: _status, ...event } = byId.get(r.registrationId)!
    return {
      registrationId: r.registrationId,
      finalStatus: r.finalStatus,
      event: toSummary(event),
      cancelReason: r.finalStatus === 'EVENT_CANCELLED' ? cancelReason : null,
      /** Feature-X: the placing in a finished tournament the player was in, otherwise null (contracts §8, E-22). */
      placing: placings.get(r.registrationId) ?? null,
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

/** The placing of each registration that has an entry in a FINISHED tournament, from the stored results (Feature-X). */
async function finishedPlacings(
  db: PrismaClient,
  found: { id: number; tournamentEntry: { id: number } | null; event: { id: number; tournamentStatus: string | null } }[],
): Promise<Map<number, { rank: number; of: number }>> {
  const placings = new Map<number, { rank: number; of: number }>()
  const cache = new Map<number, Awaited<ReturnType<typeof loadTournament>>>()
  for (const r of found) {
    if (r.event.tournamentStatus !== 'FINISHED' || !r.tournamentEntry) continue
    if (!cache.has(r.event.id)) cache.set(r.event.id, await loadTournament(db, r.event.id))
    const data = cache.get(r.event.id)!
    const row = data.standings.find((s) => s.id === r.tournamentEntry!.id)
    if (row) placings.set(r.id, { rank: row.rank, of: data.entries.length })
  }
  return placings
}
