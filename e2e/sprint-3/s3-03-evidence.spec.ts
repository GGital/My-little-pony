import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, type Page } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'

// S3-03 (Issue #100) before / after evidence for the PR. Runs on the code before S3-03 (S3_SIDE=before, S3_CODE names it)
// and on the green commit (S3_SIDE=after). Files are written only when S3_SIDE is set (AGENTS.md §5), each with a JSON
// record: ID, action, expected, actual (read from the page and the API), time, tested commit.
const SIDE = process.env.S3_SIDE === 'before' ? 'before' : 'after'
const WRITE = process.env.S3_SIDE !== undefined
const DIR = 'docs/sprints/sprint-3/evidence'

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
/** The Bangkok date `offset` days from today, as YYYY-MM-DD: the seed is relative to its run time, so a fixed range would age. */
const bangkokDay = (offset: number) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)
/** What E-21 answers for the signed-in page: status and body. */
async function e21(page: Page, query: string) {
  const res = await page.request.get(`/api/organizer/summary${query}`)
  return { status: res.status(), body: await res.text() }
}
/** The tables the page draws: each caption with its rows as "label: value" (or the header cells), or null when there are none. */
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

test('S3-03-R1 the owner opens the summary on its default range (AC-R-01, AC-R-05, FR-24)', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/summary')
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-03-R1')
  const from = await page.getByLabel('From').inputValue({ timeout: 1000 }).catch(() => null)
  const to = await page.getByLabel('To').inputValue({ timeout: 1000 }).catch(() => null)
  record(
    'S3-03-R1',
    'Quantum Cards opens /organizer/summary: the default range is the last 30 days up to today (Bangkok), where only EV-10 (Last Week\'s League Night) has started',
    'From and To are 30 days up to today; "Summary from … to …": Events 1, Cancelled 0, Registrations 2, Check-ins 1, Average seats filled 25%, Attendance rate 50%; one event row, linked to its report; E-21 answers 200 with the same numbers',
    {
      from,
      to,
      tables: await tablesText(page),
      e21: from && to ? await e21(page, `?from=${from}&to=${to}`) : await e21(page, ''),
      eventLinks: await page.getByRole('link', { name: "Last Week's League Night" }).count(),
    },
    file,
  )
})

test('S3-03-R3 a range over a year, a start after the end, and an empty range (AC-R-03, D-30)', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  const bad = {
    fromAfterTo: await e21(page, '?from=2026-11-30&to=2026-11-01'),
    over367Days: await e21(page, '?from=2026-01-01&to=2027-01-02'),
    notARealDate: await e21(page, '?from=2026-02-30&to=2026-03-31'),
    noTo: await e21(page, '?from=2026-11-01'),
    unknownKey: await e21(page, '?from=2026-11-01&to=2026-11-30&organizerId=2'),
    emptyRange: await e21(page, '?from=2020-01-01&to=2020-01-31'),
  }
  await page.goto('/organizer/summary?from=2020-01-01&to=2025-01-01')
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-03-R3')
  const errors = await page.getByRole('alert').allInnerTexts()
  record(
    'S3-03-R3',
    'Quantum Cards asks E-21 for the five bad queries and an empty range, and opens the page on a range of more than a year',
    'Five 400s that name from, to or organizerId ("The end date must be on or after the start date.", "Choose at most one year.", …); the empty range is 200 with zero counts and both rates null; the page shows "Choose at most one year." under To and no table',
    { queries: bad, pageErrors: errors, tableCount: await page.getByRole('table').count() },
    file,
  )
})

test("S3-03-R4 a participant and a visitor ask E-21, and another organizer's range holds none of Quantum Cards' events (AC-R-04, BR-14)", async ({ page, browser }) => {
  await signIn(page, EMAIL.dragon)
  const range = `?from=${bangkokDay(-30)}&to=${bangkokDay(30)}`
  const dragon = await e21(page, range)
  await page.goto(`/organizer/summary${range}`)
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-03-R4')

  const player = await browser.newPage()
  await signIn(player, EMAIL.mint)
  const byPlayer = await e21(player, range)
  await player.close()

  const visitor = await browser.newPage()
  await visitor.goto('/')
  const byVisitor = await e21(visitor, range)
  await visitor.close()

  record(
    'S3-03-R4',
    "Mint (a player) and a visitor call E-21; Dragon's Den calls it and opens the page over the 30 days before and after today, which holds every seed event",
    "Mint: 403; the visitor: 401; Dragon's Den's 200 lists only its own events (EV-3, EV-4, EV-5, EV-8 cancelled) and none of Quantum Cards' (no EV-1, EV-2, EV-6, EV-9, EV-10)",
    { participant: byPlayer, visitor: byVisitor, dragonDen: dragon, dragonTables: await tablesText(page) },
    file,
  )
})
