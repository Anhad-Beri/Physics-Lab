import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('solid pen: a drawn slope becomes a track; a ball rolls down it', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__livelab.store.tool.value)).toBe('solid');
  const pts = Array.from({ length: 16 }, (_, i) => [300 + i * 50, 300 + i * 25]);
  const cs = await page.evaluate((p) => p.map(([x, y]) => window.__livelab.stageToClient(x, y)), pts);
  await page.mouse.move(cs[0].x, cs[0].y);
  await page.mouse.down();
  for (const c of cs) await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'track').length))
    .toBe(1);
  await expect(page.getByRole('complementary', { name: 'Properties' })).toContainText('Friction');
  await page.keyboard.press('Escape');
  const id = await page.evaluate(() => window.__livelab.add('ball', 360, 280, { size: 0.6 }));
  await page.evaluate(() => {
    window.__livelab.pause();
    window.__livelab.step(90);
  });
  const ball = await page.evaluate((i) => window.__livelab.thing(i)!, id);
  expect(ball.x).toBeGreaterThan(420);
  expect(ball.y).toBeLessThan(300 + ((ball.x - 300) / 50) * 25);
  noErrors();
});
