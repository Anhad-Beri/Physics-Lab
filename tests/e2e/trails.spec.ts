import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('trails: T toggles all trails; the per-object Trail button', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 300, 150, { v: { x: 6, y: -2 } }));
  await page.waitForTimeout(800);
  await page.keyboard.press('t');
  await expect.poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.trails)).toBe(true);
  await page.keyboard.press('t');
  await expect.poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.trails)).toBe(false);
  await page.evaluate((i) => window.__livelab.select(i), id);
  const btn = page.getByRole('complementary', { name: 'Properties' }).getByRole('button', { name: /Trail/ });
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate((i) => window.__livelab.app.lab.getThing(i)!.data.trail, id)).toBe(true);
  noErrors();
});

test('strobe: the props-panel button turns on ghosts for the selected object', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 300, 100, {}));
  await page.evaluate((i) => window.__livelab.select(i), id);
  const btn = page.getByRole('complementary', { name: 'Properties' }).getByRole('button', { name: /Strobe/ });
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(700);
  expect(await page.evaluate((i) => window.__livelab.app.lab.getThing(i)!.data.strobe, id)).toBe(true);
  // Ghost positions themselves are covered by tests/unit/strobe.test.ts; here: the layer draws without errors.
  expect(await page.evaluate(() => window.__livelab.app.replay!.size)).toBeGreaterThan(30);
  noErrors();
});
