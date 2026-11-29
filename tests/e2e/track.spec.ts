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

async function drawPath(page: import('@playwright/test').Page, pts: number[][]) {
  const cs = await page.evaluate((p) => p.map(([x, y]) => window.__livelab.stageToClient(x, y)), pts);
  await page.mouse.move(cs[0].x, cs[0].y);
  await page.mouse.down();
  for (const c of cs) await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.up();
}

test('solid pen: a closed blob becomes a hovering object that falls on release; a figure-8 is refused', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'solid' }));
  const blob = Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r = 80 + 20 * Math.sin(3 * a);
    return [800 + r * Math.cos(a), 300 + r * Math.sin(a)];
  });
  await drawPath(page, blob);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'blob').length))
    .toBe(1);
  const id = await page.evaluate(() => window.__livelab.things().find((t) => t!.type === 'blob')!.id);
  const t0 = await page.evaluate((i) => window.__livelab.thing(i)!, id);
  expect(t0.hover).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate((i) => window.__livelab.thing(i)!.y, id)).toBeGreaterThan(t0.y + 100);
  // Figure-8 (self-intersecting) → refused with a toast. (Esc above went back to grab.)
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'solid' }));
  const eight = Array.from({ length: 33 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return [500 + 150 * Math.sin(a), 300 + 80 * Math.sin(2 * a)];
  });
  await drawPath(page, eight);
  await expect(page.getByText(/simpler shape/)).toBeVisible();
  expect(await page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'blob').length)).toBe(
    1,
  );
  noErrors();
});
