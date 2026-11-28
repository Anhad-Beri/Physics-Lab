import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('typing "free fall" loads the preset with a caption; Space releases', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const cmd = page.getByRole('combobox', { name: 'Command' });
  await cmd.fill('free fall');
  await cmd.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__livelab.things().length)).toBe(2);
  const caption = await page.evaluate(() => window.__livelab.app.world.caption?.title);
  expect(caption).toContain('Free fall');
  const y0 = await page.evaluate(() => window.__livelab.things()[0]!.y);
  await cmd.blur();
  await page.keyboard.press('Space');
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things()[0]!.y), { timeout: 3000 })
    .toBeGreaterThan(y0 + 50);
  noErrors();
});

test('every preset loads from the Experiments menu ring without errors', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const ids = await page.evaluate(() => {
    window.__livelab.app.commands.run('experiments');
    return window.__livelab
      .menu()
      .entries.filter((e) => e.kind === 'experiment')
      .map((e) => e.ref!);
  });
  expect(ids.length).toBe(10);
  for (const id of ids) {
    await page.evaluate((i) => window.__livelab.preset(i), id);
    await page.waitForTimeout(150);
  }
  const s = await page.evaluate(() => window.__livelab.serializeScene());
  expect(s.id).toBe('preset-circuit');
  noErrors();
});
