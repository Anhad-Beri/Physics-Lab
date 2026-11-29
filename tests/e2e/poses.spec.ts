import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { holdPose, seq, gap } from '../fixtures/hands';

const paused = (page: import('@playwright/test').Page) =>
  page.evaluate(() => window.__livelab.store.paused.value);
const play = async (page: import('@playwright/test').Page, frames: unknown) => {
  await page.evaluate((f) => window.__livelab.injectHands(f as never), frames);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 6000 })
    .toBe(false);
};

test('fist hold toggles pause (fake hands), with a hold ring on the way', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  expect(await paused(page)).toBe(false);
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    seq(gap(100), holdPose('fist', { x: 800, y: 450 }, 700)),
  );
  // The ring shows progress before the hold fires.
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.cursorProgress('fake0')?.icon ?? null), {
      timeout: 3000,
    })
    .toBe('✊');
  await expect.poll(() => paused(page), { timeout: 4000 }).toBe(true);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 6000 })
    .toBe(false);
  await play(page, seq(gap(200), holdPose('fist', { x: 800, y: 450 }, 700)));
  await expect.poll(() => paused(page)).toBe(false);
  noErrors();
});
