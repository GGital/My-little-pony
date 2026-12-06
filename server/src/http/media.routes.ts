import express, { Router, type Request } from 'express'
import type { PrismaClient } from '@prisma/client'
import type { Config } from '../config.js'
import { IMAGE_LIMIT_BYTES } from '../domain/image.js'
import { removeBanner, removeLogo, setBanner, setLogo } from '../domain/media.js'
import { MEDIA_HEADERS, isMediaKey, type MediaStore } from '../media/store.js'
import { sendError } from './errors.js'
import { requireAuth, requireRole } from './guards.js'
import { requireOrigin } from './origin.js'
import { parseId } from './validate.js'

/** The upload routes read a raw image body, not JSON, so the JSON-only check of SDS §2.3 step 1 must leave them alone. */
const UPLOAD_PATH = /^\/organizer\/(?:store\/logo|events\/[^/]+\/banner)$/
export const isImageUpload = (req: Pick<Request, 'method' | 'path'>) => req.method === 'PUT' && UPLOAD_PATH.test(req.path)

/**
 * Feature-V: E-24 PUT / DELETE /organizer/store/logo and E-25 PUT / DELETE /organizer/events/:id/banner (Sprint 3 contracts
 * §6). Mounted at /api. The body is the picture itself: any content type, at most 5 MB (else 413). Order: 401 → 403 role →
 * 403 Origin → 400 path → 413 (the body is read only now) → 404 → 409 → 415 → 400 → 422. The type is decided by the bytes.
 */
export function mediaRouter(db: PrismaClient, config: Config, media: MediaStore): Router {
  const router = Router()
  const guards = [requireAuth, requireRole('ORGANIZER'), requireOrigin(config.APP_ORIGIN)]
  const rawImage = express.raw({ type: () => true, limit: IMAGE_LIMIT_BYTES })
  /** The bytes of the request; an empty or missing body is an empty Buffer (and then not an image: 415). */
  const bytes = (req: Request): Buffer => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0))

  router.put('/organizer/store/logo', ...guards, rawImage, async (req, res) => {
    res.json({ logoUrl: await setLogo(db, media, req.actor!, bytes(req)) })
  })

  router.delete('/organizer/store/logo', ...guards, async (req, res) => {
    await removeLogo(db, media, req.actor!)
    res.status(204).end()
  })

  router.put('/organizer/events/:id/banner', ...guards, (req, res, next) => (parseId(req.params.id) === null ? sendError(res, 'INVALID_PATH_PARAMETER') : next()), rawImage, async (req, res) => {
    res.json({ bannerUrl: await setBanner(db, media, req.actor!, parseId(req.params.id)!, bytes(req)) })
  })

  router.delete('/organizer/events/:id/banner', ...guards, async (req, res) => {
    const id = parseId(req.params.id)
    if (id === null) return sendError(res, 'INVALID_PATH_PARAMETER')
    await removeBanner(db, media, req.actor!, id)
    res.status(204).end()
  })

  return router
}

/**
 * GET (and HEAD) /media/<logos|banners>/<uuid>.webp: the picture, read from the store and answered with image/webp, nosniff and a
 * one-year immutable cache (a new upload gets a new key). Mounted at /media, outside /api and the session. A key of any other
 * shape, or one the store does not hold, is a plain 404 and never reaches the store (AC-V-06, NFR-17).
 */
export function mediaFilesRouter(media: MediaStore): Router {
  const router = Router()
  router.get('/:folder/:name', async (req, res, next) => {
    const key = `${req.params.folder}/${req.params.name}`
    if (!isMediaKey(key)) return sendError(res, 'NOT_FOUND')
    try {
      const bytes = await media.read(key)
      if (!bytes) return sendError(res, 'NOT_FOUND')
      res.set(MEDIA_HEADERS).send(bytes)
    } catch (err) {
      next(err)
    }
  })
  router.use((_req, res) => sendError(res, 'NOT_FOUND')) // anything else under /media is not the app shell
  return router
}
