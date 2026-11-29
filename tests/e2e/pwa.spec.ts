import { test, expect } from '@playwright/test';

test('production build: service worker, manifest, "Offline ready", offline reload loads the app', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await page.goto('/?mouse');
  await expect(page.locator('#stage')).toBeVisible();
  // Manifest with icons.
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
    return href ? (await fetch(href)).json() : null;
  });
  expect(manifest?.name).toBe('LiveLab');
  expect(manifest?.icons?.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
  // SW installed and controlling (autoUpdate → clientsClaim).
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20000 })
    .toBe(true);
  await expect(page.locator('.toast')).toContainText('Offline ready', { timeout: 20000 });
  // Offline reload.
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#stage')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Toolbar' })).toBeVisible();
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.waitForTimeout(500);
  expect(errs).toEqual([]);
  await context.setOffline(false);
});
