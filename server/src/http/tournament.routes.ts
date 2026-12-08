import { Router } from 'express'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { Config } from '../config.js'
import { dropEntry, finishTournament, getTournament, pairNextRound, reportResult, startTournament } from '../domain/tournament/tournament.js'
import { sendError } from './errors.js'
import type { ResultInput } from '../domain/tournament/rules.js'
import { requireAuth, requireRole } from './guards.js'
import { requireOrigin } from './origin.js'
import { parseId, validate } from './validate.js'

/** E-26 takes an optional whole number of rounds; a number outside 1 … the maximum is a 422 once the players are known. */
const startBody = z.object({ rounds: z.number().int().optional() }).strict()
/** E-28: the three counts. Whole-number and 0–3 checks are BR-23's, in `validateResult`; here only the shape is fixed. */
const resultBody = z.object({ aWins: z.unknown().optional(), bWins: z.unknown().optional(), draws: z.unknown().optional() }).strict()
/** E-27, E-29 and E-30 take no input: the body is `{}` or absent. */
const emptyBody = z.object({}).strict()

/**
 * Feature-W: E-26 start, E-27 pair the next round, E-29 drop, E-31 read; Feature-X: E-28 result, E-30 finish. Owner of the
 * event only (Sprint 3 contracts §7, §8).
 * Mounted at /api. Order for the POSTs: 401 → 403 role → 403 Origin → 400 (body, path) → then the transaction's 404 / 409 /
 * 422. E-31 is a GET: 401 → 403 role → 400 (path) → 404 / 409.
 */
export function tournamentRouter(db: PrismaClient, config: Config): Router {
  const router = Router()
  const organizer = [requireAuth, requireRole('ORGANIZER')]
  const write = [...organizer, requireOrigin(config.APP_ORIGIN)]

  router.post('/organizer/events/:id/tournament/start', ...write, validate({ body: startBody }), async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    res.status(201).json(await startTournament(db, req.actor!, id, (res.locals.body as { rounds?: number }).rounds))
  })

  router.post('/organizer/events/:id/tournament/rounds', ...write, validate({ body: emptyBody }), async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    res.status(201).json(await pairNextRound(db, req.actor!, id))
  })

  router.post('/organizer/tournament-entries/:id/drop', ...write, validate({ body: emptyBody }), async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    res.json(await dropEntry(db, req.actor!, id))
  })

  // E-28: unknown keys are 400 here; a missing or wrong-typed count is 400 on that field, from validateResult.
  router.put('/organizer/matches/:id/result', ...write, validate({ body: resultBody }), async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    res.json(await reportResult(db, req.actor!, id, res.locals.body as ResultInput))
  })

  router.post('/organizer/events/:id/tournament/finish', ...write, validate({ body: emptyBody }), async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    res.json(await finishTournament(db, req.actor!, id))
  })

  router.get('/organizer/events/:id/tournament', ...organizer, async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    res.json(await getTournament(db, req.actor!, id))
  })

  return router
}
