import { beforeEach, describe, expect, it, vi } from 'vitest'

// S3-06 (review of #130): the Google Cloud Storage driver can read an object back, so the app can answer /media itself. The
// client library is replaced, so no network and no credentials are needed; the key shape is still checked before it is used.
const download = vi.fn()
const file = vi.fn(() => ({ download, save: vi.fn(), delete: vi.fn() }))
vi.mock('@google-cloud/storage', () => ({ Storage: class { bucket() { return { file } } } }))

const { GcsMediaStore } = await import('../../../src/media/store.js')
const KEY = 'banners/2ea26df8-c191-4e86-ba3d-51e293d0efd3.webp'

describe('GcsMediaStore.read', () => {
  beforeEach(() => { download.mockReset(); file.mockClear() })

  it('returns the object bytes', async () => {
    download.mockResolvedValue([Buffer.from('abc')])
    const bytes = await new GcsMediaStore('b').read(KEY)
    expect(bytes?.toString()).toBe('abc')
    expect(file).toHaveBeenCalledWith(KEY)
  })

  it('returns null for a missing object (404), and rethrows anything else', async () => {
    download.mockRejectedValueOnce(Object.assign(new Error('No such object'), { code: 404 }))
    expect(await new GcsMediaStore('b').read(KEY)).toBeNull()
    download.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 403 }))
    await expect(new GcsMediaStore('b').read(KEY)).rejects.toThrow('denied')
  })

  it('refuses a key that is not logos/<uuid>.webp or banners/<uuid>.webp', async () => {
    await expect(new GcsMediaStore('b').read('../secrets.txt')).rejects.toThrow('Not a media key')
    expect(file).not.toHaveBeenCalled()
  })
})
