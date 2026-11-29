import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('attach tool: rope from a fixed point to a ball holds it at the rope length', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 900, 450, { hover: true }));
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  const bar = page.getByRole('toolbar', { name: 'Draw tools' });
  await bar.getByRole('button', { name: 'Attach' }).click();
  await expect(bar.getByRole('radio', { name: 'rope' })).toHaveAttribute('aria-checked', 'true');
  const pts = Array.from({ length: 12 }, (_, i) => [700 + (200 * i) / 11, 200 + (250 * i) / 11]);
  const cs = await page.evaluate((p) => p.map(([x, y]) => window.__livelab.stageToClient(x, y)), pts);
  await page.mouse.move(cs[0].x, cs[0].y);
  await page.mouse.down();
  for (const c of cs) await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toContain('rope');
  const rope = await page.evaluate(() => {
    const t = window.__livelab.app.lab.things.find((x) => x.type === 'rope')!;
    return t.data as {
      a: { id: string | null; off: { x: number; y: number } };
      b: { id: string | null };
      len: number;
    };
  });
  expect(rope.a.id).toBeNull();
  expect(rope.b.id).toBe(id);
  expect(rope.len).toBeCloseTo(Math.hypot(200, 250), -1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await page.evaluate(() => {
    window.__livelab.pause();
    window.__livelab.step(240);
  });
  const ball = await page.evaluate((i) => window.__livelab.thing(i)!, id);
  const d = Math.hypot(ball.x - rope.a.off.x, ball.y - rope.a.off.y);
  expect(Math.abs(d - rope.len) / rope.len).toBeLessThan(0.02);
  // Rod option in the toolbar.
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'attach' }));
  await bar.getByRole('radio', { name: 'rod' }).click();
  await expect(bar.getByRole('radio', { name: 'rod' })).toHaveAttribute('aria-checked', 'true');
  noErrors();
});
