import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import { HttpError } from '../http/errors.js'
import type { MediaStore } from '../media/store.js'
import { mediaUrl } from '../media/url.js'
import type { Actor } from './actor.js'
import { ownedEventWhere } from './actor.js'
import { prepareImage } from './image.js'

/**
 * E-24 (the store logo) and E-25 (the event banner) of Feature-V (Sprint 3 contracts §6). The order is the contract's:
 * the caller's own event first (another organizer's and a missing one are the same 404, D-08, BR-14), then a cancelled event
 * (409), then the image checks (415, 400, 422). The new object is written first, the key saved, and only then the old
 * object deleted, so a failure never leaves a page pointing at nothing. Removing an image clears a display field; it is
 * not a record deletion (X-11).
 */

/** Stores the processed picture under a new key, saves the key with `save`, and deletes the object it replaces. */
async function replace(media: MediaStore, folder: 'logos' | 'banners', picture: Buffer, save: (key: string) => Promise<string | null>) {
  const key = `${folder}/${randomUUID()}.webp`
  await media.put(key, picture)
  let previous: string | null
  try {
    previous = await save(key)
  } catch (err) {
    await media.remove(key).catch(() => undefined) // nothing points at the new object, so it must not stay
    throw err
  }
  // The old object is only a leftover now: a failure to delete it is not the user's problem (an orphan, not a broken page).
  if (previous) await media.remove(previous).catch(() => undefined)
  return mediaUrl(key)!
}

async function clear(media: MediaStore, previous: string | null) {
  if (previous) await media.remove(previous).catch(() => undefined)
}

/** E-24 PUT: the caller's own logo, a 512 × 512 WebP. */
export async function setLogo(db: PrismaClient, media: MediaStore, actor: Actor, bytes: Buffer): Promise<string> {
  const picture = await prepareImage('logo', bytes)
  return replace(media, 'logos', picture, (key) =>
    db.$transaction(async (tx) => {
      const { logoKey } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { logoKey: true } })
      await tx.user.update({ where: { id: actor.id }, data: { logoKey: key } })
      return logoKey
    }),
  )
}

/** E-24 DELETE: clears the caller's logo. Without one it does nothing. */
export async function removeLogo(db: PrismaClient, media: MediaStore, actor: Actor): Promise<void> {
  const previous = await db.$transaction(async (tx) => {
    const { logoKey } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { logoKey: true } })
    if (logoKey) await tx.user.update({ where: { id: actor.id }, data: { logoKey: null } })
    return logoKey
  })
  await clear(media, previous)
}

/** The caller's own event, or the 404 / 409 of the contract. */
async function ownEvent(db: PrismaClient, actor: Actor, eventId: number) {
  const event = await db.event.findFirst({ where: ownedEventWhere(actor, eventId), select: { id: true, status: true, bannerKey: true } })
  if (!event) throw new HttpError('EVENT_NOT_FOUND')
  if (event.status === 'CANCELLED') throw new HttpError('ALREADY_CANCELLED')
  return event
}

/** E-25 PUT: the event's banner, a 1600 × 533 WebP. A banner may change after the start (it is not a frozen field, BR-15). */
export async function setBanner(db: PrismaClient, media: MediaStore, actor: Actor, eventId: number, bytes: Buffer): Promise<string> {
  await ownEvent(db, actor, eventId)
  const picture = await prepareImage('banner', bytes)
  return replace(media, 'banners', picture, async (key) => {
    // Read the key again inside the write, so two uploads at once each delete the object the other one replaced.
    return db.$transaction(async (tx) => {
      const { bannerKey } = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { bannerKey: true } })
      await tx.event.update({ where: { id: eventId }, data: { bannerKey: key } })
      return bannerKey
    })
  })
}

/** E-25 DELETE: clears the event's banner. Without one it does nothing. */
export async function removeBanner(db: PrismaClient, media: MediaStore, actor: Actor, eventId: number): Promise<void> {
  await ownEvent(db, actor, eventId)
  const previous = await db.$transaction(async (tx) => {
    const { bannerKey } = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { bannerKey: true } })
    if (bannerKey) await tx.event.update({ where: { id: eventId }, data: { bannerKey: null } })
    return bannerKey
  })
  await clear(media, previous)
}
