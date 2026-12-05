import { Router } from 'express'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { listMyHistory } from '../domain/history.js'
import { requireAuth, requireRole } from './guards.js'
import { validate } from './validate.js'

const query = z
  .object({
    // At most 9 digits (unlike search-query.ts): keeps (page - 1) * 20 inside the int range of OFFSET.
    page: z
      .string()
      .regex(/^[1-9]\d{0,8}$/, 'Page must be a positive integer.')
      .optional()
      .default('1')
      .transform((v) => parseInt(v, 10)),
  })
  .strict()

/** Feature-S: E-22 GET /me/history, participant only, own rows only (Sprint 3 contracts §4). Mounted at /api. Order: 401 → 403 → 400. */
export function historyRouter(db: PrismaClient): Router {
  const router = Router()

  router.get('/me/history', requireAuth, requireRole('PARTICIPANT'), validate({ query }), async (req, res) => {
    const { page } = res.locals.query as z.infer<typeof query>
    res.json(await listMyHistory(db, req.actor!, page))
  })

  return router
}
