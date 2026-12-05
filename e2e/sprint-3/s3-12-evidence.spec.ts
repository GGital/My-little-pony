import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, type Page } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'

// S3-12 (Feature-Y) before / after evidence for the PR. Runs on the code before S3-12 (S3_SIDE=before, S3_CODE names it)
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
/** Where the page puts a label and its value (rowheader and cell of each Summary figure), in px, or null when there is no such table. */
async function figureBoxes(page: Page) {
  const table = page.getByRole('table', { name: /^Summary from / })
  if (!(await table.count())) return null
  return table.getByRole('row').evaluateAll((rows) =>
    rows.map((r) => {
      const [label, value] = [...r.children].map((c) => {
        const b = c.getBoundingClientRect()
        return { text: (c as HTMLElement).innerText.trim(), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }
      })
      return { label: label!.text, value: value!.text, labelRight: label!.x + label!.w, valueLeft: value!.x, horizontalGap: value!.x - (label!.x + label!.w), verticalOffset: value!.y - label!.y }
    }),
  )
}

test.beforeEach(resetSeed)

test('S3-12-Y1 the Dashboard of Quantum Cards: filters, count and statuses (AC-Y-01, AC-Y-03)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer')
  await page.waitForLoadState('networkidle')
  const e07 = await (await page.request.get('/api/organizer/events')).json()
  const file = await shot(page, 'S3-12-Y1')
  record(
    'S3-12-Y1',
    'Quantum Cards opens /organizer on a fresh seed',
    'After: a "Filter your events" form (Search, Status, Game, Event type, From, To, presets, Sort by) and "Showing N of N events"; E-07 items carry phase (EV-10 ENDED, the rest UPCOMING or DRAFT). Before: no form, no count, no phase',
    {
      filterForm: await page.getByRole('search', { name: 'Filter your events' }).count(),
      count: await page.getByTestId('result-count').textContent({ timeout: 500 }).catch(() => null),
      cards: await page.getByRole('heading', { level: 3 }).allInnerTexts(),
      e07Phases: e07.items.map((i: { id: number; title: string; status: string; phase?: string }) => ({ id: i.id, title: i.title, status: i.status, phase: i.phase ?? null })),
    },
    file,
  )
})

test('S3-12-Y2 Status Ended and the This month preset narrow the list, with a chip and a count (AC-Y-02, AC-Y-03)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer')
  await page.waitForLoadState('networkidle')
  const filters = page.getByRole('search', { name: 'Filter your events' })
  const has = (await filters.count()) > 0
  if (has) {
    await filters.getByLabel('Status').selectOption('ENDED')
    await filters.getByRole('button', { name: 'Past' }).click()
  }
  const file = await shot(page, 'S3-12-Y2')
  record(
    'S3-12-Y2',
    'Quantum Cards chooses Status: Ended and the Past preset',
    'After: only "Last Week\'s League Night" remains, "Showing 1 of N events", chips "Status: Ended" and "To: <yesterday>", URL ?status=ENDED&to=…. Before: the controls do not exist, so every event stays listed',
    {
      controls: has,
      count: await page.getByTestId('result-count').textContent({ timeout: 500 }).catch(() => null),
      cards: await page.getByRole('heading', { level: 3 }).allInnerTexts(),
      chips: await page.getByLabel('Active filters').innerText({ timeout: 500 }).catch(() => null),
      url: page.url(),
    },
    file,
  )
})

test('S3-12-Y3 nothing matches: a clear message and a way back (AC-Y-03)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer?status=IN_PROGRESS')
  await page.waitForLoadState('networkidle')
  const file = await shot(page, 'S3-12-Y3')
  record(
    'S3-12-Y3',
    'Quantum Cards (no event in progress) opens /organizer?status=IN_PROGRESS at 390 px',
    'After: "No events match these filters" with Clear filters, form and count still shown. Before: the parameter is ignored and every event is listed',
    {
      emptyHeading: await page.getByRole('heading', { name: 'No events match these filters' }).count(),
      clearFilters: await page.getByRole('button', { name: 'Clear filters' }).count(),
      cards: await page.getByRole('heading', { level: 3 }).allInnerTexts(),
    },
    file,
  )
})

for (const width of [390, 1440]) {
  test(`S3-12-Y4-${width} the Summary figures at ${width} px: where each value sits against its label (AC-Y-04)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary')
    await page.getByRole('table', { name: /^Summary from / }).waitFor()
    const file = await shot(page, `S3-12-Y4-${width}`)
    const pageScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    record(
      `S3-12-Y4-${width}`,
      `Quantum Cards opens /organizer/summary at ${width} px`,
      'After: each value is in the same tile, under its label (verticalOffset > 0, horizontalGap < 0, same column); 2 tiles a row at 390 px. Before: label in one column, value in another (horizontalGap large and positive), same row',
      { figures: await figureBoxes(page), noPageScroll: pageScroll },
      file,
    )
  })
}

test('S3-12-Y5-768 the Dashboard at 768 px with a game and the This month preset (AC-Y-02, AC-Y-05)', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer')
  await page.waitForLoadState('networkidle')
  const filters = page.getByRole('search', { name: 'Filter your events' })
  const has = (await filters.count()) > 0
  if (has) {
    await filters.getByLabel('Game').selectOption('MAGIC')
    await filters.getByRole('button', { name: 'Next 30 days' }).click()
  }
  const file = await shot(page, 'S3-12-Y5-768')
  record(
    'S3-12-Y5-768',
    'Quantum Cards chooses Game: Magic and the Next 30 days preset at 768 px',
    'After: the form wraps to rows, only upcoming Magic events from the seed remain with a chip for each filter, no page scroll. Before: no form, every event listed',
    {
      controls: has,
      count: await page.getByTestId('result-count').textContent({ timeout: 500 }).catch(() => null),
      cards: await page.getByRole('heading', { level: 3 }).allInnerTexts(),
      noPageScroll: await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    },
    file,
  )
})
