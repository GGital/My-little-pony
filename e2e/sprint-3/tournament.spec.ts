import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'

// TEST-X-07 (E2E) · JRN-08 · AC-X-07 (Sprint 3 contracts §8, §13; NFR-08, NFR-10). EV-11 "Swiss Demo Cup" (Dragon's Den, in
// progress, Mint, Ploy, Boss and Nok checked in). The owner starts one round, enters both results with the quick buttons,
// finishes, and the winner shows; the player's own page then shows the placing. No file is written (AGENTS.md §5).
const EV11 = 11
const TOURNAMENT = `/organizer/events/${EV11}/tournament`

async function startOneRound(page: Page) {
  await page.goto(TOURNAMENT)
  await page.getByLabel('Rounds').fill('1')
  await page.getByRole('button', { name: 'START TOURNAMENT' }).click()
  await expect(page.getByRole('heading', { name: 'Round 1 of 1' })).toBeVisible()
}
/** Enters every table as 2–0 for player A with the quick button of its group. */
async function enterAll(page: Page) {
  const groups = page.getByRole('group', { name: /^Result for table/ })
  await expect(groups).toHaveCount(2)
  for (const i of [0, 1]) {
    await groups.nth(i).getByRole('button', { name: '2–0' }).click()
    await expect(page.getByRole('status', { name: 'Tournament updates' })).toContainText(`Table ${i + 1} result saved`)
  }
  await expect(page.getByRole('button', { name: 'FINISH TOURNAMENT' })).toBeEnabled()
}
const serious = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)

test.describe('TEST-X-07 (E2E) JRN-08 results, standings and the winner', () => {
  test.beforeEach(resetSeed)

  test('quick buttons save with a live-region message, FINISH shows the winner, and the player sees the placing', async ({ page }) => {
    await signIn(page, EMAIL.dragon)
    await startOneRound(page)
    await enterAll(page)
    await page.getByRole('button', { name: 'FINISH TOURNAMENT' }).click()
    await expect(page.getByText(/^Winner: /)).toBeVisible()
    await expect(page.getByRole('status', { name: 'Tournament updates' })).toContainText('Tournament finished. Winner:')
    const standings = page.getByRole('table', { name: 'Standings' })
    await expect(standings.locator('caption')).toHaveText('Standings')
    await expect(standings.getByRole('columnheader')).toHaveText(['Rank', 'Player', 'Points', 'Record', 'OMW%', 'GW%', 'OGW%', 'Drop'])
    expect(await serious(page)).toEqual([])

    // The player's own page: a player of the tournament sees the final placing and nothing of the others.
    const view = await (await page.request.get(`/api/organizer/events/${EV11}/tournament`)).json()
    expect(view.status).toBe('FINISHED')
    await page.getByTestId('user-menu-btn').click()
    await page.getByRole('menuitem', { name: /sign out/i }).click()
    await signIn(page, EMAIL.mint)
    await page.goto('/me/registrations')
    await page.getByRole('link', { name: 'My tournament' }).click()
    await expect(page.getByRole('heading', { name: /^Final placing: \d+(st|nd|rd|th) of 4$/ })).toBeVisible()
    await expect(page.getByRole('table')).toHaveCount(0)
    expect(await serious(page)).toEqual([])
  })

  for (const width of [390, 768, 1440]) {
    test(`the tournament page has no horizontal page scroll at ${width} px, and its tables keep their captions`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
      await signIn(page, EMAIL.dragon)
      await startOneRound(page)
      await expect(page.getByRole('table', { name: 'Round 1 pairings' })).toBeVisible()
      await expect(page.getByRole('table', { name: 'Standings' }).locator('caption')).toHaveText('Standings')
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }))
      expect(scrollWidth, `tournament page at ${width} px`).toBeLessThanOrEqual(innerWidth)
      expect(await serious(page)).toEqual([])
    })
  }

  test('the print view shows the table, player A and player B', async ({ page }) => {
    await signIn(page, EMAIL.dragon)
    await startOneRound(page)
    await page.goto(`${TOURNAMENT}?view=print`)
    const table = page.getByRole('table', { name: 'Round 1 pairings' })
    await expect(table.getByRole('columnheader')).toHaveText(['Table', 'Player A', 'Player B'])
    await page.emulateMedia({ media: 'print' })
    await expect(table).toBeVisible()
  })
})
