import { describe, expect, it } from 'vitest'
import { assertPerfDatabase } from '../../../prisma/perf-guard.mjs'

// SR-06 safety guard (review of PR #133): "perf" must be in the database name or schema, not anywhere in the URL.
const DEV = 'postgresql://app:secret@localhost:5432/tcg?schema=public'
const TEST = 'postgresql://app:secret@localhost:5432/tcg_test?schema=public'
const env = (perf: string) => ({ DATABASE_URL: DEV, DATABASE_URL_TEST: TEST, DATABASE_URL_PERF: perf }) as NodeJS.ProcessEnv

describe('assertPerfDatabase', () => {
  it('accepts a perf schema or a perf database name', () => {
    expect(assertPerfDatabase(env('postgresql://app:secret@localhost:5432/tcg?schema=tcg_perf'))).toContain('tcg_perf')
    expect(assertPerfDatabase(env('postgresql://app:secret@localhost:5432/tcg_perf'))).toContain('tcg_perf')
  })
  it('rejects "perf" in the user name, the password or another parameter', () => {
    expect(() => assertPerfDatabase(env('postgresql://perfuser:secret@localhost:5432/tcg_other?schema=public'))).toThrow(/name a perf/)
    expect(() => assertPerfDatabase(env('postgresql://app:perfpass@localhost:5432/tcg_other?schema=public'))).toThrow(/name a perf/)
    expect(() => assertPerfDatabase(env(`postgresql://app:secret@localhost:5432/tcg_other?application_name=perf`))).toThrow(/name a perf/)
  })
  it('rejects a repeated schema parameter (Prisma uses the last one)', () => {
    expect(() => assertPerfDatabase(env('postgresql://app:secret@localhost:5432/tcg?schema=perf&schema=public'))).toThrow(/repeat the schema/)
    expect(() => assertPerfDatabase({ ...env('postgresql://app:secret@localhost:5432/tcg?schema=tcg_perf'), DATABASE_URL: `${DEV}&schema=other` })).toThrow(/repeat the schema/)
  })
  it('rejects the same database written differently', () => {
    expect(() => assertPerfDatabase(env('postgresql://app:secret@LOCALHOST:5432/tcg?schema=public'))).toThrow(/same database/)
    expect(() => assertPerfDatabase({ DATABASE_URL: 'postgresql://a@h/perf', DATABASE_URL_PERF: 'postgresql://b@H:5432/perf?schema=public' } as NodeJS.ProcessEnv)).toThrow(/same database/)
  })
  it('rejects a missing or malformed URL', () => {
    expect(() => assertPerfDatabase({} as NodeJS.ProcessEnv)).toThrow(/not set/)
    expect(() => assertPerfDatabase(env('not a url'))).toThrow(/valid URL/)
  })
})

