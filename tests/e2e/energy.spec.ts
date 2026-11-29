import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('energy bars: props-panel button and "energy bars on" for the whole scene', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('pendulum', 800, 200, { angle: 30 }));
  await page.evaluate((i) => window.__livelab.select(i), id);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await panel.getByRole('button', { name: /Energy/ }).click();
  await expect(panel.getByRole('button', { name: /Energy/ })).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.energy?.thingId))
    .toBe(id);
  await page.evaluate(() => window.__livelab.app.select(null));
  await page.evaluate(() => window.__livelab.runText('energy bars on'));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.energy))
    .toEqual({ thingId: null, pinned: false });
  await page.waitForTimeout(400);
  noErrors();
});
