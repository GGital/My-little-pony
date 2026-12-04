import { Router } from 'express'
import type { PrismaClient } from '@prisma/client'
import { getAttendanceReport } from '../domain/attendance.js'
import { sendError } from './errors.js'
import { requireAuth, requireRole } from './guards.js'
import { parseId } from './validate.js'

/**
 * Feature-Q: E-20 GET /organizer/events/:id/attendance, owner only (Sprint 3 contracts §2). Mounted at /api. Order:
 * 401 → 403 role → 400 (path) → 404 (another organizer's event is the same 404 as a missing one, D-08).
 */
export function attendanceRouter(db: PrismaClient): Router {
  const router = Router()

  router.get('/organizer/events/:id/attendance', requireAuth, requireRole('ORGANIZER'), async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    const report = await getAttendanceReport(db, req.actor!, id)
    if (!report) return sendError(res, 'EVENT_NOT_FOUND')
    res.json(report)
  })

  return router
}
