import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { IMAGE_LIMIT_BYTES, prepareImage, sniffImageType } from '../../../src/domain/image.js'
import { HttpError } from '../../../src/http/errors.js'
import { headerOnlyPng } from '../../helpers/images.js'

// TEST-V-03 (U) · Feature-V image rules (Sprint 3 contracts §6 Behaviour 4; NFR-17, SD-11). The type is decided by the
// bytes, never by the content type or the file name. The pipeline decodes with a pixel limit, checks the smallest size,
// then re-encodes to WebP without metadata.
const png = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } } }).png().toBuffer()
const jpeg = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 30 } } }).jpeg().toBuffer()

const rejects = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (err) {
    return err instanceof HttpError ? err.code : `not an HttpError: ${String(err)}`
  }
  return 'accepted'
}

describe('TEST-V-03 (U) sniffImageType decides by the bytes (AC-V-03)', () => {
  it('PNG, JPEG and WebP are recognised', async () => {
    expect(sniffImageType(await png(8, 8))).toBe('png')
    expect(sniffImageType(await jpeg(8, 8))).toBe('jpeg')
    expect(sniffImageType(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).webp().toBuffer())).toBe('webp')
  })

  it.each([
    ['a GIF', Buffer.from('GIF89a\x01\x00\x01\x00', 'binary')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>')],
    ['an SVG with an XML header', Buffer.from('<?xml version="1.0"?><svg></svg>')],
    ['a text file', Buffer.from('this is not an image, whatever the name says')],
    ['a WAV file (RIFF, but not WEBP)', Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary')],
    ['a PDF', Buffer.from('%PDF-1.7\n')],
    ['an empty body', Buffer.alloc(0)],
    ['two bytes of a JPEG', Buffer.from([0xff, 0xd8])],
    ['half a PNG signature', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
  ])('%s is not an image we accept: null', (_label, bytes) => {
    expect(sniffImageType(bytes)).toBeNull()
  })

  it('does not look at anything but the bytes: a PNG renamed .svg is still a PNG', async () => {
    expect(sniffImageType(await png(4, 4))).toBe('png')
  })

  it('the upload limit is 5 MB', () => {
    expect(IMAGE_LIMIT_BYTES).toBe(5 * 1024 * 1024)
  })
})

describe('TEST-V-03 (U) prepareImage: decode, smallest size, re-encode (Behaviour 4)', () => {
  it('a logo is a 512 × 512 centre crop as WebP, whatever the input shape', async () => {
    for (const input of [await png(600, 600), await jpeg(900, 400), await png(256, 1000)]) {
      const out = await prepareImage('logo', input)
      const meta = await sharp(out).metadata()
      expect([meta.format, meta.width, meta.height]).toEqual(['webp', 512, 512])
    }
  })

  it('a banner is a 1600 × 533 centre crop as WebP', async () => {
    for (const input of [await jpeg(2400, 800), await png(1200, 400), await png(3000, 3000)]) {
      const meta = await sharp(await prepareImage('banner', input)).metadata()
      expect([meta.format, meta.width, meta.height]).toEqual(['webp', 1600, 533])
    }
  })

  it('keeps no metadata: the EXIF with a GPS position is gone', async () => {
    const withGps = await sharp({ create: { width: 600, height: 600, channels: 3, background: '#c81e5a' } })
      .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '13/1 45/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '100/1 30/1 0/1' } })
      .png()
      .toBuffer()
    expect((await sharp(withGps).metadata()).exif).toBeDefined() // the fixture really carries it
    const out = await sharp(await prepareImage('logo', withGps)).metadata()
    expect(out.exif).toBeUndefined()
    expect(out.icc).toBeUndefined()
  })

  it('applies the camera rotation first: a photo is judged and stored upright, not on its side', async () => {
    const stored = (w: number, h: number) =>
      sharp({ create: { width: w, height: h, channels: 3, background: '#2e7bd6' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer()
    // Stored 1200 × 400 with orientation 6 (turn 90°): upright it is 400 × 1200, under the banner minimum.
    expect(await rejects(prepareImage('banner', await stored(1200, 400)))).toBe('IMAGE_TOO_SMALL')
    // Stored 400 × 1200 with orientation 6: upright it is 1200 × 400, exactly the minimum.
    expect(await rejects(prepareImage('banner', await stored(400, 1200)))).toBe('accepted')
  })

  it.each([
    ['logo', 255, 255, 'IMAGE_TOO_SMALL'],
    ['logo', 256, 255, 'IMAGE_TOO_SMALL'],
    ['logo', 255, 256, 'IMAGE_TOO_SMALL'],
    ['logo', 256, 256, 'accepted'],
    ['banner', 1199, 400, 'IMAGE_TOO_SMALL'],
    ['banner', 1200, 399, 'IMAGE_TOO_SMALL'],
    ['banner', 1200, 400, 'accepted'],
  ] as const)('%s %i × %i → %s', async (kind, width, height, expected) => {
    expect(await rejects(prepareImage(kind, await png(width, height)))).toBe(expected)
  })

  it('the too-small answer says the size that is needed, under the field "image"', async () => {
    const err = await prepareImage('banner', await png(1199, 400)).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(HttpError)
    expect((err as HttpError).details).toEqual([{ field: 'image', message: 'Use an image at least 1200 × 400 pixels.' }])
    const logo = await prepareImage('logo', await png(100, 100)).catch((e: unknown) => e)
    expect((logo as HttpError).details).toEqual([{ field: 'image', message: 'Use an image at least 256 × 256 pixels.' }])
  })

  it('bytes that look like a PNG but do not decode are IMAGE_UNREADABLE, not a crash', async () => {
    const truncated = (await png(600, 600)).subarray(0, 120)
    expect(await rejects(prepareImage('logo', truncated))).toBe('IMAGE_UNREADABLE')
    expect(await rejects(prepareImage('logo', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)])))).toBe('IMAGE_UNREADABLE')
  })

  it('a 30,000 × 30,000 image is over the 25-megapixel limit: IMAGE_UNREADABLE, decided from the header', async () => {
    expect(await rejects(prepareImage('banner', headerOnlyPng(30_000, 30_000)))).toBe('IMAGE_UNREADABLE')
  })

  it('bytes that are not an accepted type are UNSUPPORTED_MEDIA_TYPE (415)', async () => {
    expect(await rejects(prepareImage('logo', Buffer.from('GIF89a......')))).toBe('UNSUPPORTED_MEDIA_TYPE')
    expect(await rejects(prepareImage('banner', Buffer.from('<svg></svg>')))).toBe('UNSUPPORTED_MEDIA_TYPE')
    expect(await rejects(prepareImage('banner', Buffer.alloc(0)))).toBe('UNSUPPORTED_MEDIA_TYPE')
  })
})
