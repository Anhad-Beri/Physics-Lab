import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('solid pen: a drawn slope becomes a track; a ball rolls down it', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__livelab.store.tool.value)).toBe('solid');
  // A curved slope (a straight line would snap to a platform).
  const pts = Array.from({ length: 16 }, (_, i) => [
    300 + i * 50,
    300 + i * 25 + 160 * Math.sin((i / 15) * Math.PI),
  ]);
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
  const k = (ball.x - 300) / 50;
  expect(ball.y).toBeLessThan(300 + k * 25 + 160 * Math.sin((k / 15) * Math.PI));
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

test('shape tool: a drawn circle snaps to a ball with an Undo snap chip; U keeps the drawing', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'shape' }));
  const circle = Array.from({ length: 33 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return [800 + 60 * Math.cos(a), 350 + 60 * Math.sin(a)];
  });
  await drawPath(page, circle);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toEqual(['ball']);
  const chip = page.getByRole('status').filter({ hasText: 'Snapped to ball' });
  await expect(chip).toBeVisible();
  await page.keyboard.press('u');
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toEqual(['blob']);
  await expect(chip).toHaveCount(0);
  // A drawn rectangle → box.
  const rect = [
    [1100, 250],
    [1260, 250],
    [1260, 350],
    [1100, 350],
    [1100, 250],
  ];
  const denseRect = rect
    .slice(1)
    .flatMap((b, i) =>
      Array.from({ length: 20 }, (_, k) => [
        rect[i][0] + ((b[0] - rect[i][0]) * k) / 20,
        rect[i][1] + ((b[1] - rect[i][1]) * k) / 20,
      ]),
    );
  await drawPath(page, [...denseRect, [1102, 252]]);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toContain('box');
  // A drawn triangle with a level base → ramp.
  // Real strokes are dense: interpolate along the edges (a 4-point path gets rounded off by smoothing).
  const tri = [
    [400, 700],
    [800, 700],
    [800, 470],
    [400, 700],
  ];
  const dense = tri
    .slice(1)
    .flatMap((b, i) =>
      Array.from({ length: 20 }, (_, k) => [
        tri[i][0] + ((b[0] - tri[i][0]) * k) / 20,
        tri[i][1] + ((b[1] - tri[i][1]) * k) / 20,
      ]),
    );
  await drawPath(page, [...dense, [404, 698]]);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toContain('ramp');
  noErrors();
});

test('container pen: draw a cup, Fill with balls from the properties panel', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('toolbar', { name: 'Draw tools' }).getByRole('button', { name: 'Container' }).click();
  const u = Array.from({ length: 25 }, (_, i) => {
    const a = Math.PI - (i / 24) * Math.PI;
    return [800 + 220 * Math.cos(a), 350 + 220 * Math.sin(a)];
  });
  await drawPath(page, u);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toEqual(['container']);
  await page.getByRole('button', { name: /Fill with balls/ }).click();
  const n = await page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'ball').length);
  expect(n).toBeGreaterThanOrEqual(10);
  expect(n).toBeLessThanOrEqual(30);
  await page.evaluate(() => {
    window.__livelab.pause();
    window.__livelab.step(180);
  });
  const inside = await page.evaluate(() =>
    window.__livelab
      .things()
      .filter((t) => t!.type === 'ball')
      .every((b) => Math.hypot(b!.x - 800, b!.y - 350) < 220),
  );
  expect(inside).toBe(true);
  // Undo removes the whole fill in one step.
  await page.keyboard.press('Control+z');
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'ball').length))
    .toBe(0);
  noErrors();
});
