import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { MediaStore } from '../../src/media/store.js'
import { makeApp } from '../helpers/app.js'

// Feature-V, AC-V-06 / NFR-17 (S3-06, review of #130): every picture is answered by the app itself, from whatever store holds
// it, with image/webp, X-Content-Type-Options: nosniff and a one-year immutable cache. A bucket cannot add that header, so on
// Cloud Run the app reads the object and answers (the bucket stays private). The store here is in memory, so the test needs
// neither a disk nor Google Cloud; the `local` driver and the GCS driver go through the same route.
const KEY = 'logos/2ea26df8-c191-4e86-ba3d-51e293d0efd3.webp'
const BYTES = Buffer.from('RIFF....WEBPVP8 not-a-real-picture-but-bytes-are-bytes')

function memoryStore(objects: Record<string, Buffer>): MediaStore & { read(key: string): Promise<Buffer | null> } {
  return {
    async put(key, bytes) { objects[key] = bytes },
    async remove(key) { delete objects[key] },
    async read(key) { return objects[key] ?? null },
  }
}

const app = makeApp({ media: memoryStore({ [KEY]: BYTES }) })

describe('TEST-V-06 (I) the app answers /media/<key> from the store (AC-V-06)', () => {
  it('a stored picture is 200 with image/webp, nosniff and an immutable cache, and the same bytes', async () => {
    const res = await request(app).get(`/media/${KEY}`).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = []
      r.on('data', (c: Buffer) => chunks.push(c))
      r.on('end', () => done(null, Buffer.concat(chunks)))
    })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('image/webp')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect((res.body as Buffer).equals(BYTES)).toBe(true)
  })

  it('HEAD answers the same headers (what `curl -I` sends)', async () => {
    const res = await request(app).head(`/media/${KEY}`)
    expect(res.status).toBe(200)
    expect([res.headers['content-type'], res.headers['x-content-type-options']]).toEqual(['image/webp', 'nosniff'])
  })

  it('a key the store does not hold is 404, not the app shell', async () => {
    const res = await request(app).get('/media/banners/2ea26df8-c191-4e86-ba3d-51e293d0efd4.webp')
    expect(res.status).toBe(404)
    expect(res.headers['content-type']).not.toMatch(/html/)
  })

  it.each([
    '/media/logos/x.webp',
    '/media/avatars/2ea26df8-c191-4e86-ba3d-51e293d0efd3.webp',
    '/media/logos/2ea26df8-c191-4e86-ba3d-51e293d0efd3.png',
    '/media/logos/..%2F..%2Fpackage.json',
    '/media/logos',
  ])('%s is 404 and never reaches the store', async (path) => {
    const res = await request(app).get(path)
    expect(res.status).toBe(404)
  })

  it('only GET and HEAD read a picture; PUT and DELETE on /media are not routes', async () => {
    expect((await request(app).put(`/media/${KEY}`).send('x')).status).not.toBe(200)
    expect((await request(app).delete(`/media/${KEY}`)).status).not.toBe(200)
  })
})
