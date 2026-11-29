import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { twoHandStretch, seq, gap } from '../fixtures/hands';

const close = (a: number[], b: number[]) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) < 30);

test('two-hand spread on empty space zooms the recorded output; 0 resets', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.pause());
  const id = await page.evaluate(() => window.__livelab.add('box', 800, 450));
  await page.evaluate((i) => {
    const l = window.__livelab;
    l.app.select(null);
    const t = l.app.lab.getThing(i)!;
    t.hover = false;
  }, id);
  const px = (x: number, y: number) => page.evaluate(([a, b]) => window.__livelab.outputPixel(a, b), [x, y]);
  const boxColour = await px(800, 450);
  // Before: output (800, 600) is background.
  expect(close(await px(800, 600), boxColour)).toBe(false);
  // Spread two hands around (800, 300) (empty space): 2× zoom about that point.
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    seq(gap(100), twoHandStretch({ x: 800, y: 300 }, 200, 400, 0, 0, 800)),
  );
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 6000 })
    .toBe(false);
  const v = await page.evaluate(() => ({
    z: window.__livelab.app.view.zoom,
    f: window.__livelab.app.view.focus,
  }));
  expect(v.z).toBeGreaterThan(1.6);
  // The box (stage 800, 450) now appears where the zoom maps it in the 1600×900 output (≈ y 600 at 2×).
  const out = { x: (800 - v.f.x) * v.z + v.f.x, y: (450 - v.f.y) * v.z + v.f.y };
  expect(out.y).toBeGreaterThan(540);
  expect(close(await px(out.x, out.y), boxColour)).toBe(true);
  await page.keyboard.press('0');
  expect(await page.evaluate(() => window.__livelab.app.view.zoom)).toBe(1);
  expect(close(await px(800, 600), boxColour)).toBe(false);
  noErrors();
});
