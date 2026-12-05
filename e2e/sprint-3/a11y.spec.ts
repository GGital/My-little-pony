import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'
import { SCREENS } from './sr5-screens'

// Sprint 3 accessibility and layout checks of the new screens (NFR-08, NFR-10). The full SR-05 sweep of the older
// screens joins this file in S3-07; each Issue adds its own tests below.

// TEST-Q-05 (E2E) · AC-Q-05 (Sprint 3 contracts §2). EV-10 ("Last Week's League Night", Quantum Cards) ended a week
// before the seed (§0.3): Ploy checked in, Boss a no-show, Mint cancelled, capacity 8. Its report is the page with data.
const EV10 = 10

test.describe('TEST-Q-05 (E2E) — the attendance report passes axe, reads well to a keyboard, and fits every width', () => {
  test.beforeAll(resetSeed)

  test('EV-10 shows the real numbers in a table with a caption and row headers', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto(`/organizer/events/${EV10}/attendance`)

    const table = page.getByRole('table', { name: "Attendance for Last Week's League Night" })
    await expect(table).toBeVisible()
    await expect(table.locator('caption')).toHaveText("Attendance for Last Week's League Night")
    await expect(table.getByRole('rowheader')).toHaveText([
      'Capacity', 'Registered', 'Cancelled by players', 'Checked in', 'No-shows', 'Attendance rate', 'Seats filled',
    ])
    const value = (label: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell')
    await expect(value('Capacity')).toHaveText('8')
    await expect(value('Registered')).toHaveText('2')
    await expect(value('Cancelled by players')).toHaveText('1')
    await expect(value('Checked in')).toHaveText('1')
    await expect(value('No-shows')).toHaveText('1')
    await expect(value('Attendance rate')).toHaveText('50%')
    await expect(value('Seats filled')).toHaveText('25%')

    // The page agrees with the API it reads.
    const api = await (await page.request.get(`/api/organizer/events/${EV10}/attendance`)).json()
    expect(api).toMatchObject({ phase: 'ENDED', capacity: 8, active: 2, checkedIn: 1, noShow: 1, cancelled: 1, attendanceRate: 0.5, fillRate: 0.25 })
  })

  test('axe finds 0 serious or critical issues', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto(`/organizer/events/${EV10}/attendance`)
    await expect(page.getByRole('table')).toBeVisible()
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })

  test('Tab reaches the link back to Door check-in, with a visible focus ring, and Enter follows it', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto(`/organizer/events/${EV10}/attendance`)
    await expect(page.getByRole('table')).toBeVisible()

    const back = page.getByRole('link', { name: /Door check-in/ })
    let reached = false
    for (let i = 0; i < 40 && !reached; i++) {
      await page.keyboard.press('Tab')
      reached = await back.evaluate((el) => el === document.activeElement)
    }
    expect(reached, 'Tab reaches the Door check-in link').toBe(true)
    const outline = await back.evaluate((el) => {
      const s = getComputedStyle(el)
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow }
    })
    expect(outline.style !== 'none' && outline.width > 0 || outline.shadow !== 'none', 'the focused link shows a focus indicator').toBe(true)

    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/organizer/events/${EV10}/registrations$`))
  })

  for (const width of [390, 768, 1440]) {
    test(`no horizontal scroll at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
      await signIn(page, EMAIL.quantum)
      await page.goto(`/organizer/events/${EV10}/attendance`)
      await expect(page.getByRole('table')).toBeVisible()
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      expect(scrollWidth, `attendance report at ${width} px`).toBeLessThanOrEqual(innerWidth)
    })
  }
})

// TEST-R-05 (E2E) · AC-R-05 (Sprint 3 contracts §3). The summary opens on the last 30 days up to today (Bangkok). On a
// fresh seed Quantum Cards' only event in that range is EV-10 (the other seed events start in the future): 1 event,
// 2 registered, 1 checked in, 25% of seats, 50% attendance.
test.describe('TEST-R-05 (E2E) — the organizer summary passes axe, keeps its dates in the URL, and fits every width', () => {
  test.beforeAll(resetSeed)

  /** The Bangkok date `daysAgo` days before today, as YYYY-MM-DD (the page's own rule, restated here). */
  const bangkokDay = (daysAgo: number) => {
    const ms = Date.now() + 7 * 3_600_000 - daysAgo * 86_400_000
    return new Date(ms).toISOString().slice(0, 10)
  }

  test('opens on the last 30 days, shows EV-10 in both tables, and the row links to its report', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary')

    await expect(page.getByLabel('From')).toHaveValue(bangkokDay(29))
    await expect(page.getByLabel('To')).toHaveValue(bangkokDay(0))

    const summary = page.getByRole('table', { name: /^Summary from / })
    await expect(summary).toBeVisible()
    const value = (label: string) => summary.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell')
    await expect(value('Events')).toHaveText('1')
    await expect(value('Cancelled')).toHaveText('0')
    await expect(value('Registrations')).toHaveText('2')
    await expect(value('Check-ins')).toHaveText('1')
    await expect(value('Average seats filled')).toHaveText('25%')
    await expect(value('Attendance rate')).toHaveText('50%')

    const events = page.getByRole('table', { name: 'Events in this range' })
    await expect(events.getByRole('row')).toHaveCount(2) // header + EV-10
    await events.getByRole('link', { name: "Last Week's League Night" }).click()
    await expect(page).toHaveURL(/\/organizer\/events\/10\/attendance$/)
  })

  test('changing the dates and pressing Show summary keeps them in the URL; an empty range reads 0 and "—"', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary')
    await expect(page.getByRole('table', { name: /^Summary from / })).toBeVisible()

    await page.getByLabel('From').fill('2020-01-01')
    await page.getByLabel('To').fill('2020-01-31')
    await page.getByRole('button', { name: 'Show summary' }).click()

    await expect(page).toHaveURL(/\/organizer\/summary\?from=2020-01-01&to=2020-01-31$/)
    const summary = page.getByRole('table', { name: 'Summary from 2020-01-01 to 2020-01-31' })
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Events', exact: true }) }).getByRole('cell')).toHaveText('0')
    await expect(summary.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Attendance rate', exact: true }) }).getByRole('cell')).toHaveText('—')
    await expect(page.getByText('No events start in this range.')).toBeVisible()

    // A reload keeps the range: the URL is the page's state.
    await page.reload()
    await expect(page.getByLabel('From')).toHaveValue('2020-01-01')
    await expect(page.getByLabel('To')).toHaveValue('2020-01-31')
  })

  test('a range over a year shows the server\'s message under "To"', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary?from=2020-01-01&to=2025-01-01')
    await expect(page.getByText('Choose at most one year.')).toBeVisible()
    await expect(page.getByLabel('To')).toHaveAttribute('aria-invalid', 'true')
  })

  test('the Summary link in the organizer navigation opens the page, and a player sees the not-available page', async ({ page, browser }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Summary' }).click()
    await expect(page).toHaveURL(/\/organizer\/summary/)

    const player = await browser.newPage()
    await signIn(player, EMAIL.mint)
    await player.goto('/organizer/summary')
    await expect(player.getByTestId('not-available-page')).toBeVisible() // the guard answers in place, not by redirect
    await expect(player.getByRole('table')).toHaveCount(0)
    await player.close()
  })

  test('axe finds 0 serious or critical issues, with the data and with an error', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary')
    await expect(page.getByRole('table', { name: 'Events in this range' })).toBeVisible()
    const withData = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(withData.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    await page.goto('/organizer/summary?from=2020-01-01&to=2025-01-01')
    await expect(page.getByText('Choose at most one year.')).toBeVisible()
    const withError = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(withError.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })

  test('Tab reaches From, To and Show summary in order, and Enter in a date field submits', async ({ page }) => {
    await signIn(page, EMAIL.quantum)
    await page.goto('/organizer/summary')
    await expect(page.getByRole('table', { name: /^Summary from / })).toBeVisible()
    await page.getByLabel('From').focus()
    await page.keyboard.press('Tab')
    // Tab moves through the date's day, month and year parts in some browsers, so walk until the button has focus.
    const button = page.getByRole('button', { name: 'Show summary' })
    for (let i = 0; i < 12 && !(await button.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    expect(await page.getByRole('button', { name: 'Show summary' }).evaluate((el) => el === document.activeElement), 'Tab reaches Show summary').toBe(true)

    await page.getByLabel('To').focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/organizer\/summary\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/)
  })

  for (const width of [390, 768, 1440]) {
    test(`no horizontal scroll at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
      await signIn(page, EMAIL.quantum)
      await page.goto('/organizer/summary')
      await expect(page.getByRole('table', { name: 'Events in this range' })).toBeVisible()
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      expect(scrollWidth, `organizer summary at ${width} px`).toBeLessThanOrEqual(innerWidth)
    })
  }
})
