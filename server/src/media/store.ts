import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Config } from '../config.js'

/**
 * Where uploaded images live (Sprint 3 contracts §6, SDS SD-12). Two drivers behind one interface, chosen by MEDIA_DRIVER:
 * `local` writes into a folder, `gcs` into a Google Cloud Storage bucket (Cloud Run, NFR-17). Either way the app itself answers
 * GET /media/<key> from `read`, so every picture carries nosniff, which a bucket URL cannot (AC-V-06). Every object is WebP and is never changed
 * once written: a new upload gets a new key, so the files can be cached for good.
 */
export type MediaStore = {
  /** Writes the object. The key is `logos/<uuid>.webp` or `banners/<uuid>.webp`. */
  put(key: string, bytes: Buffer): Promise<void>
  /** Deletes the object. A missing object is not an error. */
  remove(key: string): Promise<void>
  /** The object's bytes, or null when there is none. The app answers /media with them, so a bucket can stay private (AC-V-06). */
  read(key: string): Promise<Buffer | null>
}

/** What every image is answered with: it is a WebP we made, and the browser must not guess otherwise (AC-V-06). */
export const MEDIA_HEADERS = {
  'Content-Type': 'image/webp',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=31536000, immutable',
} as const

/** The folder of the `local` driver when none is given: server/.media (git-ignored). */
export const DEFAULT_MEDIA_DIR = fileURLToPath(new URL('../../.media', import.meta.url))

/** A key is `logos/<uuid>.webp` or `banners/<uuid>.webp`; anything else never reaches a driver. */
const KEY = /^(logos|banners)\/[0-9a-f-]{36}\.webp$/

/** Whether this is a key a driver may touch. */
export const isMediaKey = (key: string): boolean => KEY.test(key)

function checked(key: string): string {
  if (!KEY.test(key)) throw new Error(`Not a media key: ${key}`)
  return key
}

/** Files in a folder on this machine. */
export class LocalMediaStore implements MediaStore {
  readonly dir: string
  constructor(dir: string = DEFAULT_MEDIA_DIR) {
    this.dir = resolve(dir)
  }

  /** The file of a key, always inside the folder. */
  private path(key: string): string {
    const full = resolve(join(this.dir, checked(key)))
    if (!full.startsWith(this.dir + sep)) throw new Error(`Not a media key: ${key}`)
    return full
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const file = this.path(key)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, bytes)
  }

  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true })
  }

  async read(key: string): Promise<Buffer | null> {
    return readFile(this.path(key)).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null
      throw err
    })
  }
}

/** Objects in one Google Cloud Storage bucket. Credentials come from the Cloud Run service account, never a key file. */
export class GcsMediaStore implements MediaStore {
  private bucket: Promise<import('@google-cloud/storage').Bucket> | null = null
  constructor(private readonly bucketName: string) {}

  /** The client is loaded on first use, so a server on the `local` driver (and every test) never pays for it. */
  private getBucket() {
    this.bucket ??= import('@google-cloud/storage').then(({ Storage }) => new Storage().bucket(this.bucketName))
    return this.bucket
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const file = (await this.getBucket()).file(checked(key))
    await file.save(bytes, {
      resumable: false,
      contentType: MEDIA_HEADERS['Content-Type'],
      metadata: { cacheControl: MEDIA_HEADERS['Cache-Control'] },
    })
  }

  async remove(key: string): Promise<void> {
    await (await this.getBucket()).file(checked(key)).delete({ ignoreNotFound: true })
  }

  async read(key: string): Promise<Buffer | null> {
    const file = (await this.getBucket()).file(checked(key))
    try {
      const [bytes] = await file.download()
      return bytes
    } catch (err) {
      if ((err as { code?: number }).code === 404) return null
      throw err
    }
  }
}

/** The driver the configuration names. */
export function createMediaStore(config: Config): MediaStore {
  return config.MEDIA_DRIVER === 'gcs' ? new GcsMediaStore(config.MEDIA_BUCKET!) : new LocalMediaStore()
}
