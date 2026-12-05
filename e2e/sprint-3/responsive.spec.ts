import { expect, test } from '@playwright/test'
import { resetSeed, signIn } from '../sprint-1/helpers'
import { SCREENS } from './sr5-screens'

// TEST-SR5-03 (STS §2.9, AC-SR5-03, NFR-08): every SR-05 screen at 390, 768 and 1440 px never scrolls sideways.
// Screenshots go to docs/sprints/sprint-3/evidence/ only when S3_SIDE is set (AGENTS.md §5); a plain run writes nothing.
const WIDTHS = [390, 768, 1440] as const
const SIDE = process.env.S3_SIDE
const SHOTS = 'docs/sprints/sprint-3/evidence'

test.beforeAll(resetSeed)

for (const screen of SCREENS) {
  test.describe(`TEST-SR5-03 — ${screen.name} (AC-SR5-03, NFR-08)`, () => {
    test.beforeEach(async ({ page }) => {
      if (screen.as) await signIn(page, screen.as)
    })

    for (const width of WIDTHS) {
      test(`${width} px: no horizontal scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
        await page.goto(screen.path)
        await screen.ready(page)
        const { scrollWidth, innerWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }))
        if (SIDE) await page.screenshot({ path: `${SHOTS}/S3-07-${screen.name}-${width}-${SIDE}.png`, fullPage: true })
        expect(scrollWidth, `${screen.path} at ${width} px`).toBeLessThanOrEqual(innerWidth)
      })
    }
  })
}
