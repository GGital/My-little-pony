import { Router } from 'express'
import type { PrismaClient } from '@prisma/client'
import { getOrganizerSummary, summaryQuerySchema, type SummaryQuery } from '../domain/summary.js'
import { requireAuth, requireRole } from './guards.js'
import { validate } from './validate.js'

/**
 * Feature-R: E-21 GET /organizer/summary?from&to, organizers only, always the caller's own events (Sprint 3 contracts §3).
 * Mounted at /api. Order: 401 → 403 role → 400 (query).
 */
export function summaryRouter(db: PrismaClient): Router {
  const router = Router()

  router.get('/organizer/summary', requireAuth, requireRole('ORGANIZER'), validate({ query: summaryQuerySchema }), async (req, res) => {
    res.json(await getOrganizerSummary(db, req.actor!, res.locals.query as SummaryQuery))
  })

  return router
}
