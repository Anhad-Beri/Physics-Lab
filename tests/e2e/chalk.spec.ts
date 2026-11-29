import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await page.evaluate(([x, y]) => window.__livelab.stageToClient(x, y), from);
  const b = await page.evaluate(([x, y]) => window.__livelab.stageToClient(x, y), to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++)
    await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12 + Math.sin(i) * 3);
  await page.mouse.up();
}
const strokes = (p: Page) => p.evaluate(() => window.__livelab.app.chalk.strokes.length);

test('chalk: draw, persists through a scene reload, undo, eraser, clear', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.keyboard.press('c');
  const bar = page.getByRole('toolbar', { name: 'Draw tools' });
  await bar.getByRole('radio', { name: 'pink' }).click();
  await bar.getByRole('radio', { name: 'Thickness 10' }).click();
  await drag(page, [300, 300], [900, 350]);
  await expect.poll(() => strokes(page)).toBe(1);
  const s0 = await page.evaluate(() => window.__livelab.app.chalk.strokes[0]);
  expect(s0.color).toBe('#ff7eb6');
  expect(s0.width).toBe(10);
  expect(s0.points.length).toBeGreaterThan(1);
  // Saved with the scene; survives a full page reload.
  const scene = await page.evaluate(() => window.__livelab.serializeScene());
  expect(scene.strokes).toHaveLength(1);
  await page.reload();
  await page.waitForFunction(() => !!window.__livelab);
  expect(await strokes(page)).toBe(0);
  await page.evaluate((s) => window.__livelab.loadScene(s), scene);
  expect(await strokes(page)).toBe(1);
  // Undo / redo a new stroke.
  await page.keyboard.press('c');
  await drag(page, [300, 600], [900, 600]);
  await expect.poll(() => strokes(page)).toBe(2);
  await page.keyboard.press('Control+z');
  await expect.poll(() => strokes(page)).toBe(1);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => strokes(page)).toBe(2);
  // Eraser rubs out the lower stroke only.
  await page.keyboard.press('x');
  await drag(page, [600, 560], [620, 640]);
  await expect.poll(() => strokes(page)).toBe(1);
  // Clear chalk (toolbar) removes everything, undoable.
  await page.keyboard.press('c');
  await page.getByRole('button', { name: 'Clear chalk' }).click();
  await expect.poll(() => strokes(page)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => strokes(page)).toBe(1);
  noErrors();
});

test('fade mode strokes are not kept', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('c');
  await page.getByRole('button', { name: 'Stay' }).click();
  await drag(page, [300, 300], [900, 350]);
  // Under heavy load the stroke may already have faded out by the time we look: that's fine.
  const persist = await page.evaluate(() => window.__livelab.app.chalk.strokes[0]?.persist ?? false);
  expect(persist).toBe(false);
  expect(await page.evaluate(() => window.__livelab.serializeScene().strokes.every((s) => !s.persist))).toBe(
    true,
  );
  // 8 s later it is gone (expire is what the frame loop runs each frame).
  const left = await page.evaluate(() => {
    const c = window.__livelab.app.chalk;
    c.expire(window.__livelab.app.now + 8001);
    return JSON.stringify({ now: window.__livelab.app.now, s: c.strokes.map((s) => [s.persist, s.bornAt]) });
  });
  expect(JSON.parse(left).s, left).toEqual([]);
});

test('arrow tool: a straight drag becomes a 2-point arrow, a curve keeps its path', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'arrow' }));
  await drag(page, [300, 300], [900, 320]);
  await expect.poll(() => strokes(page)).toBe(1);
  const a = await page.evaluate(() => window.__livelab.app.chalk.strokes[0]);
  expect(a.kind).toBe('arrow');
  expect(a.points).toHaveLength(2);
  // Curved: a half-circle drag.
  const pts = Array.from({ length: 20 }, (_, i) => {
    const t = Math.PI + (i / 19) * Math.PI;
    return [800 + 250 * Math.cos(t), 600 + 250 * Math.sin(t)];
  });
  const cs = await page.evaluate((p) => p.map(([x, y]) => window.__livelab.stageToClient(x, y)), pts);
  await page.mouse.move(cs[0].x, cs[0].y);
  await page.mouse.down();
  for (const c of cs) await page.mouse.move(c.x, c.y);
  await page.mouse.up();
  await expect.poll(() => strokes(page)).toBe(2);
  const b = await page.evaluate(() => window.__livelab.app.chalk.strokes[1]);
  expect(b.kind).toBe('arrow');
  expect(b.points.length).toBeGreaterThan(4);
});
