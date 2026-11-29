import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { twoHandStretch, seq, gap } from '../fixtures/hands';

const deg = (r: number) => (r * 180) / Math.PI;

test('two-hand pinch rotates a ramp by 20° ± 3° (fake hands)', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.pause());
  const id = await page.evaluate(() => window.__livelab.add('ramp', 800, 500));
  const angle = async () => deg((await page.evaluate((i) => window.__livelab.thing(i), id))!.angle);
  const a0 = await angle();
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    seq(gap(100), twoHandStretch({ x: 800, y: 500 }, 320, 320, 0, 20, 900)),
  );
  // The gesture pairs the two pinches.
  await expect
    .poll(() => page.evaluate(() => !!window.__livelab.app.twoHandStage?.active), { timeout: 4000 })
    .toBe(true);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 6000 })
    .toBe(false);
  expect(Math.abs((await angle()) - a0 - 20)).toBeLessThanOrEqual(3);
  noErrors();
});
