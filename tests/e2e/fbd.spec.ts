import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('fbd: F toggles free-body diagrams; "show forces" and the net-force option; saved with the scene', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('pendulum', 800, 200, { angle: 30 }));
  await page.evaluate((i) => window.__livelab.select(i), id);
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.fbd)).toBe(true);
  await page.evaluate(() => window.__livelab.app.commands.run('netForce', { on: true }));
  await page.waitForTimeout(500);
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.fbd)).toBe(false);
  await page.evaluate(() => window.__livelab.runText('show forces'));
  const tools = await page.evaluate(() => window.__livelab.serializeScene().tools);
  expect(tools.fbd).toBe(true);
  expect(tools.netForce).toBe(true);
  await page.waitForTimeout(300);
  noErrors();
});
