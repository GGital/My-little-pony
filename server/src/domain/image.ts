/**
 * Image rules of Feature-V (Sprint 3 contracts §6 Behaviour 4; NFR-17, SD-11). Stub for the red run (S3-06): the real
 * checks and the sharp pipeline arrive in the green commit.
 */
export type ImageKind = 'png' | 'jpeg' | 'webp'

/** The most bytes an upload may have: 5 MB. */
export const IMAGE_LIMIT_BYTES = 5 * 1024 * 1024

/** The type of the image by its first bytes, or null when it is not a PNG, JPEG or WebP. */
export function sniffImageType(_bytes: Uint8Array): ImageKind | null {
  return null
}

/** Checks the bytes and re-encodes them as the WebP of a `logo` (512 × 512) or a `banner` (1600 × 533), without metadata. */
export async function prepareImage(_kind: 'logo' | 'banner', _bytes: Buffer): Promise<Buffer> {
  return Buffer.alloc(0)
}
