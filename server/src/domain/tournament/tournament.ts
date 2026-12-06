import type { Prisma, PrismaClient } from '@prisma/client'
import { now } from '../../clock.js'
import { HttpError } from '../../http/errors.js'
import type { Actor } from '../actor.js'
import { ownedEventWhere } from '../actor.js'
import { recordEventChange } from '../changes.js'
import { summarySelect, toSummary, type EventSummary } from '../events.read.js'
import { pairRound, type PairingEntry, type PairingHistory } from './pairing.js'
import { decideStart, defaultRounds, maxRounds, validateResult, type ResultInput } from './rules.js'
import { newSeed } from './seed.js'
import { standings as rankStandings, type RankedStanding } from './standings.js'

/**
 * E-26, E-27, E-29 and E-31 (Sprint 3 contracts §7), and E-28 and E-30 (§8). Every write takes the event row lock first (SDS §4.3a), so two
 * "pair the next round" clicks can never make two rounds. Another organizer's event, entry or a missing id are the same
 * 404 (D-08, BR-14).
 */
type Tx = Prisma.TransactionClient
const TX = { maxWait: 10_000, timeout: 10_000 }

export type TournamentPlayer = { entryId: number; displayName: string }
export type TournamentMatchView = {
  id: number
  table: number
  a: TournamentPlayer
  b: TournamentPlayer | null
  result: { aWins: number; bWins: number; draws: number } | null
}
export type StandingView = {
  rank: number
  entryId: number
  displayName: string
  points: number
  wins: number
  losses: number
  draws: number
  dropped: boolean
  /** Tiebreakers as percentages to four decimal places (BR-24, D-34). */
  omw: number
  gw: number
  ogw: number
}
/** The TournamentView of contracts §7: where the tournament is, the current round's tables and the standings. */
export type TournamentView = {
  event: EventSummary
  status: 'NOT_STARTED' | 'RUNNING' | 'FINISHED'
  rounds: number | null
  /** The most rounds BR-21 allows for the players, and ⌈log₂ n⌉; null before the start with fewer than 2 players. */
  maxRounds: number | null
  defaultRounds: number | null
  currentRound: number | null
  /** Every table of the current round has a result; null before the start. */
  roundComplete: boolean | null
  /** Before the start: the checked-in players who will be paired. Empty afterwards. */
  candidates: { registrationId: number; displayName: string }[]
  matches: TournamentMatchView[]
  standings: StandingView[]
  /** Rank 1 once the tournament is FINISHED (Feature-X), otherwise null. */
  winner: TournamentPlayer | null
}

type LockedEvent = {
  id: number
  type: 'CASUAL' | 'TOURNAMENT' | 'RELEASE'
  status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED'
  tournamentStatus: 'NOT_STARTED' | 'RUNNING' | 'FINISHED' | null
  tournamentRounds: number | null
  startAt: Date
  endAt: Date
}

/** The caller's own event, locked FOR UPDATE. */
async function lockOwnedEvent(tx: Tx, actor: Actor, eventId: number): Promise<LockedEvent> {
  const [event] = await tx.$queryRaw<LockedEvent[]>`
    SELECT id, "type", "status", "tournamentStatus", "tournamentRounds", "startAt", "endAt"
    FROM "Event" WHERE id = ${eventId} AND "organizerId" = ${actor.id} FOR UPDATE`
  if (!event) throw new HttpError('EVENT_NOT_FOUND')
  return event
}
/** The event of one of the caller's entries, locked FOR UPDATE, with the entry id. */
async function lockOwnedEntryEvent(tx: Tx, actor: Actor, entryId: number): Promise<LockedEvent> {
  const [event] = await tx.$queryRaw<LockedEvent[]>`
    SELECT e.id, e."type", e."status", e."tournamentStatus", e."tournamentRounds", e."startAt", e."endAt"
    FROM "Event" e JOIN "TournamentEntry" t ON t."eventId" = e.id
    WHERE t.id = ${entryId} AND e."organizerId" = ${actor.id} FOR UPDATE OF e`
  if (!event) throw new HttpError('NOT_FOUND')
  return event
}
/** The event of one of the caller's matches, locked FOR UPDATE; the match id is not the event's, so another organizer's match is a 404. */
async function lockOwnedMatchEvent(tx: Tx, actor: Actor, matchId: number): Promise<LockedEvent> {
  const [event] = await tx.$queryRaw<LockedEvent[]>`
    SELECT e.id, e."type", e."status", e."tournamentStatus", e."tournamentRounds", e."startAt", e."endAt"
    FROM "Event" e
    JOIN "TournamentRound" r ON r."eventId" = e.id
    JOIN "Match" m ON m."roundId" = r.id
    WHERE m.id = ${matchId} AND e."organizerId" = ${actor.id} FOR UPDATE OF e`
  if (!event) throw new HttpError('NOT_FOUND')
  return event
}
/** The checks E-27 and E-29 share, in contract order: cancelled → not a tournament → not running. */
function requireRunning(event: LockedEvent) {
  if (event.status === 'CANCELLED') throw new HttpError('ALREADY_CANCELLED')
  if (event.type !== 'TOURNAMENT') throw new HttpError('NOT_A_TOURNAMENT')
  if (event.tournamentStatus !== 'RUNNING') throw new HttpError('TOURNAMENT_NOT_RUNNING')
}

/** Everything the pairing and the view need, read once: the entries in registration order, the rounds and their matches. */
async function load(tx: Tx, eventId: number) {
  const entries = await tx.tournamentEntry.findMany({
    where: { eventId },
    include: { registration: { select: { createdAt: true, id: true, participant: { select: { displayName: true } } } } },
  })
  entries.sort((x, y) => x.registration.createdAt.getTime() - y.registration.createdAt.getTime() || x.registration.id - y.registration.id)
  const rounds = await tx.tournamentRound.findMany({ where: { eventId }, include: { matches: { orderBy: { table: 'asc' } } }, orderBy: { number: 'asc' } })
  const order = new Map(entries.map((e, i) => [e.id, i + 1]))
  const standings = rankStandings(
    entries.map((e) => ({ id: e.id, order: order.get(e.id)!, dropped: e.droppedAt !== null })),
    rounds.flatMap((r) => r.matches.map((m) => ({ a: m.entryAId, b: m.entryBId, aWins: m.aWins, bWins: m.bWins, draws: m.draws }))),
  )
  return { entries, rounds, order, standings }
}
export type Loaded = Awaited<ReturnType<typeof load>>
/** The entries, rounds and ranked standings of an event, for the player view (E-32) and the History placing (E-22). */
export const loadTournament = load

/** The active entries, with their points, ready for `pairRound`, and the history of the rounds so far. */
function pairingInputs({ entries, rounds, order, standings }: Loaded, without?: number): { entries: PairingEntry[]; history: PairingHistory } {
  const points = new Map(standings.map((s) => [s.id, s.points]))
  return {
    entries: entries.filter((e) => e.droppedAt === null && e.id !== without).map((e) => ({ id: e.id, points: points.get(e.id)!, order: order.get(e.id)! })),
    history: rounds.map((r) => r.matches.map((m) => ({ a: m.entryAId, b: m.entryBId }))),
  }
}

async function buildView(tx: Tx, eventId: number): Promise<TournamentView> {
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { ...summarySelect, tournamentStatus: true, tournamentRounds: true } })
  const status = event.tournamentStatus!
  const data = await load(tx, eventId)
  const names = new Map(data.entries.map((e) => [e.id, e.registration.participant.displayName]))
  const player = (id: number): TournamentPlayer => ({ entryId: id, displayName: names.get(id)! })

  const candidates =
    status === 'NOT_STARTED'
      ? (
          await tx.registration.findMany({
            where: { eventId, status: 'CHECKED_IN' },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: { id: true, participant: { select: { displayName: true } } },
          })
        ).map((r) => ({ registrationId: r.id, displayName: r.participant.displayName }))
      : []
  const players = status === 'NOT_STARTED' ? candidates.length : data.entries.length
  const current = data.rounds.at(-1) ?? null
  const matches: TournamentMatchView[] = (current?.matches ?? []).map((m) => ({
    id: m.id,
    table: m.table,
    a: player(m.entryAId),
    b: m.entryBId === null ? null : player(m.entryBId),
    result: m.aWins === null ? null : { aWins: m.aWins, bWins: m.bWins!, draws: m.draws! },
  }))
  return {
    event: toSummary(event),
    status,
    rounds: event.tournamentRounds,
    maxRounds: players >= 2 ? maxRounds(players) : null,
    defaultRounds: players >= 2 ? defaultRounds(players) : null,
    currentRound: current?.number ?? null,
    roundComplete: current ? current.matches.every((m) => m.aWins !== null) : null,
    candidates,
    matches,
    standings: data.standings.map((s: RankedStanding) => ({ rank: s.rank, entryId: s.id, displayName: names.get(s.id)!, points: s.points, wins: s.wins, losses: s.losses, draws: s.draws, dropped: s.dropped, omw: s.omw, gw: s.gw, ogw: s.ogw })),
    winner: status === 'FINISHED' && data.standings[0] ? player(data.standings[0].id) : null,
  }
}

/** The rows of a paired round: a bye is stored as a 2–0–0 win and has no reporter (BR-22). */
function matchRows(roundId: number, pairing: { table: number; a: number; b: number | null }[]) {
  return pairing.map((m) => ({
    roundId,
    table: m.table,
    entryAId: m.a,
    entryBId: m.b,
    ...(m.b === null ? { aWins: 2, bWins: 0, draws: 0 } : {}),
  }))
}

/** E-26: starts the tournament from the checked-in players and pairs round 1 (Sprint 3 contracts §7 Behaviour 2). */
export async function startTournament(db: PrismaClient, actor: Actor, eventId: number, rounds?: number): Promise<TournamentView> {
  return db.$transaction(async (tx) => {
    const event = await lockOwnedEvent(tx, actor, eventId)
    const at = now()
    const registrations = await tx.registration.findMany({
      where: { eventId, status: 'CHECKED_IN' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    })
    const decision = decideStart({ ...event, checkedIn: registrations.length, rounds }, at)
    if (decision.code === 'ROUNDS_OUT_OF_RANGE') {
      throw new HttpError('ROUNDS_OUT_OF_RANGE', [{ field: 'rounds', message: `Choose between 1 and ${maxRounds(registrations.length)} rounds.` }])
    }
    if (decision.code !== 'OK') throw new HttpError(decision.code)

    // One entry per CHECKED_IN registration, in registration order (D-31).
    const entryIds: number[] = []
    for (const r of registrations) entryIds.push((await tx.tournamentEntry.create({ data: { eventId, registrationId: r.id }, select: { id: true } })).id)

    const seed = newSeed()
    const pairing = pairRound(entryIds.map((id, i) => ({ id, points: 0, order: i + 1 })), [], seed)
    if (!pairing) throw new Error('round 1 cannot be paired') // unreachable: nobody has met anybody
    const round = await tx.tournamentRound.create({ data: { eventId, number: 1, seed, pairedAt: at, pairedById: actor.id }, select: { id: true } })
    await tx.match.createMany({ data: matchRows(round.id, pairing) })

    await tx.event.update({ where: { id: eventId }, data: { tournamentStatus: 'RUNNING', tournamentRounds: decision.rounds } })
    await recordEventChange(tx, { eventId, changedById: actor.id, field: 'status', oldValue: 'NOT_STARTED', newValue: 'RUNNING', changedAt: at })
    return buildView(tx, eventId)
  }, TX)
}

/** E-27: pairs the next round by the Swiss rules from the standings (Sprint 3 contracts §7 Behaviour 4). */
export async function pairNextRound(db: PrismaClient, actor: Actor, eventId: number): Promise<TournamentView> {
  return db.$transaction(async (tx) => {
    const event = await lockOwnedEvent(tx, actor, eventId)
    requireRunning(event)
    const data = await load(tx, eventId)
    const current = data.rounds.at(-1)!
    if (current.matches.some((m) => m.aWins === null)) throw new HttpError('ROUND_NOT_COMPLETE')
    if (current.number >= event.tournamentRounds!) throw new HttpError('NO_ROUNDS_LEFT')
    const { entries, history } = pairingInputs(data)
    if (entries.length < 2) throw new HttpError('NOT_ENOUGH_PLAYERS')

    const seed = newSeed()
    const pairing = pairRound(entries, history, seed)
    if (!pairing) throw new HttpError('PAIRING_IMPOSSIBLE')
    const round = await tx.tournamentRound.create({
      data: { eventId, number: current.number + 1, seed, pairedAt: now(), pairedById: actor.id },
      select: { id: true },
    })
    await tx.match.createMany({ data: matchRows(round.id, pairing) })
    return buildView(tx, eventId)
  }, TX)
}

/**
 * E-29: the entry is not paired again; its results and place stay (FR-37). Allowed any time while the tournament runs,
 * with two rules the contract adds in S3-10: a drop that leaves no pairing without a rematch for a round still to come
 * is refused (BR-22), and an open match of the entry in the current round is won 2–0 by the other player.
 */
export async function dropEntry(db: PrismaClient, actor: Actor, entryId: number): Promise<TournamentView> {
  return db.$transaction(async (tx) => {
    const event = await lockOwnedEntryEvent(tx, actor, entryId)
    requireRunning(event)
    const entry = await tx.tournamentEntry.findUniqueOrThrow({ where: { id: entryId } })
    if (entry.droppedAt !== null) throw new HttpError('ALREADY_DROPPED')

    const data = await load(tx, event.id)
    const current = data.rounds.at(-1)!
    // A round is still to come: someone must be left to play it, and the field must still pair without a rematch.
    if (current.number < event.tournamentRounds!) {
      const { entries, history } = pairingInputs(data, entryId)
      if (entries.length < 2 || !pairRound(entries, history, 0)) throw new HttpError('PAIRING_IMPOSSIBLE')
    }

    const at = now()
    await tx.tournamentEntry.update({ where: { id: entryId }, data: { droppedAt: at, droppedAfterRound: current.number } })
    const open = current.matches.find((m) => m.aWins === null && (m.entryAId === entryId || m.entryBId === entryId))
    if (open) {
      const droppedIsA = open.entryAId === entryId
      await tx.match.update({
        where: { id: open.id },
        data: { aWins: droppedIsA ? 0 : 2, bWins: droppedIsA ? 2 : 0, draws: 0, reportedAt: at, reportedById: actor.id },
      })
    }
    return buildView(tx, event.id)
  }, TX)
}

/** E-31: the tournament as the owner sees it. A missing or someone else's event is 404, a non-tournament 409. */
export async function getTournament(db: PrismaClient, actor: Actor, eventId: number): Promise<TournamentView> {
  const event = await db.event.findFirst({ where: ownedEventWhere(actor, eventId), select: { type: true } })
  if (!event) throw new HttpError('EVENT_NOT_FOUND')
  if (event.type !== 'TOURNAMENT') throw new HttpError('NOT_A_TOURNAMENT')
  return buildView(db, eventId)
}

/**
 * E-28: saves the games of one match (BR-23). Allowed while the tournament runs, for the tables of the current round only,
 * as often as needed; a bye's result is fixed. The event row lock makes this and "pair the next round" take turns, so a
 * result can never be saved into a round that was closed a moment before.
 */
export async function reportResult(db: PrismaClient, actor: Actor, matchId: number, input: ResultInput): Promise<TournamentView> {
  const check = validateResult(input)
  if (!check.ok) throw new HttpError('VALIDATION_FAILED', [{ field: check.field, message: check.message }])
  return db.$transaction(async (tx) => {
    const event = await lockOwnedMatchEvent(tx, actor, matchId)
    requireRunning(event)
    const match = await tx.match.findUniqueOrThrow({ where: { id: matchId }, include: { round: { select: { number: true } } } })
    const current = await tx.tournamentRound.findFirstOrThrow({ where: { eventId: event.id }, orderBy: { number: 'desc' }, select: { number: true } })
    if (match.entryBId === null || match.round.number < current.number) throw new HttpError('ROUND_LOCKED')
    await tx.match.update({ where: { id: matchId }, data: { ...check.value, reportedAt: now(), reportedById: actor.id } })
    return buildView(tx, event.id)
  }, TX)
}

/**
 * E-30: after the final round is complete, the tournament is FINISHED with its winner (rank 1), and nothing can change any
 * more (FR-35). Before the final round, or with a result missing, it is ROUND_NOT_COMPLETE.
 */
export async function finishTournament(db: PrismaClient, actor: Actor, eventId: number): Promise<TournamentView> {
  return db.$transaction(async (tx) => {
    const event = await lockOwnedEvent(tx, actor, eventId)
    requireRunning(event)
    const current = await tx.tournamentRound.findFirstOrThrow({ where: { eventId }, orderBy: { number: 'desc' }, include: { matches: true } })
    if (current.number < event.tournamentRounds! || current.matches.some((m) => m.aWins === null)) throw new HttpError('ROUND_NOT_COMPLETE')
    const at = now()
    await tx.event.update({ where: { id: eventId }, data: { tournamentStatus: 'FINISHED', tournamentFinishedAt: at } })
    await recordEventChange(tx, { eventId, changedById: actor.id, field: 'status', oldValue: 'RUNNING', newValue: 'FINISHED', changedAt: at })
    return buildView(tx, eventId)
  }, TX)
}
