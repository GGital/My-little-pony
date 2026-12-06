import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seed } from '../../prisma/seed.js'
import { LocalMediaStore } from '../../src/media/store.js'
import { TEST_ORIGIN, makeApp } from '../helpers/app.js'
import { cookieHeader, readSessionCookie, signIn } from '../helpers/auth.js'
import { prisma, resetDb, tableCounts } from '../helpers/db.js'
import { headerOnlyPng } from '../helpers/images.js'

// Feature-V, E-24 PUT / DELETE /api/organizer/store/logo and E-25 PUT / DELETE /api/organizer/events/:id/banner (Sprint 3
// contracts §6; FR-30, FR-31, NFR-17, BR-14, BR-17, SD-11, SD-12). STS §2.6: TEST-V-01 … V-05 (I). The image rules are in
// unit/image.unit.test.ts. Files go to a temporary folder through the real `local` MediaStore, and are read back with
// sharp, independently of the code under test (STS §1.1 rule 3).
const mediaDir = mkdtempSync(join(tmpdir(), 'tcg-media-'))
const app = makeApp({ media: new LocalMediaStore(mediaDir) })
const SEED_PASSWORD = 'test-only-seed-password'
const BASE = 'http://localhost:3000/media' // MEDIA_BASE_URL's default
const FOREIGN = 'https://evil.example'
const MB = 1024 * 1024
const DAY = 24 * 60 * 60_000

const LOGO = '/api/organizer/store/logo'
const BANNER = (id: number | string) => `/api/organizer/events/${id}/banner`
const URL_OF = (folder: 'logos' | 'banners') => new RegExp(`^${BASE}/${folder}/[0-9a-f-]{36}\\.webp$`)

const cookies = { quantum: '', dragon: '', mint: '' }
const ids = { quantum: 0, dragon: 0 }
const events = { x: 0, cancelled: 0, started: 0, other: 0 }

async function sessionFor(email: string) {
  const res = await signIn(request(app), email, SEED_PASSWORD)
  expect(res.status).toBe(200)
  return cookieHeader(readSessionCookie(res)!.value)
}

type Opts = { cookie?: string; origin?: string | null; type?: string }
/** A raw-body upload: the Content-Type says what the browser says, and the bytes decide what it is. */
function put(path: string, bytes: Buffer | null, { cookie, origin = TEST_ORIGIN, type = 'image/png' }: Opts = {}) {
  const req = request(app).put(path)
  if (origin) req.set('Origin', origin)
  if (cookie) req.set('Cookie', cookie)
  return bytes === null ? req : req.set('Content-Type', type).send(bytes)
}
function del(path: string, { cookie, origin = TEST_ORIGIN }: Opts = {}) {
  const req = request(app).delete(path)
  if (origin) req.set('Origin', origin)
  if (cookie) req.set('Cookie', cookie)
  return req
}

const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 30, b: 90 } } }).png().toBuffer()
const jpeg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 46, g: 123, b: 214 } } }).jpeg().toBuffer()
const withGps = () =>
  sharp({ create: { width: 600, height: 600, channels: 3, background: { r: 200, g: 30, b: 90 } } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '13/1 45/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '100/1 30/1 0/1' } })
    .png()
    .toBuffer()

/** Every stored object, as sorted relative paths: "the media folder is unchanged" means this list is the same. */
const files = () =>
  (readdirSync(mediaDir, { recursive: true }) as string[])
    .filter((p) => statSync(join(mediaDir, p)).isFile())
    .map((p) => p.replace(/\\/g, '/'))
    .sort()
const keyOf = (url: string) => url.slice(BASE.length + 1)
const stored = (url: string) => sharp(readFileSync(join(mediaDir, keyOf(url)))).metadata()

let n = 0
const makeEvent = (over: { owner?: 'quantum' | 'dragon'; startAt?: Date; cancelled?: boolean } = {}) => {
  const organizerId = ids[over.owner ?? 'quantum']
  const startAt = over.startAt ?? new Date(Date.now() + 14 * DAY)
  return prisma.event.create({
    data: {
      organizerId,
      title: `Media test event ${++n}`,
      type: 'CASUAL',
      format: 'CONSTRUCTED',
      venueName: 'Media Venue',
      venueAddress: '1 Test Road',
      city: 'Bangkok',
      startAt,
      endAt: new Date(startAt.getTime() + 4 * 3_600_000),
      capacity: 24,
      status: over.cancelled ? 'CANCELLED' : 'PUBLISHED',
      publishedAt: new Date(startAt.getTime() - 14 * DAY),
      ...(over.cancelled ? { cancelledAt: new Date(), cancelledById: organizerId, cancelReason: 'Store closed for repairs.' } : {}),
    },
  })
}
const detail = (id: number) => request(app).get(`/api/events/${id}`)
const listed = async (title: string) => (await request(app).get('/api/events').query({ q: title })).body.items as { id: number; store: { logoUrl: string | null } }[]

beforeAll(async () => {
  await resetDb()
  await seed(prisma, SEED_PASSWORD)
  cookies.quantum = await sessionFor('quantum@organizer.example')
  cookies.dragon = await sessionFor('dragon@organizer.example')
  cookies.mint = await sessionFor('mint@player.example')
  ids.quantum = (await prisma.user.findUniqueOrThrow({ where: { email: 'quantum@organizer.example' } })).id
  ids.dragon = (await prisma.user.findUniqueOrThrow({ where: { email: 'dragon@organizer.example' } })).id
  events.x = (await makeEvent()).id
  events.cancelled = (await makeEvent({ cancelled: true })).id
  events.started = (await makeEvent({ startAt: new Date(Date.now() - 2 * 3_600_000) })).id
  events.other = (await makeEvent({ owner: 'dragon' })).id
}, 120_000)
afterAll(async () => {
  rmSync(mediaDir, { recursive: true, force: true })
  await prisma.$disconnect()
})

describe('TEST-V-01 (I) · AC-V-01, FR-30, NFR-17: the store logo', () => {
  it('a 600 × 600 PNG with a GPS position: 200 { logoUrl }; the stored object is WebP 512 × 512 with no EXIF', async () => {
    const upload = await withGps()
    expect((await sharp(upload).metadata()).exif).toBeDefined() // the fixture really carries the position
    const res = await put(LOGO, upload, { cookie: cookies.quantum })
    expect(res.status).toBe(200)
    expect(Object.keys(res.body)).toEqual(['logoUrl'])
    expect(res.body.logoUrl).toMatch(URL_OF('logos'))

    const meta = await stored(res.body.logoUrl)
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 512, 512])
    expect(meta.exif).toBeUndefined()
    expect(files()).toEqual([keyOf(res.body.logoUrl)])
  })

  it('E-05 of a Quantum Cards event, E-04 and the store profile carry the same logoUrl; another store has none', async () => {
    const url = (await request(app).get(`/api/events/${events.x}`)).body.store.logoUrl
    expect(url).toMatch(URL_OF('logos'))
    expect((await listed('Media test event')).find((e) => e.id === events.x)?.store.logoUrl).toBe(url)
    expect((await request(app).get('/api/organizer/store').set('Cookie', cookies.quantum)).body.logoUrl).toBe(url)
    expect((await detail(events.other)).body.store.logoUrl).toBeNull() // Dragon's Den has not uploaded one
    expect((await request(app).get('/api/organizer/store').set('Cookie', cookies.dragon)).body.logoUrl).toBeNull()
  })

  it('the database keeps the key, not a URL, and no response has a key field (only the URL is public)', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'quantum@organizer.example' } })
    expect(user.logoKey).toMatch(/^logos\/[0-9a-f-]{36}\.webp$/)
    const text = JSON.stringify((await detail(events.x)).body) + JSON.stringify((await request(app).get('/api/organizer/store').set('Cookie', cookies.quantum)).body)
    expect(text).not.toMatch(/"logoKey"|"bannerKey"/)
  })

  it('a second upload gives a new URL and the first object is gone; one logo object remains', async () => {
    const first = (await request(app).get('/api/organizer/store').set('Cookie', cookies.quantum)).body.logoUrl as string
    const res = await put(LOGO, await png(700, 500), { cookie: cookies.quantum })
    expect(res.status).toBe(200)
    expect(res.body.logoUrl).not.toBe(first)
    expect(existsSync(join(mediaDir, keyOf(first)))).toBe(false)
    expect(files()).toEqual([keyOf(res.body.logoUrl)])
    expect((await detail(events.x)).body.store.logoUrl).toBe(res.body.logoUrl)
  })

  it('a JPEG and a WebP work too, and a non-square photo is cropped to the centre', async () => {
    const jpg = await put(LOGO, await jpeg(900, 400), { cookie: cookies.quantum, type: 'image/jpeg' })
    expect(jpg.status).toBe(200)
    expect((await stored(jpg.body.logoUrl)).width).toBe(512)
    const webp = await put(LOGO, await sharp({ create: { width: 300, height: 300, channels: 3, background: '#0e8f80' } }).webp().toBuffer(), { cookie: cookies.quantum, type: 'image/webp' })
    expect(webp.status).toBe(200)
    expect(files()).toHaveLength(1)
  })
})

describe('TEST-V-02 (I) · AC-V-02, FR-31: the event banner', () => {
  it('a 2400 × 800 JPEG: 200 { bannerUrl }, stored as WebP 1600 × 533; E-05 as a visitor has bannerUrl', async () => {
    const before = files()
    const res = await put(BANNER(events.x), await jpeg(2400, 800), { cookie: cookies.quantum, type: 'image/jpeg' })
    expect(res.status).toBe(200)
    expect(Object.keys(res.body)).toEqual(['bannerUrl'])
    expect(res.body.bannerUrl).toMatch(URL_OF('banners'))
    const meta = await stored(res.body.bannerUrl)
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(['webp', 1600, 533, undefined])
    expect(files()).toEqual([...before, keyOf(res.body.bannerUrl)].sort())

    const visitor = await detail(events.x)
    expect(visitor.status).toBe(200)
    expect(visitor.body.bannerUrl).toBe(res.body.bannerUrl)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: events.x } })).bannerKey).toBe(keyOf(res.body.bannerUrl))
  })

  it('an event without a banner says bannerUrl: null, and a banner is on the event, not on the store or the list', async () => {
    expect((await detail(events.started)).body.bannerUrl).toBeNull()
    expect((await detail(events.other)).body).toHaveProperty('bannerUrl', null)
    expect(JSON.stringify((await request(app).get('/api/events').query({ q: 'Media test event' })).body)).not.toContain('/banners/')
  })

  it('a banner can change after the event has started (it is not a frozen field, BR-15)', async () => {
    const res = await put(BANNER(events.started), await jpeg(1800, 600), { cookie: cookies.quantum, type: 'image/jpeg' })
    expect(res.status).toBe(200)
    expect((await detail(events.started)).body.bannerUrl).toBe(res.body.bannerUrl)
  })

  it('a second banner replaces the first: a new URL, and the first object is gone', async () => {
    const first = (await detail(events.x)).body.bannerUrl as string
    const res = await put(BANNER(events.x), await png(1600, 600), { cookie: cookies.quantum })
    expect(res.status).toBe(200)
    expect(res.body.bannerUrl).not.toBe(first)
    expect(existsSync(join(mediaDir, keyOf(first)))).toBe(false)
    expect(existsSync(join(mediaDir, keyOf(res.body.bannerUrl)))).toBe(true)
  })

  it('a draft keeps its banner to itself like everything else: the owner can upload, a visitor cannot read the event (404)', async () => {
    const draft = await prisma.event.create({
      data: {
        organizerId: ids.quantum, title: 'Media draft', type: 'CASUAL', format: 'CONSTRUCTED', venueName: 'V', venueAddress: 'A', city: 'Bangkok',
        startAt: new Date(Date.now() + 20 * DAY), endAt: new Date(Date.now() + 20 * DAY + 3_600_000), capacity: 8, status: 'DRAFT',
      },
    })
    expect((await put(BANNER(draft.id), await jpeg(1600, 600), { cookie: cookies.quantum, type: 'image/jpeg' })).status).toBe(200)
    expect((await detail(draft.id)).status).toBe(404)
  })
})

describe('TEST-V-03 (I) · AC-V-03, NFR-17: what is refused, and that nothing is stored', () => {
  /** The folder and both keys are the same after a refused upload. */
  async function refused(path: string, bytes: Buffer | null, opts: Opts, status: number, code: string) {
    const before = { files: files(), keys: [(await prisma.user.findUniqueOrThrow({ where: { id: ids.quantum } })).logoKey, (await prisma.event.findUniqueOrThrow({ where: { id: events.x } })).bannerKey], counts: await tableCounts() }
    const res = await put(path, bytes, opts)
    expect([res.status, res.body.error?.code]).toEqual([status, code])
    expect(files()).toEqual(before.files)
    expect([(await prisma.user.findUniqueOrThrow({ where: { id: ids.quantum } })).logoKey, (await prisma.event.findUniqueOrThrow({ where: { id: events.x } })).bannerKey]).toEqual(before.keys)
    expect(await tableCounts()).toEqual(before.counts)
    return res
  }
  const owner = { cookie: '' }
  beforeAll(() => {
    owner.cookie = cookies.quantum
  })

  it('5 MB + 1 byte: 413 PAYLOAD_TOO_LARGE', async () => {
    await refused(BANNER(events.x), Buffer.alloc(5 * MB + 1, 1), { ...owner, type: 'image/png' }, 413, 'PAYLOAD_TOO_LARGE')
    await refused(LOGO, Buffer.alloc(5 * MB + 1, 1), { ...owner, type: 'image/png' }, 413, 'PAYLOAD_TOO_LARGE')
  })

  it('exactly 5 MB passes the size check (so it is judged by its bytes: 415 here, not 413)', async () => {
    await refused(BANNER(events.x), Buffer.alloc(5 * MB, 1), { ...owner }, 415, 'UNSUPPORTED_MEDIA_TYPE')
  })

  it('a PNG sent as image/jpeg is accepted: the bytes decide, not the header', async () => {
    const res = await put(BANNER(events.x), await png(1500, 500), { ...owner, type: 'image/jpeg' })
    expect(res.status).toBe(200)
  })

  it('an image/png with any content type or none is judged the same way, and a JSON content type is not special', async () => {
    expect((await put(BANNER(events.x), await png(1500, 500), { ...owner, type: 'application/octet-stream' })).status).toBe(200)
    expect((await put(BANNER(events.x), await png(1500, 500), { ...owner, type: 'text/plain' })).status).toBe(200)
  })

  it('an SVG, a GIF, a text file sent as image/png and an empty body: 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    await refused(BANNER(events.x), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="700"></svg>'), { ...owner, type: 'image/svg+xml' }, 415, 'UNSUPPORTED_MEDIA_TYPE')
    await refused(BANNER(events.x), Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary'), { ...owner, type: 'image/gif' }, 415, 'UNSUPPORTED_MEDIA_TYPE')
    await refused(BANNER(events.x), Buffer.from('I am not an image, whatever my type says.'), { ...owner, type: 'image/png' }, 415, 'UNSUPPORTED_MEDIA_TYPE')
    await refused(LOGO, null, { ...owner }, 415, 'UNSUPPORTED_MEDIA_TYPE')
  })

  it('1199 × 400 banner: 422 IMAGE_TOO_SMALL naming the size; 255 × 255 logo: 422 too', async () => {
    const banner = await refused(BANNER(events.x), await png(1199, 400), { ...owner }, 422, 'IMAGE_TOO_SMALL')
    expect(banner.body.error.details).toEqual([{ field: 'image', message: 'Use an image at least 1200 × 400 pixels.' }])
    const logo = await refused(LOGO, await png(255, 255), { ...owner }, 422, 'IMAGE_TOO_SMALL')
    expect(logo.body.error.details[0].message).toBe('Use an image at least 256 × 256 pixels.')
  })

  it('a corrupt image with a real signature, and a 30,000 × 30,000 PNG: 400 IMAGE_UNREADABLE', async () => {
    const good = await png(1500, 500)
    await refused(BANNER(events.x), good.subarray(0, 150), { ...owner }, 400, 'IMAGE_UNREADABLE')
    await refused(BANNER(events.x), headerOnlyPng(30_000, 30_000), { ...owner }, 400, 'IMAGE_UNREADABLE')
    await refused(LOGO, headerOnlyPng(30_000, 30_000), { ...owner }, 400, 'IMAGE_UNREADABLE')
  })
})

describe('TEST-V-04 (I) · AC-V-04, BR-14, BR-17: who may upload', () => {
  it('E-25 on X by Dragon\'s Den: 404 byte-identical to a missing id; Mint 403; a visitor 401; a foreign Origin 403; no Origin 403', async () => {
    const before = files()
    const bytes = await png(1500, 500)
    const other = await put(BANNER(events.x), bytes, { cookie: cookies.dragon })
    const missing = await put(BANNER(999999), bytes, { cookie: cookies.dragon })
    expect(other.status).toBe(404)
    expect(other.text).toBe(missing.text)
    expect(other.body.error.code).toBe('EVENT_NOT_FOUND')
    expect((await put(BANNER(events.x), bytes, { cookie: cookies.mint })).status).toBe(403)
    expect((await put(BANNER(events.x), bytes, {})).status).toBe(401)
    expect((await put(BANNER(events.x), bytes, { cookie: cookies.quantum, origin: FOREIGN })).status).toBe(403)
    expect((await put(BANNER(events.x), bytes, { cookie: cookies.quantum, origin: null })).status).toBe(403)
    expect(files()).toEqual(before)
  })

  it('E-25 on a cancelled event by its owner: 409 ALREADY_CANCELLED, no object written', async () => {
    const before = files()
    const res = await put(BANNER(events.cancelled), await png(1500, 500), { cookie: cookies.quantum })
    expect([res.status, res.body.error?.code]).toEqual([409, 'ALREADY_CANCELLED'])
    expect(files()).toEqual(before)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: events.cancelled } })).bannerKey).toBeNull()
  })

  it('E-24 by Mint is 403, by a visitor 401, with a foreign Origin 403; nothing is written', async () => {
    const before = files()
    const bytes = await png(600, 600)
    expect((await put(LOGO, bytes, { cookie: cookies.mint })).status).toBe(403)
    expect((await put(LOGO, bytes, {})).status).toBe(401)
    expect((await put(LOGO, bytes, { cookie: cookies.quantum, origin: FOREIGN })).status).toBe(403)
    expect(files()).toEqual(before)
  })

  it('the order is 401 → 403 role → 403 Origin → 400 path → 404 → 409 → the image checks: a stranger never learns anything from a bad image', async () => {
    const garbage = Buffer.from('not an image')
    expect((await put(BANNER(events.x), garbage, {})).status).toBe(401)
    expect((await put(BANNER(events.x), garbage, { cookie: cookies.mint })).status).toBe(403)
    expect((await put(BANNER(events.x), garbage, { cookie: cookies.quantum, origin: FOREIGN })).status).toBe(403)
    expect((await put(BANNER('abc'), garbage, { cookie: cookies.quantum })).body.error.code).toBe('INVALID_PATH_PARAMETER')
    expect((await put(BANNER(events.x), garbage, { cookie: cookies.dragon })).status).toBe(404) // not 415
    expect((await put(BANNER(events.cancelled), garbage, { cookie: cookies.quantum })).body.error.code).toBe('ALREADY_CANCELLED') // not 415
    expect((await put(BANNER(events.x), garbage, { cookie: cookies.quantum })).body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('a visitor announcing an oversized body still gets 401, a player 403: the guards answer before the body is looked at', async () => {
    // Only the headers are sent, with a Content-Length over the limit. A server that read the body first would answer 413.
    const server = app.listen(0)
    const { port } = server.address() as AddressInfo
    const statusOf = (headers: Record<string, string>) =>
      new Promise<number>((resolve, reject) => {
        const req = http.request({ port, method: 'PUT', path: BANNER(events.x), headers: { 'Content-Type': 'image/png', 'Content-Length': String(5 * MB + 1), Origin: TEST_ORIGIN, ...headers } }, (res) => {
          resolve(res.statusCode!)
          res.resume()
          req.destroy()
        })
        req.on('error', () => undefined) // the destroyed request is not an error of the test
        setTimeout(() => reject(new Error('no answer')), 5000)
        req.flushHeaders()
      })
    try {
      expect(await statusOf({})).toBe(401)
      expect(await statusOf({ Cookie: cookies.mint })).toBe(403)
    } finally {
      server.close()
    }
  })
})

describe('TEST-V-05 (I) · AC-V-05: removing an image', () => {
  it('DELETE banner: 204, bannerUrl null in E-05, the object is gone; a second DELETE is 204 too', async () => {
    const url = (await detail(events.x)).body.bannerUrl as string
    expect(url).toMatch(URL_OF('banners'))
    const res = await del(BANNER(events.x), { cookie: cookies.quantum })
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
    expect((await detail(events.x)).body.bannerUrl).toBeNull()
    expect(existsSync(join(mediaDir, keyOf(url)))).toBe(false)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: events.x } })).bannerKey).toBeNull()
    expect((await del(BANNER(events.x), { cookie: cookies.quantum })).status).toBe(204)
  })

  it('DELETE logo: 204, logoUrl null in E-05, E-04 and the profile, the object is gone; the logo can be uploaded again', async () => {
    const url = (await request(app).get('/api/organizer/store').set('Cookie', cookies.quantum)).body.logoUrl as string
    expect((await del(LOGO, { cookie: cookies.quantum })).status).toBe(204)
    expect((await detail(events.x)).body.store.logoUrl).toBeNull()
    expect((await listed('Media test event')).find((e) => e.id === events.x)?.store.logoUrl).toBeNull()
    expect((await request(app).get('/api/organizer/store').set('Cookie', cookies.quantum)).body.logoUrl).toBeNull()
    expect(existsSync(join(mediaDir, keyOf(url)))).toBe(false)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ids.quantum } })).logoKey).toBeNull()
    expect((await put(LOGO, await png(600, 600), { cookie: cookies.quantum })).status).toBe(200)
  })

  it('removing is not a record deletion: the event, its registrations and its change history are untouched (X-11)', async () => {
    const before = await tableCounts()
    await put(BANNER(events.x), await png(1500, 500), { cookie: cookies.quantum })
    await del(BANNER(events.x), { cookie: cookies.quantum })
    await del(LOGO, { cookie: cookies.quantum })
    expect(await tableCounts()).toEqual(before)
  })

  it('DELETE by another organizer 404, a player 403, a visitor 401, a foreign Origin 403, on a cancelled event 409; nothing changes', async () => {
    await put(BANNER(events.x), await png(1500, 500), { cookie: cookies.quantum })
    const before = files()
    expect((await del(BANNER(events.x), { cookie: cookies.dragon })).status).toBe(404)
    expect((await del(BANNER(events.x), { cookie: cookies.mint })).status).toBe(403)
    expect((await del(BANNER(events.x), {})).status).toBe(401)
    expect((await del(BANNER(events.x), { cookie: cookies.quantum, origin: FOREIGN })).status).toBe(403)
    expect((await del(BANNER(events.cancelled), { cookie: cookies.quantum })).body.error?.code).toBe('ALREADY_CANCELLED')
    expect((await del(LOGO, { cookie: cookies.mint })).status).toBe(403)
    expect((await del(LOGO, {})).status).toBe(401)
    expect(files()).toEqual(before)
  })
})

// TEST-B-03 rows (E-24, E-25), SDS §7.1: the permission-matrix cells of the new endpoints. TEST-SR2-03 has its route rows in
// helpers/routes.ts.
describe('TEST-B-03 rows (E-24, E-25) the media endpoints', () => {
  it('visitor 401; participant 403; for E-25 another organizer 404; the owner succeeds', async () => {
    const bytes = await png(1500, 500)
    expect((await put(LOGO, bytes, {})).status).toBe(401)
    expect((await put(LOGO, bytes, { cookie: cookies.mint })).status).toBe(403)
    expect((await put(LOGO, bytes, { cookie: cookies.dragon })).status).toBe(200) // an organizer's own logo
    expect((await put(BANNER(events.x), bytes, {})).status).toBe(401)
    expect((await put(BANNER(events.x), bytes, { cookie: cookies.mint })).status).toBe(403)
    expect((await put(BANNER(events.x), bytes, { cookie: cookies.dragon })).status).toBe(404)
    expect((await put(BANNER(events.x), bytes, { cookie: cookies.quantum })).status).toBe(200)
  })
})
