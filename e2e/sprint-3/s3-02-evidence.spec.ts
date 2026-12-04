import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, type Page } from '@playwright/test'
import { EMAIL, EV, resetSeed, signIn } from '../sprint-1/helpers'

// S3-02 (Issue #98) before / after evidence for the PR. Runs on the code before S3-02 (S3_SIDE=before, S3_CODE names it)
// and on the green commit (S3_SIDE=after). Files are written only when S3_SIDE is set (AGENTS.md §5), each with a JSON
// record: ID, action, expected, actual (read from the page and the API), time, tested commit.
const SIDE = process.env.S3_SIDE === 'before' ? 'before' : 'after'
const WRITE = process.env.S3_SIDE !== undefined
const DIR = 'docs/sprints/sprint-3/evidence'
const EV10 = 10 // "Last Week's League Night": ended; Ploy checked in, Boss a no-show, Mint cancelled; capacity 8 (§0.3)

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
/** What E-20 answers for the signed-in page, status and body. */
async function e20(page: Page, eventId: number) {
  const res = await page.request.get(`/api/organizer/events/${eventId}/attendance`)
  return { status: res.status(), body: await res.text() }
}
/** The table the page draws: caption and one "label: value" per row, or null when the page has no table. */
async function tableText(page: Page) {
  if (!(await page.getByRole('table').count())) return null
  const caption = await page.locator('caption').first().innerText()
  const rows = await page.getByRole('row').evaluateAll((trs) =>
    trs.map((tr) => [...tr.children].map((c) => (c as HTMLElement).innerText.trim()).join(': ')),
  )
  return { caption, rows }
}

test.use({ viewport: { width: 1280, height: 900 } })
test.beforeEach(resetSeed)

test('S3-02-Q1 the owner opens the report of the ended EV-10 (AC-Q-01, FR-23)', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto(`/organizer/events/${EV10}/attendance`)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-02-Q1')
  record(
    'S3-02-Q1',
    "Quantum Cards opens /organizer/events/EV-10/attendance (Last Week's League Night, capacity 8)",
    'A table "Attendance for Last Week\'s League Night": Capacity 8, Registered 2, Cancelled by players 1, Checked in 1, No-shows 1, Attendance rate 50%, Seats filled 25%; E-20 answers 200 ENDED with the same numbers',
    { table: await tableText(page), e20: await e20(page, EV10), notFoundPage: await page.getByTestId('not-found-page').count() },
    file,
  )
})

test('S3-02-Q2 before the end the no-show rows say so (AC-Q-02, BR-20)', async ({ page }) => {
  await signIn(page, EMAIL.dragon)
  await page.goto(`/organizer/events/${EV[4]}/attendance`)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-02-Q2')
  record(
    'S3-02-Q2',
    "Dragon's Den opens the report of EV-4 (Live Now Casual), which started an hour before the seed and has not ended",
    'No-shows and Attendance rate read "After the event ends"; E-20 answers 200 IN_PROGRESS with noShow null and attendanceRate null',
    { table: await tableText(page), e20: await e20(page, EV[4]), notFoundPage: await page.getByTestId('not-found-page').count() },
    file,
  )
})

test("S3-02-Q4 another organizer, a participant and a visitor ask for Quantum Cards' EV-10 report (AC-Q-04, BR-14)", async ({ page, browser }) => {
  await signIn(page, EMAIL.dragon)
  const byOther = await e20(page, EV10)
  const missing = await e20(page, 999999)
  await page.goto(`/organizer/events/${EV10}/attendance`)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-02-Q4')

  const player = await browser.newPage()
  await signIn(player, EMAIL.mint)
  const byPlayer = await e20(player, EV10)
  await player.close()

  const visitor = await browser.newPage()
  await visitor.goto('/')
  const byVisitor = await e20(visitor, EV10)
  await visitor.close()

  record(
    'S3-02-Q4',
    "Dragon's Den (not the owner), Mint and a visitor call E-20 on EV-10; Dragon's Den also opens the page",
    "Dragon's Den: 404 byte-identical to id 999999 and the not-found page; Mint: 403; the visitor: 401",
    {
      anotherOrganizer: byOther,
      missingId: missing,
      identicalTo999999: byOther.body === missing.body,
      participant: byPlayer,
      visitor: byVisitor,
      notFoundPage: await page.getByTestId('not-found-page').count(),
    },
    file,
  )
})
