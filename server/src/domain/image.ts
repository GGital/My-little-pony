import sharp from 'sharp'
import { HttpError } from '../http/errors.js'

/**
 * Image rules of Feature-V (Sprint 3 contracts §6 Behaviour 4; NFR-17, SD-11). An upload is judged by its bytes alone: the
 * file name and the content type are never trusted. It is decoded with a pixel limit, checked for its smallest size, and
 * re-encoded as WebP with every piece of metadata dropped (EXIF, GPS, colour profile), so a hidden payload or a position
 * in a photo is never stored or served.
 */
export type ImageKind = 'png' | 'jpeg' | 'webp'

/** The most bytes an upload may have: 5 MB. */
export const IMAGE_LIMIT_BYTES = 5 * 1024 * 1024
/** The most pixels sharp decodes (25 MP): a small file can still claim a huge picture. */
const LIMIT_PIXELS = 25_000_000

const SIZES = {
  logo: { out: [512, 512], min: [256, 256] },
  banner: { out: [1600, 533], min: [1200, 400] },
} as const

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))

/** The type of the image by its first bytes, or null when it is not a PNG, JPEG or WebP (so a GIF and an SVG are refused). */
export function sniffImageType(bytes: Uint8Array): ImageKind | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return 'png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'webp'
  return null
}

/**
 * Checks the bytes and re-encodes them as the WebP of a `logo` (a 512 × 512 centre crop) or a `banner` (a 1600 × 533 centre
 * crop). The order of the refusals is the contract's: not an accepted type (415), not decodable or too many pixels (400),
 * under the smallest size (422).
 */
export async function prepareImage(kind: 'logo' | 'banner', bytes: Buffer): Promise<Buffer> {
  if (sniffImageType(bytes) === null) throw new HttpError('UNSUPPORTED_MEDIA_TYPE')
  const { out, min } = SIZES[kind]
  const input = () => sharp(bytes, { limitInputPixels: LIMIT_PIXELS, failOn: 'error' })

  let width: number
  let height: number
  try {
    const meta = await input().metadata()
    // A phone photo is stored sideways with an orientation flag; the size that counts is the upright one.
    const turned = (meta.orientation ?? 1) >= 5
    ;[width, height] = turned ? [meta.height ?? 0, meta.width ?? 0] : [meta.width ?? 0, meta.height ?? 0]
  } catch {
    throw new HttpError('IMAGE_UNREADABLE')
  }
  if (width < min[0] || height < min[1]) {
    throw new HttpError('IMAGE_TOO_SMALL', [{ field: 'image', message: `Use an image at least ${min[0]} × ${min[1]} pixels.` }])
  }

  try {
    // No withMetadata(): sharp then writes none of the input's EXIF, GPS or colour profile.
    return await input().rotate().resize(out[0], out[1], { fit: 'cover', position: 'centre' }).webp({ quality: 82 }).toBuffer()
  } catch {
    throw new HttpError('IMAGE_UNREADABLE')
  }
}
