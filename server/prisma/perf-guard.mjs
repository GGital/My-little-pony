// Safety guard shared by prisma/seed-perf.ts and scripts/perf.mjs: the perf database must be a different database
// (host, port, database name or schema) from DATABASE_URL and DATABASE_URL_TEST, and "perf" must be part of its
// database name or schema, never of the user name, the password or another parameter.
function identity(raw, label) {
  let u
  try {
    u = new URL(raw)
  } catch {
    throw new Error(`${label} is not a valid URL`)
  }
  const host = u.hostname.toLowerCase()
  const port = u.port || '5432'
  const database = decodeURIComponent(u.pathname.replace(/^\//, ''))
  // Prisma uses the LAST schema value, so a repeated parameter could hide the real schema from this guard.
  if (u.searchParams.getAll('schema').length > 1) throw new Error(`${label} must not repeat the schema parameter`)
  const schema = u.searchParams.get('schema') ?? 'public'
  return { host, port, database, schema }
}

const same = (a, b) => a.host === b.host && a.port === b.port && a.database === b.database && a.schema === b.schema

export function assertPerfDatabase(env = process.env) {
  const raw = env.DATABASE_URL_PERF
  if (!raw) throw new Error('DATABASE_URL_PERF is not set (see server/.env.example)')
  const perf = identity(raw, 'DATABASE_URL_PERF')
  for (const name of ['DATABASE_URL', 'DATABASE_URL_TEST']) {
    if (env[name] && same(perf, identity(env[name], name))) {
      throw new Error(`DATABASE_URL_PERF must not point at the same database and schema as ${name}`)
    }
  }
  if (!/perf/i.test(perf.database) && !/perf/i.test(perf.schema)) {
    throw new Error('DATABASE_URL_PERF must name a perf database or schema (for example schema=tcg_perf)')
  }
  return raw
}
