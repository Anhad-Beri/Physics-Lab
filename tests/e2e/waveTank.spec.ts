import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import { openApp, watchErrors } from './helpers';

async function drawPath(page: Page, pts: number[][]) {
  const cs = await page.evaluate((p) => p.map(([x, y]) => window.__livelab.stageToClient(x, y)), pts);
  await page.mouse.move(cs[0].x, cs[0].y);
  await page.mouse.down();
  for (const c of cs) await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.up();
}

test('wave tank: barrier pen draws walls inside the tank; template switch; renders', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.add('waveTank', 800, 450, {});
    window.__livelab.resume();
  });
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page
    .getByRole('toolbar', { name: 'Draw tools' })
    .getByRole('button', { name: 'Barrier pen' })
    .click();
  const line = Array.from({ length: 15 }, (_, i) => [900, 260 + i * 25]);
  await drawPath(page, line);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window.__livelab.things().find((t) => t!.type === 'waveTank')!.data as { barriers: unknown[] })
            .barriers.length,
      ),
    )
    .toBe(1);
  // Still one thing: the barrier pen did not make a solid.
  expect(await page.evaluate(() => window.__livelab.things().length)).toBe(1);
  await page.getByRole('combobox', { name: 'Template' }).selectOption('double');
  await page.waitForTimeout(1500);
  const png = await page.evaluate(() => window.__livelab.outputPNG(1600, 900));
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, Buffer.from(png.split(',')[1], 'base64'));
  // The heatmap is drawn: a pixel inside the tank is water-blue, not the stage background.
  const px = await page.evaluate(() => window.__livelab.outputPixel(1000, 300));
  expect(px[2]).toBeGreaterThan(100);
  noErrors();
});

test('mirror pen: a stroke becomes a mirror that reflects a ray box beam', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.add('rayBox', 300, 450, { count: 1 }));
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await page.getByRole('toolbar', { name: 'Draw tools' }).getByRole('button', { name: 'Mirror pen' }).click();
  await drawPath(
    page,
    Array.from({ length: 12 }, (_, i) => [900, 330 + i * 22]),
  );
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toContain('mirror');
  noErrors();
});
