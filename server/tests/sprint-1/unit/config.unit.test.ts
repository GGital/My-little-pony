import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CONFIG_KEYS, TOOL_KEYS, loadConfig } from '../../../src/config.js'

const serverDir = fileURLToPath(new URL('../../../', import.meta.url))
const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8')

/** Keys assigned in server/.env.example (`NAME=...` lines). */
function envExampleKeys() {
  return [...read('../../../.env.example').matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]).sort()
}

/** Keys listed in the SDS §9.1 table (rows that start with "| `NAME`"). */
function sdsKeys() {
  const sds = read('../../../../docs/system-sds.md')
  const section = sds.slice(sds.indexOf('### 9.1'), sds.indexOf('### 9.2'))
  return [...section.matchAll(/^\| `([A-Z][A-Z0-9_]*)` \|/gm)].map((m) => m[1]).sort()
}

const VALID = {
  DATABASE_URL: 'postgresql://user:not-a-real-password@localhost:5432/tcg_event_hub',
  APP_ORIGIN: 'http://localhost:5173',
}

describe('TEST-SR4-01 (U) — configuration is complete and checked at start-up (NFR-13)', () => {
  it('.env.example, the SDS §9.1 table and config.ts name the same variables', () => {
    const expected = [...CONFIG_KEYS, ...TOOL_KEYS].sort()
    expect(expected.length).toBe(12) // GIT_SHA added in Lab 5 (#36); MEDIA_DRIVER, MEDIA_BUCKET and MEDIA_BASE_URL in S3-06 (SDS §9.4 → §9.1)
    expect(envExampleKeys()).toEqual(expected)
    expect(sdsKeys()).toEqual(expected)
  })

  it('reads a valid environment into typed values, with defaults for the optional ones', () => {
    expect(loadConfig({ ...VALID })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      DATABASE_URL: VALID.DATABASE_URL,
      APP_ORIGIN: VALID.APP_ORIGIN,
      LOG_LEVEL: 'info',
      TRUST_PROXY: 0,
      GIT_SHA: 'local',
      MEDIA_DRIVER: 'local',
      MEDIA_BASE_URL: 'http://localhost:3000/media',
    })
    expect(loadConfig({ ...VALID, PORT: '8080', NODE_ENV: 'production', TRUST_PROXY: '1' })).toMatchObject({
      PORT: 8080,
      NODE_ENV: 'production',
      TRUST_PROXY: 1,
    })
  })

  it('S3-06: the media variables default to the local driver, and the bucket is empty locally', () => {
    const config = loadConfig({ ...VALID })
    expect([config.MEDIA_DRIVER, config.MEDIA_BUCKET, config.MEDIA_BASE_URL]).toEqual(['local', undefined, 'http://localhost:3000/media'])
    expect(loadConfig({ ...VALID, MEDIA_BUCKET: '' }).MEDIA_BUCKET).toBeUndefined()
  })

  it('S3-06: the gcs driver needs a bucket, and the base URL may not end with a slash', () => {
    expect(() => loadConfig({ ...VALID, MEDIA_DRIVER: 'gcs' })).toThrow(/MEDIA_BUCKET is required when MEDIA_DRIVER is gcs/)
    expect(
      loadConfig({ ...VALID, MEDIA_DRIVER: 'gcs', MEDIA_BUCKET: 'my-bucket', MEDIA_BASE_URL: 'https://storage.googleapis.com/my-bucket' }),
    ).toMatchObject({ MEDIA_DRIVER: 'gcs', MEDIA_BUCKET: 'my-bucket', MEDIA_BASE_URL: 'https://storage.googleapis.com/my-bucket' })
    expect(() => loadConfig({ ...VALID, MEDIA_DRIVER: 'ftp' })).toThrow(/MEDIA_DRIVER/)
    expect(() => loadConfig({ ...VALID, MEDIA_BASE_URL: 'not a url' })).toThrow(/MEDIA_BASE_URL/)
    expect(() => loadConfig({ ...VALID, MEDIA_BASE_URL: 'http://localhost:3000/media/' })).toThrow(/MEDIA_BASE_URL/)
  })

  it.each(['DATABASE_URL', 'APP_ORIGIN'] as const)('throws naming %s when it is missing or empty', (key) => {
    expect(() => loadConfig({ ...VALID, [key]: undefined })).toThrow(new RegExp(`${key} is required`))
    expect(() => loadConfig({ ...VALID, [key]: '' })).toThrow(new RegExp(`${key} is required`))
  })

  it('rejects malformed values without echoing them (they may be secrets)', () => {
    const bad = () => loadConfig({ ...VALID, DATABASE_URL: 'mysql://root:hunter2-secret@db/x' })
    expect(bad).toThrow(/DATABASE_URL/)
    expect(bad).not.toThrow(/hunter2-secret/)
    expect(() => loadConfig({ ...VALID, APP_ORIGIN: 'http://localhost:5173/app' })).toThrow(/APP_ORIGIN/)
    expect(() => loadConfig({ ...VALID, PORT: 'eighty' })).toThrow(/PORT/)
  })

  it('the real server refuses to start without DATABASE_URL and says why', () => {
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      cwd: serverDir,
      env: { PATH: process.env.PATH, NODE_ENV: 'production', APP_ORIGIN: VALID.APP_ORIGIN, PORT: '0' },
      encoding: 'utf8',
      timeout: 20_000,
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toMatch(/DATABASE_URL is required/)
    expect(run.stderr).not.toMatch(/\n\s+at /) // a clear message, not a stack trace
  })
})
