import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express, { type Router } from 'express'
import type { PrismaClient } from '@prisma/client'
import type { Config } from './config.js'
import { authRouter } from './http/auth.routes.js'
import { attendanceRouter } from './http/attendance.routes.js'
import { summaryRouter } from './http/summary.routes.js'
import { tournamentRouter } from './http/tournament.routes.js'
import { checkInRouter } from './http/checkin.routes.js'
import { jsonBody } from './http/body.js'
import { isImageUpload, mediaRouter } from './http/media.routes.js'
import { errorHandler, sendError } from './http/errors.js'
import { eventsRouter } from './http/events.routes.js'
import { healthRouter } from './http/health.js'
import { meRouter } from './http/me.routes.js'
import { loadSession } from './http/session.js'
import { organizerRouter } from './http/organizer.routes.js'
import { storeRouter } from './http/store.routes.js'
import { createLogger, type Logger } from './log.js'
import { LocalMediaStore, MEDIA_HEADERS, createMediaStore, type MediaStore } from './media/store.js'
import { setMediaBaseUrl } from './media/url.js'

export type AppDeps = {
  prisma: PrismaClient
  config: Config
  log?: Logger
  /** Extra routes mounted under /api before the 404 handler. Tests use it for probe routes. */
  extraRoutes?: (api: Router) => void
  /** Folder holding the built React app. Default: client/dist next to server/ (the same layout in the image). */
  staticDir?: string
  /** Where uploaded images go (Feature-V). Default: the driver named by MEDIA_DRIVER. Tests pass a store on a temporary folder. */
  media?: MediaStore
}

const BUILT_CLIENT = fileURLToPath(new URL('../../client/dist', import.meta.url))

/** Builds the Express app. Nothing here reads process.env: everything comes in through `deps`. */
export function createApp({
  prisma,
  config,
  log = createLogger(config.LOG_LEVEL),
  extraRoutes,
  staticDir = BUILT_CLIENT,
  media = createMediaStore(config),
}: AppDeps) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY)
  setMediaBaseUrl(config.MEDIA_BASE_URL)

  const api = express.Router()
  api.use(jsonBody(isImageUpload))
  api.use(healthRouter(prisma, log, config.GIT_SHA))
  api.use(loadSession(prisma)) // SDS §2.3 step 2: every route after health knows its caller
  api.use('/auth', authRouter(prisma, config))
  api.use(organizerRouter(prisma, config))
  api.use(checkInRouter(prisma, config)) // Sprint 3 Feature-P: E-18, E-19
  api.use(attendanceRouter(prisma)) // Sprint 3 Feature-Q: E-20
  api.use(summaryRouter(prisma)) // Sprint 3 Feature-R: E-21
  api.use(tournamentRouter(prisma, config)) // Sprint 3 Feature-W: E-26, E-27, E-29, E-31
  api.use(storeRouter(prisma, config))
  api.use(mediaRouter(prisma, config, media)) // Sprint 3 Feature-V: E-24, E-25
  api.use(eventsRouter(prisma, config))
  api.use(meRouter(prisma, config))
  extraRoutes?.(api)
  api.use((_req, res) => sendError(res, 'NOT_FOUND'))
  api.use(errorHandler(log))
  app.use('/api', api)

  // The `local` driver serves its own files (a bucket serves them on Cloud Run). Every object is a WebP we made: it is
  // answered as one, never sniffed, and cached for good, since a new upload gets a new key (AC-V-06).
  if (media instanceof LocalMediaStore) {
    app.use('/media', express.static(media.dir, { index: false, dotfiles: 'deny', fallthrough: false, setHeaders: (res) => res.set(MEDIA_HEADERS) }))
  }

  // SD-01: the same container serves the built React app. /api never reaches here (its own 404 above).
  // Without a client build (local API-only runs) only /api is served.
  const indexHtml = join(staticDir, 'index.html')
  if (existsSync(indexHtml)) {
    app.use(express.static(staticDir))
    // Client-side routes such as /events/1 get the app, which then routes itself.
    app.use((req, res, next) => (req.method === 'GET' || req.method === 'HEAD' ? res.sendFile(indexHtml) : next()))
  }
  return app
}
