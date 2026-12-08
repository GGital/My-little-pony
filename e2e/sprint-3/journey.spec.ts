import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { EMAIL, EV, resetSeed, signIn, signOut, submitSignIn } from '../sprint-1/helpers'

// TEST-P-01 (E2E) · AC-P-01, AC-P-03, FR-21, FR-22 (Sprint 3 contracts §1). EV-4 ("Live Now Casual", Dragon's Den,
// started an hour before the seed, Mint registered) is in its check-in window right after seeding (§0.3). The owner
// checks Mint in, undoes it, checks her in again; a reload and E-08 show the check-in was stored. JRN-05 (with the
// report and History) joins this file in S3-09.
test.beforeAll(resetSeed)

test('TEST-P-01 (E2E) — Dragon\'s Den checks Mint in at the door on EV-4, undoes it, and checks her in again', async ({ page }) => {
  await signIn(page, EMAIL.dragon)
  await page.goto(`/organizer/events/${EV[4]}/registrations`)
  await expect(page.getByText('Door check-in')).toBeVisible()
  await expect(page.getByText('Checked in 0 / 1')).toBeVisible()

  const mint = page.getByRole('row', { name: /Mint/ })
  await mint.getByRole('button', { name: 'Check in Mint' }).click()
  await expect(mint.getByText(/^Checked in \d\d:\d\d$/)).toBeVisible()
  await expect(page.getByText('Checked in 1 / 1')).toBeVisible()
  await expect(page.getByRole('status', { name: 'Check-in updates' })).toHaveText('Mint checked in.')

  await mint.getByRole('button', { name: 'Undo check-in for Mint' }).click()
  await expect(mint.getByRole('button', { name: 'Check in Mint' })).toBeVisible()
  await expect(page.getByText('Checked in 0 / 1')).toBeVisible()

  await mint.getByRole('button', { name: 'Check in Mint' }).click()
  await expect(page.getByText('Checked in 1 / 1')).toBeVisible()

  // Stored, not just drawn: a reload and the API agree.
  await page.reload()
  await expect(page.getByRole('row', { name: /Mint/ }).getByText(/^Checked in \d\d:\d\d$/)).toBeVisible()
  const list = await page.request.get(`/api/organizer/events/${EV[4]}/registrations`)
  expect(list.status()).toBe(200)
  const body = await list.json()
  expect(body.counts).toEqual({ active: 1, checkedIn: 1 })
  expect(body.items[0]).toMatchObject({ status: 'CHECKED_IN', checkedInBy: { displayName: "Dragon's Den" } })
  await signOut(page)
})

/** Test-only: ends EV-4 a minute ago, which is what "the clock moves past the end" means on the real clock. */
function endEvent4Now() {
  const result = spawnSync('npx', ['tsx', 'scripts/e2e-end-event.ts', '4'], {
    cwd: 'server',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST },
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`ending EV-4 failed:
${result.stderr}`)
}

test("TEST-S-05 (E2E) · JRN-05 — Mint's History shows EV-10 as Cancelled, and EV-4 as Attended once it has ended", async ({ page }) => {
  await signIn(page, EMAIL.mint)
  await page.goto('/me/history')
  const history = page.getByRole('main')
  // EV-4 is still running (and Mint is checked in), so it is not history yet; EV-10 ended last week and Mint cancelled.
  await expect(history.getByText("Last Week's League Night")).toBeVisible()
  await expect(history.getByText('Cancelled', { exact: true }).first()).toBeVisible()
  await expect(history.getByText('Live Now Casual')).toHaveCount(0)

  endEvent4Now()
  await page.reload()
  const ev4 = history.locator('.event-card', { hasText: 'Live Now Casual' })
  await expect(ev4.getByText('Attended', { exact: true })).toBeVisible()
  await signOut(page)
})

test('JRN-05 — after EV-4 has ended, its attendance report shows Mint as checked in', async ({ page }) => {
  // Runs after the two tests above: Mint was checked in at the door and EV-4 has been moved past its end.
  await signIn(page, EMAIL.dragon)
  await page.goto(`/organizer/events/${EV[4]}/attendance`)
  const table = page.getByRole('table', { name: 'Attendance for Live Now Casual' })
  const value = (label: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell')
  await expect(value('Checked in')).toHaveText('1')
  await expect(value('No-shows')).toHaveText('0')
  const report = await (await page.request.get(`/api/organizer/events/${EV[4]}/attendance`)).json()
  expect(report).toMatchObject({ phase: 'ENDED', active: 1, checkedIn: 1, noShow: 0, attendanceRate: 1 })
  await signOut(page)
})

/** Test-only: moves an email's sign-in failures 11 minutes into the past, which is "after the window" on the real clock. */
function ageSignInFailures(email: string) {
  const result = spawnSync('npx', ['tsx', 'scripts/e2e-age-sign-in.ts', email], {
    cwd: 'server',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST },
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`ageing the sign-in failures failed:
${result.stderr}`)
}

test('JRN-06 — five wrong passwords lock the email with the 10-minute message; after the window the right password signs in', async ({ page }) => {
  const LOCKED = 'Too many sign-in attempts. Try again in 10 minutes.'
  await page.goto('/login')
  for (let i = 1; i <= 5; i++) {
    await page.getByLabel('Email').fill(EMAIL.nok)
    await page.getByLabel('Password').fill(`wrong-password-${i}`)
    await page.getByRole('button', { name: 'SIGN IN' }).click()
    await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.')
  }
  // The sixth try is refused even with the right password, and the page says how long to wait.
  await submitSignIn(page, EMAIL.nok)
  await expect(page.getByRole('alert')).toHaveText(LOCKED)
  await expect(page.getByTestId('user-menu-btn')).toHaveCount(0)

  ageSignInFailures(EMAIL.nok)
  await submitSignIn(page, EMAIL.nok)
  await expect(page.getByTestId('user-menu-btn')).toBeVisible()
  await signOut(page)
})
