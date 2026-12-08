import type { PrismaClient } from '@prisma/client'
import { HttpError } from '../../http/errors.js'
import type { Actor } from '../actor.js'
import { ownRegistrationWhere } from '../actor.js'
import { loadTournament } from './tournament.js'

/** E-32 (Sprint 3 contracts §8 Behaviour 4): what one player may see of a tournament. Nothing else is ever put in it. */
export type MyTournament = {
  status: 'RUNNING' | 'FINISHED'
  round: number
  table: number
  opponent: { displayName: string } | null
  record: { wins: number; losses: number; draws: number }
  points: number
  rank: number
  of: number
  /** The placing once the tournament is FINISHED, otherwise null. */
  finalPlacing: { rank: number; of: number } | null
}

/**
 * The caller's own registration only (BR-16, D-32): another player's id is the same 404 as a missing one, and a
 * registration without an entry is 404 too. The standings are computed to find the rank but never leave this function.
 */
export async function getMyTournament(db: PrismaClient, actor: Actor, registrationId: number): Promise<MyTournament> {
  const registration = await db.registration.findFirst({
    where: ownRegistrationWhere(actor, registrationId),
    select: { eventId: true, tournamentEntry: { select: { id: true } }, event: { select: { tournamentStatus: true } } },
  })
  const status = registration?.event.tournamentStatus
  if (!registration?.tournamentEntry || (status !== 'RUNNING' && status !== 'FINISHED')) throw new HttpError('NOT_FOUND')

  const entryId = registration.tournamentEntry.id
  const { entries, rounds, standings } = await loadTournament(db, registration.eventId)
  const row = standings.find((s) => s.id === entryId)!
  // The latest table the entry sat at: the current round, or the last one before a drop.
  const latest = rounds.flatMap((r) => r.matches.map((m) => ({ round: r.number, m }))).filter(({ m }) => m.entryAId === entryId || m.entryBId === entryId).at(-1)
  if (!latest) throw new HttpError('NOT_FOUND')
  const opponentId = latest.m.entryAId === entryId ? latest.m.entryBId : latest.m.entryAId
  const opponent = opponentId === null ? null : entries.find((e) => e.id === opponentId)!.registration.participant.displayName

  return {
    status,
    round: latest.round,
    table: latest.m.table,
    opponent: opponent === null ? null : { displayName: opponent },
    record: { wins: row.wins, losses: row.losses, draws: row.draws },
    points: row.points,
    rank: row.rank,
    of: entries.length,
    finalPlacing: status === 'FINISHED' ? { rank: row.rank, of: entries.length } : null,
  }
}
