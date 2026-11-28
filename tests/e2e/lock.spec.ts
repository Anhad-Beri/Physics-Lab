import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { holdPose, pinchDrag, seq, gap } from '../fixtures/hands';

test('palm lock blocks hand grabs; L unlocks; 🔒 badge is shown', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.pause());
  const id = await page.evaluate(() => window.__livelab.add('box', 500, 500));
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    holdPose('palm', { x: 900, y: 400 }, 1300, { facing: 'camera' }),
  );
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.input!.recognizer.locked), { timeout: 4000 })
    .toBe(true);
  expect(await page.evaluate(() => window.__livelab.app.lastFrame?.badges ?? [])).toContain('🔒 LOCKED');
  // A pinch-drag on the box does nothing while locked.
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    seq(gap(100), pinchDrag({ x: 500, y: 500 }, { x: 800, y: 500 }, 500)),
  );
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 4000 })
    .toBe(false);
  expect((await page.evaluate((i) => window.__livelab.thing(i), id))!.x).toBeLessThan(520);
  // L toggles it off; now the same drag moves the box.
  await page.keyboard.press('l');
  expect(await page.evaluate(() => window.__livelab.app.input!.recognizer.locked)).toBe(false);
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    pinchDrag({ x: 500, y: 500 }, { x: 800, y: 500 }, 500),
  );
  await expect
    .poll(async () => (await page.evaluate((i) => window.__livelab.thing(i), id))!.x, { timeout: 4000 })
    .toBeGreaterThan(700);
  noErrors();
});
