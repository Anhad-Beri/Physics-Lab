import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

const tool = (p: import('@playwright/test').Page) => p.evaluate(() => window.__livelab.store.tool.value);

test('draw tools switch via the toolbar and keys D/C/X/M, Escape → grab', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await expect(page.getByRole('toolbar', { name: 'Draw tools' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect.poll(() => tool(page)).toBe('solid');
  const bar = page.getByRole('toolbar', { name: 'Draw tools' });
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Shape' }).click();
  await expect.poll(() => tool(page)).toBe('shape');
  await expect(bar.getByRole('button', { name: 'Shape' })).toHaveAttribute('aria-pressed', 'true');
  await bar.getByRole('radio', { name: 'yellow' }).click();
  await expect(bar.getByRole('radio', { name: 'yellow' })).toHaveAttribute('aria-checked', 'true');
  await page
    .locator('canvas.stage')
    .first()
    .focus()
    .catch(() => {});
  await page.keyboard.press('Escape');
  await expect.poll(() => tool(page)).toBe('grab');
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('c');
  await expect.poll(() => tool(page)).toBe('chalk');
  await page.keyboard.press('x');
  await expect.poll(() => tool(page)).toBe('eraser');
  await page.keyboard.press('d');
  // Eraser isn't in the D cycle, so D goes to Solid and then cycles.
  await expect.poll(() => tool(page)).toBe('solid');
  await page.keyboard.press('d');
  await expect.poll(() => tool(page)).toBe('shape');
  await page.keyboard.press('m');
  await expect.poll(() => tool(page)).toBe('measure');
  await page.keyboard.press('Escape');
  await expect.poll(() => tool(page)).toBe('grab');
  // Equip menu → Draw category → Chalk
  await page.evaluate(() => {
    window.__livelab.app.commands.run('menu');
  });
  const ok = await page.evaluate(() => {
    const m = window.__livelab.app.menu!;
    const cat = m.entries().find((e) => e.kind === 'category' && e.ref === 'draw')!;
    m.choose(cat);
    const chalk = m.entries().find((e) => e.ref === 'chalk')!;
    m.choose(chalk);
    return true;
  });
  expect(ok).toBe(true);
  await expect.poll(() => tool(page)).toBe('chalk');
  noErrors();
});

test('a drag with a draw tool draws a live preview and does not grab things', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'solid' }));
  const box = await page.locator('canvas').first().boundingBox();
  await page.mouse.move(box!.x + box!.width * 0.3, box!.y + box!.height * 0.3);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++)
    await page.mouse.move(box!.x + box!.width * (0.3 + i * 0.02), box!.y + box!.height * 0.3);
  const active = await page.evaluate(() => window.__livelab.app.drawTools!.get('solid')!.capture.active);
  expect(active).toBe(true);
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.drawTools!.get('solid')!.capture.active))
    .toBe(false);
});

test('laser: trail follows the mouse, expires, is never stored, does not grab', async ({ page }) => {
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 800, 400, { hover: true }));
  await page.keyboard.press('d');
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'laser' }));
  const c = await page.evaluate(() => window.__livelab.stageToClient(800, 400));
  await page.mouse.move(c.x - 100, c.y);
  await page.mouse.down();
  for (let i = 0; i <= 10; i++) await page.mouse.move(c.x - 100 + i * 20, c.y);
  await page.mouse.up();
  expect(await page.evaluate(() => window.__livelab.app.laser!.empty)).toBe(false);
  expect(await page.evaluate(() => window.__livelab.serializeScene().strokes)).toEqual([]);
  expect(await page.evaluate((i) => window.__livelab.thing(i)!.hover, id)).toBe(true);
  // Mouse off the stage: the trail fades out within 0.8 s.
  await page.mouse.move(2, 2);
  await page.evaluate(() => window.__livelab.app.commands.run('tool', { tool: 'grab' }));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.laser!.empty), { timeout: 3000 })
    .toBe(true);
});
