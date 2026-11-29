import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

async function drag(page: Page, pts: number[][]) {
  const cs = await page.evaluate((p) => p.map(([x, y]) => window.__livelab.stageToClient(x, y)), pts);
  await page.mouse.move(cs[0].x, cs[0].y);
  await page.mouse.down();
  for (const c of cs) await page.mouse.move(c.x, c.y, { steps: 3 });
  await page.mouse.up();
}
const line = (x0: number, y0: number, x1: number, y1: number, n = 12) =>
  Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1)]);

test('eraser: one sweep erases a stroke and a box; one undo restores both; locked things survive', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.pause());
  const box = await page.evaluate(() => window.__livelab.add('box', 1000, 400, { frozen: true }));
  const keep = await page.evaluate(() => {
    const id = window.__livelab.add('ball', 1300, 400, { frozen: true });
    window.__livelab.app.lab.getThing(id)!.locked = true;
    return id;
  });
  await page.keyboard.press('c');
  await drag(page, line(300, 400, 700, 400));
  await expect.poll(() => page.evaluate(() => window.__livelab.app.chalk.strokes.length)).toBe(1);
  const undoBefore = await page.evaluate(() => window.__livelab.app.history!.size);
  // One sweep across the stroke, the box and the locked ball.
  await page.keyboard.press('x');
  await drag(page, line(500, 400, 1350, 400, 30));
  await expect.poll(() => page.evaluate(() => window.__livelab.app.chalk.strokes.length)).toBe(0);
  const ids = await page.evaluate(() => window.__livelab.things().map((t) => t!.id));
  expect(ids).not.toContain(box);
  expect(ids).toContain(keep);
  expect(await page.evaluate(() => window.__livelab.app.history!.size)).toBe(undoBefore + 1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => window.__livelab.app.chalk.strokes.length)).toBe(1);
  expect(await page.evaluate(() => window.__livelab.things().map((t) => t!.id))).toContain(box);
  noErrors();
});
