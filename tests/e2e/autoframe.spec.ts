import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('auto-framing with the fake camera: detector runs; a face crops the teacher layout', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const noErrors = watchErrors(page);
  await openApp(page);
  expect(await page.evaluate(() => window.__livelab.startCamera())).toBe('ok');
  await expect
    .poll(() => page.evaluate(() => !!window.__livelab.app.camera?.ready), { timeout: 30_000 })
    .toBe(true);
  await page.evaluate(() => {
    window.__livelab.updateSettings('display', { autoFrame: true });
    window.__livelab.app.commands.run('layout', { layout: 'teacher' });
  });
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.autoFrame?.detections ?? 0), { timeout: 90_000 })
    .toBeGreaterThan(0);
  // The fake camera has no face → whole frame. Feeding a face zooms toward it (smoothly).
  await page.evaluate(() => {
    const a = window.__livelab.app.autoFrame!;
    // Keep feeding a face (the fake camera itself has none for the detector to find).
    (window as unknown as { __feed: number }).__feed = window.setInterval(
      () => a.feed({ x: 0.65, y: 0.15, w: 0.1, h: 0.12 }),
      50,
    );
  });
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.autoFrame!.framer.current.zoom), { timeout: 45_000 })
    .toBeGreaterThan(1.8);
  expect((await page.evaluate(() => window.__livelab.outputPNG(320, 180))).length).toBeGreaterThan(1000);
  await page.evaluate(() => {
    window.clearInterval((window as unknown as { __feed: number }).__feed);
    window.__livelab.updateSettings('display', { autoFrame: false });
  });
  noErrors();
});
