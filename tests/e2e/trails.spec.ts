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
