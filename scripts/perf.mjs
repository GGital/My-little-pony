// TEST-SR6-01 and TEST-SR6-02 (M): SR-06 performance run (NFR-12). Run from the repository root.
//   node scripts/perf.mjs events report   → E-04 (no query), E-04 (filtered, page 3) and E-20
//   node scripts/perf.mjs summary         → E-21 for a 366-day range as the busiest organizer, plus the query plans
// Needs the perf database (`npm --prefix server run seed:perf`) and DATABASE_URL_PERF in server/.env. It starts the
// server with NODE_ENV=production on that database, signs in as the busiest organizer, runs autocannon (30 s,
// 10 connections per endpoint; PERF_DURATION overrides the seconds for a quick trial), asserts p95 < 500 ms and
// appends the result to docs/sprints/sprint-3/evidence/perf-<commit>.txt. The file names the commit and the machine.
// Exit code 1 when any check fails. It prints no secret: the password is read from the environment, never written.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import autocannon from 'autocannon'
import { assertPerfDatabase } from '../server/prisma/perf-guard.mjs'

const P95_LIMIT_MS = 500
const DURATION_S = Number(process.env.PERF_DURATION ?? 30)
const CONNECTIONS = 10
const PORT = 3199
const BASE = `http://localhost:${PORT}`
const ORIGIN = 'http://localhost:5173'

const readEnv = (file) =>
  existsSync(file)
    ? Object.fromEntries(
        readFileSync(file, 'utf8')
          .split(/\r?\n/)
          .map((l) => l.match(/^\s*([A-Z_0-9]+)\s*=\s*"?([^"]*)"?\s*$/))
          .filter(Boolean)
          .map((m) => [m[1], m[2]]),
      )
    : {}
const env = { ...readEnv('server/.env'), ...process.env }

const modes = process.argv.slice(2)
const wantEvents = modes.includes('events')
const wantReport = modes.includes('report')
const wantSummary = modes.includes('summary')
if (!wantEvents && !wantReport && !wantSummary) {
  console.error('usage: node scripts/perf.mjs events report | summary')
  process.exit(2)
}

const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
const evidenceDir = 'docs/sprints/sprint-3/evidence'
const evidenceFile = `${evidenceDir}/perf-${commit}.txt`
const lines = []
const log = (line) => {
  console.log(line)
  lines.push(line)
}
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

/** The busiest organizer and the largest event, found with plain SQL on the perf database. */
async function pickTargets() {
  const { PrismaClient } = await import('../server/node_modules/@prisma/client/index.js')
  const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL_PERF } } })
  try {
    const [organizer] = await db.$queryRaw`
      SELECT u.email, COUNT(e.id)::int AS events FROM "User" u JOIN "Event" e ON e."organizerId" = u.id
      WHERE u.role = 'ORGANIZER' GROUP BY u.email ORDER BY events DESC, u.email LIMIT 1`
    const [event] = await db.$queryRaw`
      SELECT e.id FROM "Event" e JOIN "Registration" r ON r."eventId" = e.id
      GROUP BY e.id ORDER BY COUNT(r.id) DESC, e.id LIMIT 1`
    const [counts] = await db.$queryRaw`
      SELECT (SELECT COUNT(*) FROM "Event")::int AS events, (SELECT COUNT(*) FROM "Registration")::int AS registrations`
    return { email: organizer?.email, eventId: event?.id, counts }
  } catch {
    return {}
  } finally {
    await db.$disconnect()
  }
}

/**
 * Query plans (AC-SR6-02): EXPLAIN (ANALYZE, BUFFERS) of the SQL behind E-04 (server/src/domain/events.read.ts, the
 * filtered request, page 3) and E-21 (server/src/domain/summary.ts, a 366-day range for the busiest organizer).
 * Prisma builds the real SQL from the same filters; the statements below are written out so the plan can be read.
 */
async function explainPlans(email) {
  const { PrismaClient } = await import('../server/node_modules/@prisma/client/index.js')
  const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL_PERF } } })
  const plan = async (title, sql, ...params) => {
    const rows = await db.$queryRawUnsafe(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, ...params)
    const text = rows.map((r) => r['QUERY PLAN']).join('\n')
    return { title, text, indexScan: /Index (Only )?Scan|Bitmap Index Scan/.test(text) && /Event_status_startAt_idx/.test(text) }
  }
  try {
    const now = new Date()
    const to = new Date(now.getTime() + 86400_000)
    const from = new Date(now.getTime() - 366 * 86400_000)
    const [organizer] = await db.$queryRawUnsafe('SELECT id FROM "User" WHERE email = $1', email ?? '')
    return [
      await plan(
        'E-04 filtered, page 3: the page of events',
        `SELECT e.* FROM "Event" e
         WHERE e."status" = 'PUBLISHED' AND e."startAt" >= $1 AND e."game" = 'MAGIC'
           AND e."id" = ANY(SELECT "id" FROM "Event" WHERE "title" ILIKE '%store%' OR "venueName" ILIKE '%store%' OR "city" ILIKE '%store%')
           AND e."id" <> ALL(SELECT e2."id" FROM "Event" e2 WHERE e2."capacity" <= (SELECT count(*) FROM "Registration" r WHERE r."eventId" = e2."id" AND r."status" IN ('REGISTERED', 'CHECKED_IN')))
         ORDER BY e."startAt" ASC, e."id" ASC LIMIT 20 OFFSET 40`,
        now,
      ),
      await plan(
        'E-21 summary: the events of the busiest organizer',
        `SELECT "id", "title", "startAt", "endAt", "status", "capacity" FROM "Event"
         WHERE "organizerId" = $1 AND "status" IN ('PUBLISHED', 'CANCELLED') AND "startAt" >= $2 AND "startAt" < $3`,
        organizer?.id ?? 0,
        from,
        to,
      ),
      await plan(
        'E-21 summary: the counts for those events',
        `SELECT latest."eventId", count(*) FILTER (WHERE latest."status" = 'CHECKED_IN')::int AS "checkedIn",
                count(*) FILTER (WHERE latest."status" = 'REGISTERED')::int AS "registered"
         FROM (SELECT DISTINCT ON ("eventId", "participantId") "eventId", "status" FROM "Registration"
               WHERE "eventId" = ANY(SELECT "id" FROM "Event" WHERE "organizerId" = $1 AND "status" = 'PUBLISHED' AND "startAt" >= $2 AND "startAt" < $3)
               ORDER BY "eventId", "participantId", "createdAt" DESC, "id" DESC) latest
         GROUP BY latest."eventId"`,
        organizer?.id ?? 0,
        from,
        to,
      ),
    ]
  } catch (e) {
    return [{ title: 'EXPLAIN failed', text: String(e.message ?? e).split('\n')[0], indexScan: false }]
  } finally {
    await db.$disconnect()
  }
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return true
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

async function signIn(email) {
  if (!email) return null
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email, password: env.SEED_PASSWORD }),
  })
  if (!res.ok) return null
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
}

async function load(name, path, cookie) {
  // autocannon's summary has no p95, so every response time is collected and the percentiles are exact.
  const times = []
  const run = autocannon({
    url: `${BASE}${path}`,
    connections: CONNECTIONS,
    duration: DURATION_S,
    headers: cookie ? { cookie } : {},
  })
  run.on('response', (_client, _status, _bytes, ms) => times.push(ms))
  const r = await run
  times.sort((x, y) => x - y)
  const pct = (q) => (times.length ? times[Math.min(times.length - 1, Math.ceil(q * times.length) - 1)] : Infinity)
  const p95 = pct(0.95)
  log(`${name}  GET ${path}`)
  log(`  requests ${r.requests.total}, 2xx ${r['2xx']}, non-2xx ${r.non2xx}, errors ${r.errors}`)
  log(`  latency ms: p50 ${pct(0.5)}, p95 ${p95}, p99 ${pct(0.99)}`)
  check(`${name}: every response is 2xx`, r.requests.total > 0 && r.non2xx === 0 && r.errors === 0)
  check(`${name}: p95 < ${P95_LIMIT_MS} ms`, p95 < P95_LIMIT_MS, `p95 ${p95} ms`)
}

try {
  assertPerfDatabase(env)
} catch (e) {
  console.error(e.message)
  process.exit(1)
}

log(`SR-06 performance run · commit ${commit} · ${new Date().toISOString()}`)
log(`machine: ${os.cpus()[0]?.model.trim()} · ${os.cpus().length} cores · ${Math.round(os.totalmem() / 2 ** 30)} GB · ${os.platform()} ${os.release()} · node ${process.version}`)
log(`run: NODE_ENV=production, ${DURATION_S} s, ${CONNECTIONS} connections per endpoint`)

const { email, eventId, counts } = await pickTargets()
check('the perf database holds at least 500 events and 5,000 registrations (NFR-12)', (counts?.events ?? 0) >= 500 && (counts?.registrations ?? 0) >= 5000, `${counts?.events ?? 0} events, ${counts?.registrations ?? 0} registrations`)
const server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: 'server',
  stdio: 'ignore',
  env: { ...process.env, ...env, NODE_ENV: 'production', PORT: String(PORT), APP_ORIGIN: ORIGIN, DATABASE_URL: env.DATABASE_URL_PERF, LOG_LEVEL: 'silent' },
})
try {
  const up = await waitForServer()
  check('production server starts on the perf database', up)
  const cookie = up ? await signIn(email) : null
  check('the busiest organizer signs in', Boolean(cookie), email ? '' : 'no organizer in the perf database')

  if (up && wantEvents) {
    await load('E-04 no query', '/api/events', null)
    const filtered = '/api/events?q=store&game=MAGIC&seatsAvailable=true&page=3'
    const page = await fetch(`${BASE}${filtered}`).then((r) => r.json()).catch(() => ({}))
    check('E-04 filtered page 3 returns 20 items (not an empty page)', page.items?.length === 20, `${page.items?.length ?? 'no'} items`)
    await load('E-04 filtered', filtered, null)
  }
  if (up && wantReport) {
    if (eventId && cookie) await load('E-20 attendance', `/api/organizer/events/${eventId}/attendance`, cookie)
    else check('E-20 attendance: an event with registrations exists', false)
  }
  if (up && wantSummary) {
    const to = new Date().toISOString().slice(0, 10)
    const from = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10)
    if (cookie) await load('E-21 summary (366 days)', `/api/organizer/summary?from=${from}&to=${to}`, cookie)
    else check('E-21 summary: signed in', false)
    const plans = await explainPlans(email)
    for (const p of plans) log(`
Plan: ${p.title}
${p.text}`)
    check('EXPLAIN ANALYZE plans recorded for E-04 and E-21', plans.length >= 3 && plans.every((p) => /Execution Time/.test(p.text)), `${plans.length} plans`)
    // AC-SR6-02: the plans use the (status, startAt) index, or a new index that the migration and SDS §4.1 record.
    const e04 = plans[0]
    check('the E-04 plan uses Event_status_startAt_idx', Boolean(e04?.indexScan), e04?.indexScan ? 'Event_status_startAt_idx' : 'see the plan')
  }
} finally {
  server.kill()
}

const failed = results.filter((ok) => !ok).length
log(`${results.length - failed} / ${results.length} checks passed`)
mkdirSync(evidenceDir, { recursive: true })
appendFileSync(evidenceFile, `${lines.join('\n')}\n\n`)
process.exit(failed ? 1 : 0)
