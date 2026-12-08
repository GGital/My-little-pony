import { apiRequest } from '../api/client'
import { ApiError } from '../api/errors'

/**
 * Picking and sending a logo or a banner (Sprint 3 contracts §6 Behaviour 1–3). The browser checks what it can before a
 * byte leaves, scales a big photo down, and sends the picture itself as the request body. The server checks again by the
 * bytes (NFR-17): nothing here is trusted.
 */
export type ImageKind = 'logo' | 'banner'

/** What the file inputs offer: the three types the server accepts. */
export const ACCEPT = 'image/png,image/jpeg,image/webp'
/** The server's limit (E-24, E-25): a larger photo is scaled down first, so "too large" is never an error the owner sees. */
export const IMAGE_LIMIT = 5 * 1024 * 1024
/** The most pixels a resized picture keeps: logo 1600 × 1600, banner 2400 × 800. The server crops the rest. */
const MAX_SIZE = { logo: [1600, 1600], banner: [2400, 800] } as const
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp'])
const FIX = 'Choose a JPG, PNG or WebP image.'

/** A refusal in words: it names the file and the fix. */
export class ImageProblem extends Error {}

/** "7.2 MB": the size of a file, to one decimal. */
export const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`

/** Throws an ImageProblem for a file the server would refuse by its type. */
export function checkType(file: File): void {
  if (ALLOWED.has(file.type)) return
  if (file.type === 'image/gif') throw new ImageProblem(`"${file.name}" is a GIF, so it can't be used. ${FIX}`)
  if (file.type.startsWith('image/')) {
    const kind = file.type.slice(6).replace(/\+.*$/, '').toUpperCase()
    throw new ImageProblem(`"${file.name}" is a ${kind} image, so it can't be used. ${FIX}`)
  }
  throw new ImageProblem(`"${file.name}" is not an image. ${FIX}`)
}

export type Prepared = { blob: Blob; note: string | null }

/**
 * The picture to send: the file itself when it is within the limit; otherwise a WebP scaled down to fit the most pixels
 * for its kind (never enlarged), with the note "Resized from 7.2 MB to 0.6 MB".
 */
export async function prepareImage(file: File, kind: ImageKind): Promise<Prepared> {
  checkType(file)
  if (file.size <= IMAGE_LIMIT) return { blob: file, note: null }
  try {
    const bitmap = await createImageBitmap(file)
    const [maxW, maxH] = MAX_SIZE[kind]
    const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
    if (!blob) throw new Error('no blob')
    return { blob, note: `Resized from ${formatMb(file.size)} to ${formatMb(blob.size)}` }
  } catch {
    throw new ImageProblem(`"${file.name}" can't be used. We couldn't resize this photo. Try a smaller one.`)
  }
}

/** PUT the picture to E-24 or E-25. Resolves with the new address; rejects with an ApiError the caller words with `problemText`. */
export async function uploadImage(url: string, blob: Blob, signal?: AbortSignal): Promise<string> {
  const body = await apiRequest<{ logoUrl?: string; bannerUrl?: string }>(url, {
    method: 'PUT',
    body: blob,
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
    signal,
  })
  return (body.logoUrl ?? body.bannerUrl)!
}

/** DELETE E-24 or E-25. */
export async function removeImage(url: string): Promise<void> {
  await apiRequest<void>(url, { method: 'DELETE' })
}

/** An upload that failed, in words: the file, then the server's reason ("Use an image at least 256 × 256 pixels."). */
export function problemText(name: string, err: unknown): string {
  if (err instanceof ImageProblem) return err.message
  if (err instanceof ApiError) {
    if ([400, 413, 415, 422].includes(err.status)) return `"${name}" can't be used. ${err.details?.[0]?.message ?? err.message}`
    return err.message
  }
  return 'Could not upload the image. Please try again.'
}

/** True for the error `fetch` raises when its request is aborted. */
export const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError'
