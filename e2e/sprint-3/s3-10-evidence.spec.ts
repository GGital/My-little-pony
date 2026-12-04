import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, type Page } from '@playwright/test'
import { EMAIL, EV, resetSeed, signIn } from '../sprint-1/helpers'

// S3-10 (Issue #102) before / after evidence for the PR. Runs on the code before S3-10 (S3_SIDE=before, S3_CODE names it)
// and on the green commit (S3_SIDE=after). Files are written only when S3_SIDE is set (AGENTS.md §5), each with a JSON
// record: ID, action, expected, actual (read from the page and the API), time, tested commit.
const SIDE = process.env.S3_SIDE === 'before' ? 'before' : 'after'
const WRITE = process.env.S3_SIDE !== undefined
const DIR = 'docs/sprints/sprint-3/evidence'
const EV11 = 11 // "Swiss Demo Cup": Dragon's Den, in progress, Mint, Ploy, Boss and Nok checked in, NOT_STARTED (§0.3)

function commit(): string {
  if (process.env.S3_CODE) return process.env.S3_CODE
  const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  const dirty = execSync('git status --porcelain -- server client e2e', { encoding: 'utf8' }).trim() !== ''
  return dirty ? `${sha} + uncommitted changes` : sha
}
function record(id: string, action: string, expected: string, actual: unknown, screenshot: string) {
  if (!WRITE) return
  mkdirSync(DIR, { recursive: true })
  const body = { id, side: SIDE, action, expected, actual, time: new Date().toISOString(), commit: commit(), screenshot }
  writeFileSync(`${DIR}/${id}-${SIDE}.json`, JSON.stringify(body, null, 2) + '\n')
}
async function shot(page: Page, id: string) {
  const file = `${id}-${SIDE}.png`
  if (WRITE) await page.screenshot({ path: `${DIR}/${file}`, fullPage: true })
  return file
}
/** A call the signed-in page's session makes; POSTs carry the page's own Origin, or `origin` when a test wants another. */
async function call(page: Page, method: 'GET' | 'POST', path: string, body?: unknown, origin?: string) {
  const headers: Record<string, string> = {}
  if (method === 'POST') headers.Origin = origin ?? new URL(page.url()).origin
  const res = await page.request.fetch(path, { method, headers, ...(method === 'POST' ? { data: body ?? {} } : {}) })
  return { status: res.status(), body: await res.text() }
}
/** The tables the page draws: each caption with its rows as "cell: cell". */
async function tablesText(page: Page) {
  const tables = page.getByRole('table')
  if (!(await tables.count())) return null
  return tables.evaluateAll((all) =>
    all.map((t) => ({
      caption: t.querySelector('caption')?.textContent?.trim() ?? null,
      rows: [...t.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c as HTMLElement).innerText.trim()).join(': ')),
    })),
  )
}

test.use({ viewport: { width: 1280, height: 900 } })
test.beforeEach(resetSeed)

test('S3-10-W1 Dragon\'s Den starts the Swiss Demo Cup from its four checked-in players (AC-W-01, FR-32)', async ({ page }) => {
  await signIn(page, EMAIL.dragon)
  await page.goto(`/organizer/events/${EV11}/tournament`)
  await page.waitForLoadState('networkidle')
  const startScreen = await tablesText(page)
  const startButton = page.getByRole('button', { name: 'START TOURNAMENT' })
  const canStart = (await startButton.count()) > 0
  if (canStart) await startButton.click()
  await page.getByRole('table', { name: 'Round 1 pairings' }).waitFor({ timeout: 5000 }).catch(() => undefined)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-10-W1')
  record(
    'S3-10-W1',
    "Dragon's Den opens /organizer/events/EV-11/tournament (Swiss Demo Cup, 4 checked in) and presses START TOURNAMENT",
    'The start screen lists Mint, Ploy, Boss, Nok and 2 rounds; after START a table "Round 1 pairings" has 2 tables, Table first, no bye; a "Standings" table lists the four players with 0 points; E-31 answers RUNNING with the same tables',
    {
      startScreen,
      startButtonShown: canStart,
      afterStart: await tablesText(page),
      e31: await call(page, 'GET', `/api/organizer/events/${EV11}/tournament`),
      notFoundPage: await page.getByTestId('not-found-page').count(),
    },
    file,
  )
})

test('S3-10-W2 E-26 refuses a CASUAL event, a tournament that has not started, and rounds out of range (AC-W-02, BR-21)', async ({ page }) => {
  await signIn(page, EMAIL.dragon)
  await page.goto('/organizer')
  const casual = await call(page, 'POST', `/api/organizer/events/${EV[4]}/tournament/start`) // EV-4 "Live Now Casual": CASUAL, Dragon's Den
  const early = await call(page, 'POST', `/api/organizer/events/${EV[3]}/tournament/start`) // EV-3 "Store Championship Qualifier": in 4 days
  const tooMany = await call(page, 'POST', `/api/organizer/events/${EV11}/tournament/start`, { rounds: 3 }) // 4 players: the most is 2
  const zero = await call(page, 'POST', `/api/organizer/events/${EV11}/tournament/start`, { rounds: 0 })
  const badBody = await call(page, 'POST', `/api/organizer/events/${EV11}/tournament/start`, { rounds: '2' })
  await page.goto(`/organizer/events/${EV11}/tournament`)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-10-W2')
  record(
    'S3-10-W2',
    "Dragon's Den calls E-26 on EV-4 (CASUAL), on EV-3 (starts in 4 days), on EV-11 with rounds 3, 0 and \"2\"",
    '409 NOT_A_TOURNAMENT; 409 EVENT_NOT_IN_PROGRESS; 422 ROUNDS_OUT_OF_RANGE naming rounds (twice); 400 VALIDATION_FAILED; EV-11 is still NOT_STARTED afterwards (the start screen shows)',
    {
      casual,
      notStarted: early,
      threeRounds: tooMany,
      zeroRounds: zero,
      textRounds: badBody,
      startScreenAfter: await tablesText(page),
    },
    file,
  )
})

test("S3-10-W5 another organizer, a participant, a visitor and a foreign Origin try Dragon's Den's tournament (AC-W-05, BR-14)", async ({ page, browser }) => {
  const read = `/api/organizer/events/${EV11}/tournament`
  await signIn(page, EMAIL.quantum)
  const byOther = await call(page, 'GET', read)
  const missing = await call(page, 'GET', '/api/organizer/events/999999/tournament')
  await page.goto(`/organizer/events/${EV11}/tournament`)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-10-W5')
  const notFoundPage = await page.getByTestId('not-found-page').count()

  const player = await browser.newPage()
  await signIn(player, EMAIL.mint)
  const byPlayer = await call(player, 'GET', read)
  await player.close()

  const visitor = await browser.newPage()
  await visitor.goto('/')
  const byVisitor = await call(visitor, 'GET', read)
  await visitor.close()

  const owner = await browser.newPage()
  await signIn(owner, EMAIL.dragon)
  await owner.goto('/organizer')
  const foreignOrigin = await call(owner, 'POST', `${read}/start`, {}, 'https://evil.example')
  const after = await call(owner, 'GET', read)
  await owner.close()

  record(
    'S3-10-W5',
    "Quantum Cards, Mint and a visitor call E-31 on EV-11; Quantum Cards also opens the page; Dragon's Den starts it with a foreign Origin",
    "Quantum Cards: 404 byte-identical to id 999999, and the not-found page; Mint: 403; the visitor: 401; the foreign Origin: 403 and the tournament is still NOT_STARTED",
    {
      anotherOrganizer: byOther,
      missingId: missing,
      identicalTo999999: byOther.body === missing.body,
      participant: byPlayer,
      visitor: byVisitor,
      foreignOrigin,
      stillNotStarted: after.body.includes('"status":"NOT_STARTED"'),
      notFoundPage,
    },
    file,
  )
})
