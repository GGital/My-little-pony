/**
 * Where uploaded images live (Sprint 3 contracts §6, SDS SD-12). Stub for the red run (S3-06): the real `local` and `gcs`
 * drivers arrive in the green commit.
 */
export type MediaStore = {
  /** Writes the object. The key is `logos/<uuid>.webp` or `banners/<uuid>.webp`. */
  put(key: string, bytes: Buffer): Promise<void>
  /** Deletes the object. A missing object is not an error. */
  remove(key: string): Promise<void>
}

export class LocalMediaStore implements MediaStore {
  constructor(readonly dir: string) {}
  async put(): Promise<void> {
    throw new Error('not implemented')
  }
  async remove(): Promise<void> {
    throw new Error('not implemented')
  }
}
