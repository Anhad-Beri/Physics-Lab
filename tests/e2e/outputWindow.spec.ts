import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('output window: the OBS guide opens a clean popup that shows output frames', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const l = window.__livelab;
    l.app.lab.clear();
    l.add('ball', 800, 300, {});
  });
  await page.getByRole('button', { name: 'Help' }).click();
  await page.getByRole('button', { name: /Zoom \/ Meet \/ Teams/ }).click();
  const guide = page.getByRole('dialog', { name: 'Use LiveLab in video calls' });
  await expect(guide).toBeVisible();
  const [popup] = await Promise.all([
    page.context().waitForEvent('page'),
    guide.getByRole('button', { name: /Open output window/ }).click(),
  ]);
  await popup.waitForLoadState();
  expect(new URL(popup.url()).searchParams.has('output')).toBe(true);
  await expect(popup).toHaveTitle('LiveLab Output');
  // Frames arrive: the video has the output size and keeps advancing.
  await expect
    .poll(() => popup.evaluate(() => document.querySelector('video')?.videoWidth ?? 0), { timeout: 15_000 })
    .toBe(1280);
  const t0 = await popup.evaluate(() => document.querySelector('video')!.currentTime);
  await expect
    .poll(() => popup.evaluate(() => document.querySelector('video')!.currentTime), { timeout: 10_000 })
    .toBeGreaterThan(t0);
  // It shows the stage (not black) and no HTML UI.
  const lit = await popup.evaluate(() => {
    const v = document.querySelector('video')!;
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 90;
    const g = c.getContext('2d')!;
    g.drawImage(v, 0, 0, 160, 90);
    const d = g.getImageData(0, 0, 160, 90).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 40) n++;
    return n;
  });
  expect(lit).toBeGreaterThan(50);
  expect(await popup.locator('button, nav, [role=dialog]').count()).toBe(0);
  await expect(guide.getByRole('button', { name: /Output window open/ })).toBeVisible();
  // Closing the popup stops the stream.
  await popup.close();
  await expect
    .poll(() => page.evaluate(() => window.__livelabOutput?.stream ?? null), { timeout: 5000 })
    .toBeNull();
  noErrors();
});
