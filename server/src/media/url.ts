/**
 * The public address of a stored image (Sprint 3 contracts §6 Behaviour 5): MEDIA_BASE_URL and the storage key. The database
 * keeps the key only, so a bucket or a domain can change without touching a row. createApp sets the base once from the
 * configuration; `null` in, `null` out, so "no logo" and "no banner" need no check at the call site.
 */
let base = 'http://localhost:3000/media'

export function setMediaBaseUrl(url: string): void {
  base = url
}

export function mediaUrl(key: string | null | undefined): string | null {
  return key ? `${base}/${key}` : null
}
