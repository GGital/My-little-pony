import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'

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
