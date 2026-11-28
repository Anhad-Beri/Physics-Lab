import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

async function clientOf(page: Page, id: string) {
  return page.evaluate((thingId) => {
    const t = window.__livelab.thing(thingId)!;
    return window.__livelab.app.input!.stageToClient({ x: t.x, y: t.y });
  }, id);
}

test('mouse can grab and throw a ball', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.setGravity(0, 'Zero-g'));
  const id = await page.evaluate(() => window.__livelab.add('ball', 400, 450));
  const c = await clientOf(page, id);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  // Continuous drag right up to the release (as a real throw).
  await page.mouse.move(c.x + 120, c.y, { steps: 6 });
  await page.mouse.move(c.x + 360, c.y - 20, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(50);
  const speed = await page.evaluate((thingId) => window.__livelab.thing(thingId)!.speed, id);
  expect(speed).toBeGreaterThan(2);
  noErrors();
});

test('click selects, keyboard P pauses', async ({ page }) => {
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('box', 800, 830));
  await page.waitForTimeout(300);
  const c = await clientOf(page, id);
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => page.evaluate(() => window.__livelab.getState().selected)).toBe(id);
  await page.keyboard.press('p');
  expect(await page.evaluate(() => window.__livelab.getState().paused)).toBe(true);
});
