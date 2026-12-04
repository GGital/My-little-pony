import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { EMAIL, resetSeed, signIn } from '../sprint-1/helpers'
import { png } from './images'

// S3-06 (Issue #99) before / after evidence for the PR. Runs on the code before S3-06 (S3_SIDE=before, S3_CODE names it)
// and on the green commit (S3_SIDE=after). Files are written only when S3_SIDE is set (AGENTS.md §5), each with a JSON
// record: ID, action, expected, actual (read from the page and the API), time, tested commit. On the "before" side the
// logo and banner controls do not exist yet, so each step records what the page offers instead of failing.
const SIDE = process.env.S3_SIDE === 'before' ? 'before' : 'after'
const WRITE = process.env.S3_SIDE !== undefined
const DIR = 'docs/sprints/sprint-3/evidence'
const LOGO = { name: 'quantum-logo.png', mimeType: 'image/png', buffer: png(600, 600, [14, 143, 128]) }
const BANNER = { name: 'friday-night.png', mimeType: 'image/png', buffer: png(1600, 600, [46, 123, 214]) }
const GIF = { name: 'flyer.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary') }

test.describe.configure({ mode: 'serial' })
test.beforeAll(resetSeed)

function commit(): string {
  if (process.env.S3_CODE) return process.env.S3_CODE
  const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  const dirty = execSync('git status --porcelain -- server client e2e', { encoding: 'utf8' }).trim() !== ''
  return dirty ? `${sha} + uncommitted changes` : sha
}
function record(id: string, action: string, expected: string, actual: unknown, screenshot?: string) {
  if (!WRITE) return
  mkdirSync(DIR, { recursive: true })
  const body = { id, side: SIDE, action, expected, actual, time: new Date().toISOString(), commit: commit(), screenshot }
  writeFileSync(`${DIR}/${id}-${SIDE}.json`, JSON.stringify(body, null, 2) + '\n')
}
async function shot(page: Page, id: string, fullPage = true) {
  const file = `${id}-${SIDE}.png`
  if (WRITE) await page.screenshot({ path: `${DIR}/${file}`, fullPage })
  return file
}
const present = async (page: Page, selector: string) => (await page.locator(selector).count()) > 0
const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r))))))
}

test('S3-06-U1 the store profile: initials, an uploaded logo, the question before it goes, and a refused GIF', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/store')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const hasLogoControl = await present(page, 'input[type=file]')
  const files: string[] = []
  const actual: Record<string, unknown> = { logoControl: hasLogoControl }
  files.push(await shot(page, 'S3-06-U1-store-initials'))
  if (hasLogoControl) {
    actual.initials = (await page.locator('.store-logo').first().innerText()).trim()
    await page.getByLabel('Upload logo').setInputFiles(LOGO)
    await expect(page.getByText('Logo saved.')).toBeVisible()
    await settle(page)
    files.push(await shot(page, 'S3-06-U1-store-logo'))
    await page.getByRole('button', { name: 'Remove' }).click()
    actual.question = (await page.getByRole('alertdialog').innerText()).replace(/\s+/g, ' ').trim()
    files.push(await shot(page, 'S3-06-U1-store-remove-question'))
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep it' }).click()
    await page.getByLabel('Replace logo').setInputFiles(GIF)
    actual.refusal = (await page.getByRole('alert').innerText()).trim()
    actual.focusOnInput = await page.getByLabel('Replace logo').evaluate((el) => el === document.activeElement)
    files.push(await shot(page, 'S3-06-U1-store-gif-refused'))
  }
  record('S3-06-U1-store', 'Quantum Cards opens /organizer/store: no logo, uploads a PNG, asks to remove it, offers a GIF',
    'After: initials "QC", "Logo saved.", "Remove your logo? Your N upcoming events will show QC instead.", and the GIF alert naming flyer.gif with focus on the input',
    actual, files.join(', '))
})

test('S3-06-U2 the banner box on the edit page: empty, then the preview with the shaded crop strips', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, EMAIL.quantum)
  await page.goto('/organizer/events/1/edit')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const hasBox = await present(page, 'input[aria-label="Event banner image"]')
  const actual: Record<string, unknown> = { bannerBox: hasBox }
  const files = [await shot(page, 'S3-06-U2-banner-empty')]
  if (hasBox) {
    await page.getByLabel('Event banner image').setInputFiles(BANNER)
    await expect(page.getByTestId('banner-strip-top')).toBeAttached()
    await settle(page)
    actual.strips = { top: await present(page, '[data-testid=banner-strip-top]'), bottom: await present(page, '[data-testid=banner-strip-bottom]'), corner: await present(page, '[data-testid=banner-corner]') }
    actual.buttons = await page.locator('.banner-box button').allInnerTexts()
    files.push(await shot(page, 'S3-06-U2-banner-preview'))
  }
  record('S3-06-U2-banner', 'Quantum Cards opens /organizer/events/1/edit and adds a 1600 × 600 banner',
    'After: a drop zone, then a preview with the top and bottom 20 % shaded, a dashed logo corner, and Replace / Remove banner',
    actual, files.join(', '))
})

for (const [name, width, height] of [['desktop', 1280, 900], ['phone', 390, 844]] as const) {
  test(`S3-06-U3 the event page with a banner and a logo, on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/events/1')
    await expect(page.getByRole('heading', { name: 'Friday Night Constructed' })).toBeVisible()
    await settle(page)
    const file = await shot(page, `S3-06-U3-event-${name}`)
    record(`S3-06-U3-event-${name}`, `A visitor opens /events/1 at ${width} px, after Quantum Cards added a logo and a banner`,
      'After: the banner across the top, the 80 px logo overlapping it, the registration card beside the title (below it on a phone)',
      {
        banner: await present(page, '[data-testid=event-banner] img'),
        logo: await present(page, '.store-logo img'),
        h1: (await page.getByRole('heading', { level: 1 }).first().innerText()).trim(),
        sideScroll: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      }, file)
  })
}

for (const [name, width, height] of [['desktop', 1280, 900], ['phone', 390, 844]] as const) {
  test(`S3-06-U4 an event without either: the playmat and the store's initials, on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/events/3')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await settle(page)
    const file = await shot(page, `S3-06-U4-event-plain-${name}`)
    record(`S3-06-U4-event-plain-${name}`, `A visitor opens /events/3 (Dragon's Den, no banner, no logo) at ${width} px`,
      'After: the playmat pattern in the banner and "DD" in the logo circle',
      { playmat: await present(page, '[data-testid=playmat]'), logo: (await present(page, '.store-logo')) ? (await page.locator('.store-logo').first().innerText()).trim() : null }, file)
  })
}

test('S3-06-U5 the event list shows the store logo before the venue', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/events')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await settle(page)
  const file = await shot(page, 'S3-06-U5-event-list')
  record('S3-06-U5-event-list', 'A visitor opens /events', 'After: a small logo (or initials) before the venue on each card',
    { logos: await page.locator('.event-card .store-logo').count() }, file)
})

test('S3-06-A1 the API: the stored picture, its headers, and the refusals', async ({ page, baseURL }) => {
  await signIn(page, EMAIL.quantum)
  const headers = { Origin: baseURL!, 'Content-Type': 'image/png' }
  const put = await page.request.put('/api/organizer/store/logo', { headers, data: LOGO.buffer })
  const putBody = await put.json().catch(() => null)
  const gif = await page.request.put('/api/organizer/store/logo', { headers: { ...headers, 'Content-Type': 'image/gif' }, data: GIF.buffer })
  const tiny = await page.request.put('/api/organizer/store/logo', { headers, data: png(100, 100, [1, 2, 3]) })
  const url: string | null = putBody?.logoUrl ?? null
  const served = url ? await page.request.get(url) : null
  const profile = await (await page.request.get('/api/organizer/store')).json().catch(() => null)
  const visitor = await (await page.request.get('/api/events/1')).json().catch(() => null)
  record('S3-06-A1-api', 'Quantum Cards: PUT /api/organizer/store/logo with a PNG, a GIF and a 100 × 100 PNG; GET the stored picture',
    'After: 200 {logoUrl}; 415 UNSUPPORTED_MEDIA_TYPE; 422 IMAGE_TOO_SMALL; the picture is image/webp with X-Content-Type-Options: nosniff; E-23 and E-05 carry the URL, never the key',
    {
      put: { status: put.status(), keys: putBody ? Object.keys(putBody) : null },
      gif: { status: gif.status(), code: (await gif.json().catch(() => null))?.error?.code ?? null },
      tiny: { status: tiny.status(), code: (await tiny.json().catch(() => null))?.error?.code ?? null },
      served: served ? { status: served.status(), contentType: served.headers()['content-type'], nosniff: served.headers()['x-content-type-options'] } : null,
      e23HasLogoUrl: profile ? 'logoUrl' in profile : null,
      e05StoreHasLogoUrl: visitor?.store ? 'logoUrl' in visitor.store : null,
      anyKeyLeaked: JSON.stringify([profile, visitor]).includes('logoKey'),
    })
})
