import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('undo after delete restores the object (Z), redo removes it again', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => {
    const i = window.__livelab.add('box', 600, 400);
    window.__livelab.select(i);
    return i;
  });
  await page.waitForTimeout(50);
  await page.keyboard.press('Delete');
  await expect.poll(() => page.evaluate((i) => !!window.__livelab.thing(i), id)).toBe(false);
  await page.keyboard.press('z');
  await expect.poll(() => page.evaluate((i) => !!window.__livelab.thing(i), id)).toBe(true);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect.poll(() => page.evaluate((i) => !!window.__livelab.thing(i), id)).toBe(false);
  noErrors();
});
