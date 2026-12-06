import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'

// S3-12 Feature-Y (Sprint 3 contracts §8a). TEST-Y-04 (E2E): the Summary figures sit next to their labels. TEST-Y-05
// (E2E): the Dashboard filters and the Summary pass axe, are reached in reading order by Tab, and fit three widths.
// On a fresh seed Quantum Cards owns EV-1, EV-2, EV-6, EV-9 (upcoming or draft) and EV-10 (ended, §0.3); Dragon's Den
// owns EV-4 (in progress) and EV-11.
const WIDTHS = [390, 768, 1440] as const
const FIGURES = ['Events', 'Cancelled', 'Registrations', 'Check-ins', 'Average seats filled', 'Attendance rate']

const noPageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.describe('TEST-Y-04 (E2E) — each Summary figure sits under its label', () => {
  test.beforeAll(resetSeed)

  for (const width of WIDTHS) {
    test(`at ${width} px every value is in its label's tile, within 40 px under it`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await signIn(page, EMAIL.quantum)
      await page.goto('/organizer/summary')
      const table = page.getByRole('table', { name: /^Summary from / })
      await expect(table).toBeVisible()

      const tops = new Set<number>()
      for (const label of FIGURES) {
        const row = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) })
        const th = (await row.getByRole('rowheader').boundingBox())!
        const td = (await row.getByRole('cell').boundingBox())!
        expect(td.y, `${label}: value is under the label`).toBeGreaterThanOrEqual(th.y + th.height - 1)
        expect(td.y - (th.y + th.height), `${label}: gap between label and value`).toBeLessThanOrEqual(40)
        expect(Math.abs(td.x - th.x), `${label}: same column`).toBeLessThanOrEqual(16)
        tops.add(Math.round(th.y))
      }
      if (width === 390) expect(tops.size, 'two tiles a row at 390 px').toBe(3)
      expect(await noPageScroll(page)).toBe(true)

      const events = await page.getByRole('table', { name: 'Events in this range' }).boundingBox()
      expect(events!.width, 'the per-event table is not stretched').toBeLessThanOrEqual(900)
    })
  }
})

test.describe('TEST-Y-05 (E2E) — the Dashboard filters and the Summary pass axe, are keyboard-reachable and fit every width', () => {
  test.beforeAll(resetSeed)

  const serious = async (page: Page) => {
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  }

  test('the Dashboard filters an ended event with Status, shows the count and a chip, and axe finds 0 serious issues with a filter on', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer')
    const filters = page.getByRole('search', { name: 'Filter your events' })
    await expect(filters).toBeVisible()
    await expect(page.getByTestId('result-count')).toHaveText(/^Showing (\d+) of \1 events$/)

    await filters.getByLabel('Status').selectOption('ENDED')
    await expect(page.getByTestId('result-count')).toHaveText(/^Showing 1 of \d+ events$/)
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(["Last Week's League Night"])
    await expect(page.getByLabel('Active filters').getByText('Status: Ended')).toBeVisible()
    await expect(page).toHaveURL(/\/organizer\?status=ENDED$/)
    expect(await serious(page)).toEqual([])

    await filters.getByLabel('Status').selectOption('IN_PROGRESS')
    await expect(page.getByRole('heading', { name: 'No events match these filters' })).toBeVisible()
    expect(await serious(page)).toEqual([])
  })

  test('Tab moves through the filters in reading order: Search, Status, Game, Event type, From, To, presets, Sort by', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer')
    await page.getByRole('search', { name: 'Filter your events' }).getByLabel('Search').focus()
    // A date input takes several Tab stops (month, day, year), so the same control repeats: keep each run once.
    const names: string[] = []
    for (let i = 0; i < 20 && names.at(-1) !== 'Sort by'; i++) {
      const name = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        return el.getAttribute('aria-label') ?? (el.id ? (document.querySelector(`label[for="${el.id}"]`) as HTMLElement | null)?.textContent : null) ?? el.textContent ?? ''
      })
      if (name.trim() !== names.at(-1)) names.push(name.trim())
      await page.keyboard.press('Tab')
    }
    expect(names).toEqual(['Search', 'Status', 'Game', 'Event type', 'From', 'To', 'This week', 'This month', 'Next 30 days', 'Past', 'Sort by'])
  })

  test('the Summary passes axe', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary')
    await expect(page.getByRole('table', { name: /^Summary from / })).toBeVisible()
    expect(await serious(page)).toEqual([])
  })

  for (const width of WIDTHS) {
    test(`at ${width} px the Dashboard (with a filter on) and the Summary do not scroll the page sideways`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await signIn(page, EMAIL.quantum)
      await page.goto('/organizer?status=UPCOMING')
      await expect(page.getByTestId('result-count')).toBeVisible()
      expect(await noPageScroll(page)).toBe(true)
      await page.goto('/organizer/summary')
      await expect(page.getByRole('table', { name: /^Summary from / })).toBeVisible()
      expect(await noPageScroll(page)).toBe(true)
    })
  }
})
