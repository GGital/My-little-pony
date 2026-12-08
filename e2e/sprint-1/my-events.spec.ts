import { expect, test } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from './helpers'

// Feature-H (contracts §11): the E2E half of TEST-H-01, moved here from I-10 (contracts v1.8).
test.beforeAll(resetSeed)

// Sprint 2 (S2-01) registers Mint for EV-9 in the seed (Sprint 2 contracts §0.4), and Sprint 3 (S3-01) adds her seat on
// EV-10, which she cancelled and which ended a week ago (Sprint 3 §0.3). My Events keeps cancelled rows (Sprint 3 §12), so
// Mint has five cards, the ended one first. Sprint 3 (S3-10) adds EV-11, the Swiss Demo Cup, where she and Nok are
// checked in (§0.3): six cards, EV-11 after "Live Now Casual" (it started half an hour ago, EV-4 an hour ago).
test('TEST-H-01 (E2E) — Mint sees six cards, soonest first, that open their events (AC-H-01)', async ({ page }) => {
  await signIn(page, EMAIL.mint)
  await page.goto('/me/registrations')
  const cards = page.locator('a.event-card')
  await expect(cards.locator('.event-card__title')).toHaveText([
    "Last Week's League Night",
    'Live Now Casual',
    'Swiss Demo Cup',
    'Friday Night Constructed',
    'Early Deadline Sealed',
    'Last Seat Sealed',
  ])

  await cards.nth(3).click()
  await expect(page).toHaveURL(/\/events\/\d+$/)
  await expect(page.getByRole('heading', { name: 'Friday Night Constructed' })).toBeVisible()
})

// Fern, the participant created only for the E2E database (JRN-02), has no registration. Nok had none before EV-11.
test('TEST-H-01 (E2E) — Fern sees the empty state with Find an Event (AC-H-01)', async ({ page }) => {
  await signIn(page, EMAIL.fern)
  await page.goto('/me/registrations')
  const empty = page.getByTestId('empty-state')
  await expect(empty.getByRole('heading', { name: "You haven't registered for any events yet" })).toBeVisible()
  await empty.getByRole('link', { name: 'Find an Event' }).click()
  await expect(page).toHaveURL('/events')
})
