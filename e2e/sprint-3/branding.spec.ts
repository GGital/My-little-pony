import { deflateSync } from 'node:zlib'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { EMAIL, bangkokLocal, resetSeed, signIn } from '../sprint-1/helpers'

// TEST-V-07 (E2E) · AC-V-07, AC-V-01, AC-V-02, AC-V-05, NFR-09, NFR-10 (Sprint 3 contracts §6): store logo and event banner in
// the real browser against the real API with the `local` MediaStore. Real picture bytes go through the file inputs; the
// pictures are checked by loading them, not by their URL. The files run in order and share one seeded database.
test.describe.configure({ mode: 'serial' })
test.beforeAll(resetSeed)

/** A solid-colour PNG of the given size, built here (no image library in the E2E project). */
function png(width: number, height: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf: Buffer) => {
    let c = 0xffffffff
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8)
    const out = Buffer.alloc(4)
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0)
    return out
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    return Buffer.concat([len, body, crc(body)])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgb).flat())])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const LOGO = { name: 'logo.png', mimeType: 'image/png', buffer: png(600, 600, [14, 143, 128]) }
const BANNER = { name: 'friday-night.png', mimeType: 'image/png', buffer: png(1600, 600, [46, 123, 214]) }
const GIF = { name: 'flyer.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary') }

/** Waits until the picture has really loaded: a broken link has no width. */
const loaded = (page: Page, selector: string) =>
  expect.poll(() => page.locator(selector).first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth), { timeout: 10_000 }).toBeGreaterThan(0)
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const serious = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)

test('the store profile: initials first, then an uploaded logo that loads, with a confirmation before it is removed', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/store')
  await expect(page.getByText('QC', { exact: true })).toBeVisible()

  await page.getByLabel('Upload logo').setInputFiles(LOGO)
  await expect(page.getByText('Logo saved.')).toBeVisible()
  await loaded(page, '.store-logo img')
  await expect(page.getByLabel('Replace logo')).toBeAttached()

  await page.getByRole('button', { name: 'Remove' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('Remove your logo? Your')
  await dialog.getByRole('button', { name: 'Keep it' }).click()
  await expect(page.locator('.store-logo img').first()).toBeVisible()

  await page.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove logo' }).click()
  await expect(page.getByText('Logo removed.')).toBeVisible()
  await expect(page.getByText('QC', { exact: true })).toBeVisible()

  await page.getByLabel('Upload logo').setInputFiles(LOGO) // leave a logo for the pages below
  await expect(page.getByText('Logo saved.')).toBeVisible()
})

test('a GIF is refused with an alert that names it, and focus returns to the file input', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/store')
  const input = page.getByLabel('Replace logo')
  await input.setInputFiles(GIF)
  await expect(page.getByRole('alert')).toContainText('"flyer.gif" is a GIF, so it can\'t be used. Choose a JPG, PNG or WebP image.')
  await expect(input).toBeFocused()
})

test('a banner added on the edit page shows its preview with the cropped strips shaded, and the event page then shows it', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/events/1/edit')
  await page.getByLabel('Event banner image').setInputFiles(BANNER)
  await expect(page.getByTestId('banner-strip-top')).toBeAttached()
  await expect(page.getByTestId('banner-strip-bottom')).toBeAttached()
  await expect(page.getByTestId('banner-corner')).toBeAttached()
  await expect(page.getByRole('button', { name: 'Remove banner' })).toBeVisible()
  await loaded(page, '.banner-box__preview img')

  await page.goto('/events/1')
  await loaded(page, '[data-testid="event-banner"] img')
  await loaded(page, '.store-logo--lg img')
  await expect(page.getByRole('heading', { name: 'Friday Night Constructed' })).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Registration' })).toBeVisible()
})

test('a visitor sees the same banner and logo; an event without them shows the playmat and initials', async ({ browser }) => {
  const visitor = await browser.newPage()
  await visitor.goto('/events/1')
  await loaded(visitor, '[data-testid="event-banner"] img')
  await loaded(visitor, '.store-logo--lg img')
  await visitor.goto('/events/3') // Dragon's Den has neither
  await expect(visitor.getByTestId('playmat')).toBeVisible()
  await expect(visitor.locator('.store-logo--lg')).toHaveText('DD')
  await visitor.goto('/events')
  await expect(visitor.locator('.event-card .store-logo--sm img').first()).toBeVisible() // a Quantum Cards event in the list
  await visitor.close()
})

test('Create event: a banner chosen before saving is uploaded right after the first save', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/events/new')
  await page.getByLabel('Event banner image').setInputFiles(BANNER)
  await expect(page.getByRole('button', { name: 'Remove banner' })).toBeVisible()
  await page.locator('#title').fill('Banner on the first save')
  await page.getByLabel(/^Game/).selectOption('MAGIC')
  await page.locator('#venueName').fill('Quantum Cards')
  await page.locator('#venueAddress').fill('1631 Kanchanaphisek Rd')
  await page.locator('#city').fill('Bangkok')
  await page.locator('#startAt').fill(bangkokLocal(12, 18))
  await page.locator('#endAt').fill(bangkokLocal(12, 21))
  await page.locator('#capacity').fill('16')
  await page.getByRole('button', { name: 'SAVE DRAFT' }).click()

  await expect(page).toHaveURL(/\/organizer\/events\/\d+\/edit$/)
  await expect(page.getByRole('button', { name: 'Remove banner' })).toBeVisible() // the banner arrived with the event
  await loaded(page, '.banner-box__preview img')
})

for (const width of [390, 768, 1440]) {
  test(`at ${width} px: no horizontal scroll and no serious axe issue on the store profile, the banner box and the event page`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
    await signIn(page, EMAIL.quantum)
    for (const path of ['/organizer/store', '/organizer/events/1/edit', '/events/1']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      expect(await noSideScroll(page), `${path} at ${width} px`).toBe(true)
      expect(await serious(page), `${path} at ${width} px`).toEqual([])
    }
  })
}

test('removing the banner and the logo brings back the playmat and the initials everywhere', async ({ page }) => {
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/events/1/edit')
  await page.getByRole('button', { name: 'Remove banner' }).click()
  await expect(page.getByText(/Drop an image here or/)).toBeVisible()
  await page.goto('/organizer/store')
  await page.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove logo' }).click()
  await expect(page.getByText('Logo removed.')).toBeVisible()
  await page.goto('/events/1')
  await expect(page.getByTestId('playmat')).toBeVisible()
  await expect(page.locator('.store-logo--lg')).toHaveText('QC')
})
