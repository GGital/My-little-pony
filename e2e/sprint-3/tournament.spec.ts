import { spawnSync } from 'node:child_process'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { EMAIL, resetSeed, signIn, signOut } from '../sprint-1/helpers'

// TEST-X-07 (E2E) · JRN-08 · AC-X-07 (Sprint 3 contracts §8, §13; NFR-08, NFR-10). EV-11 "Swiss Demo Cup" (Dragon's Den, in
// progress, Mint, Ploy, Boss and Nok checked in). The owner starts one round, enters both results with the quick buttons,
// finishes, and the winner shows; the player's own page then shows the placing. No file is written (AGENTS.md §5).
const EV11 = 11
const TOURNAMENT = `/organizer/events/${EV11}/tournament`

/** Test-only: ends the event a minute ago (scripts/e2e-end-event.ts), so History lists it on the real clock. */
function endEvent(id: number) {
  const result = spawnSync('npx', ['tsx', 'scripts/e2e-end-event.ts', String(id)], {
    cwd: 'server',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST },
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`ending event ${id} failed:
${result.stderr}`)
}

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
    await signOut(page)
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

  test('JRN-08 — two rounds with no rematch; Mint sees her table and opponent in round 2, then her placing in History', async ({ page }) => {
    type M = { table: number; a: { displayName: string }; b: { displayName: string } | null }
    const current = async () => (await (await page.request.get(`/api/organizer/events/${EV11}/tournament`)).json()) as { matches: M[] }
    const pair = (m: M) => [m.a.displayName, m.b?.displayName ?? 'BYE'].sort().join(' v ')
    /** Enters 2–0 for player A on every table with the quick buttons and waits for each save. */
    const enterRound = async () => {
      const groups = page.getByRole('group', { name: /^Result for table/ })
      await expect(groups).toHaveCount(2)
      for (const i of [0, 1]) {
        await groups.nth(i).getByRole('button', { name: '2–0' }).click()
        await expect(page.getByRole('status', { name: 'Tournament updates' })).toContainText(`Table ${i + 1} result saved`)
      }
    }

    // Dragon's Den starts EV-11 with 4 players and 2 rounds and enters round 1.
    await signIn(page, EMAIL.dragon)
    await page.goto(TOURNAMENT)
    await page.getByLabel('Rounds').fill('2')
    await page.getByRole('button', { name: 'START TOURNAMENT' }).click()
    await expect(page.getByRole('heading', { name: 'Round 1 of 2' })).toBeVisible()
    const round1 = (await current()).matches.map(pair)
    expect(round1).toHaveLength(2)
    await enterRound()

    // Round 2 is paired with no rematch.
    await page.getByRole('button', { name: 'PAIR ROUND 2' }).click()
    await expect(page.getByRole('heading', { name: 'Round 2 of 2' })).toBeVisible()
    const round2 = (await current()).matches
    expect(round2.map(pair).filter((p) => round1.includes(p))).toEqual([])
    const mintMatch = round2.find((m) => m.a.displayName === 'Mint' || m.b?.displayName === 'Mint')!
    const opponent = mintMatch.a.displayName === 'Mint' ? mintMatch.b!.displayName : mintMatch.a.displayName
    await signOut(page)

    // During round 2 Mint sees her own table and opponent.
    await signIn(page, EMAIL.mint)
    await page.goto('/me/registrations')
    await page.getByRole('link', { name: 'My tournament' }).click()
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(`Round 2 · Table ${mintMatch.table} · You play ${opponent}`)
    const playerUrl = page.url()
    await signOut(page)

    // Dragon's Den enters round 2 and finishes.
    await signIn(page, EMAIL.dragon)
    await page.goto(TOURNAMENT)
    await expect(page.getByRole('heading', { name: 'Round 2 of 2' })).toBeVisible()
    await enterRound()
    await page.getByRole('button', { name: 'FINISH TOURNAMENT' }).click()
    await expect(page.getByText(/^Winner: /)).toBeVisible()
    await signOut(page)

    // Once the event has ended, Mint's History shows the same placing as her player view.
    endEvent(EV11)
    await signIn(page, EMAIL.mint)
    await page.goto(playerUrl)
    const heading = page.getByRole('heading', { name: /^Final placing: \d+(st|nd|rd|th) of 4$/ })
    await expect(heading).toBeVisible()
    const placing = (await heading.textContent())!.replace('Final placing: ', '')
    await page.goto('/me/history')
    await expect(page.getByRole('main').locator('.event-card', { hasText: 'Swiss Demo Cup' }).getByText(placing, { exact: true })).toBeVisible()
  })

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
