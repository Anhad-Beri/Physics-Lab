import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('camera mode with the fake camera: tracking loads locally and runs without errors', async ({ page }) => {
  test.setTimeout(90_000);
  const noErrors = watchErrors(page);
  const remote: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.hostname !== 'localhost') remote.push(r.url());
  });
  await openApp(page);
  const res = await page.evaluate(() => window.__livelab.startCamera());
  expect(res).toBe('ok');
  await expect
    .poll(() => page.evaluate(() => window.__livelab.cameraState().detections as number), { timeout: 30_000 })
    .toBeGreaterThan(5);
  const st = await page.evaluate(() => window.__livelab.cameraState());
  console.log(JSON.stringify(st));
  expect(st.ready).toBe(true);
  expect(st.tracking).toBe('ready');
  expect(remote).toEqual([]);
  noErrors();
});
