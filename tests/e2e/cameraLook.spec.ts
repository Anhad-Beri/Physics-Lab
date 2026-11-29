import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

/** A stand-in camera: left half red, right half blue, at a given level (dark room = low). */
async function stubCamera(page: Page, level: number) {
  await page.evaluate((lv) => {
    const cam = document.createElement('canvas');
    cam.width = 1280;
    cam.height = 720;
    const g = cam.getContext('2d')!;
    g.fillStyle = `rgb(${lv},0,0)`;
    g.fillRect(0, 0, 640, 720);
    g.fillStyle = `rgb(0,0,${lv})`;
    g.fillRect(640, 0, 640, 720);
    const app = window.__livelab.app;
    (app as unknown as { camera: unknown }).camera = { ready: true, video: cam, size: { w: 1280, h: 720 } };
    window.__livelab.pause();
    app.lab.clear();
  }, level);
}

const out = (page: Page, x: number, y: number) =>
  page.evaluate(([a, b]) => window.__livelab.outputPixel(a, b), [x, y]);
/** The window preview's pixel at the same stage point. */
const preview = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([sx, sy]) =>
      new Promise<number[]>((resolve) =>
        requestAnimationFrame(() => {
          const app = window.__livelab.app;
          const c = app.stageCanvas!;
          const p = app.view.toTarget({ x: sx, y: sy });
          resolve([...c.getContext('2d')!.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data]);
        }),
      ),
    [x, y],
  );
const set = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate((p) => window.__livelab.updateSettings('display', p as never), patch);

test('mirror and lighting apply to both the preview and the output', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await stubCamera(page, 200);
  // Mirror on (default): the camera's left (red) shows on the right.
  await set(page, { mirror: true });
  expect((await out(page, 200, 300))[2]).toBeGreaterThan(100);
  expect((await preview(page, 200, 300))[2]).toBeGreaterThan(100);
  await set(page, { mirror: false });
  expect((await out(page, 200, 300))[0]).toBeGreaterThan(100);
  expect((await preview(page, 200, 300))[0]).toBeGreaterThan(100);
  // Manual lighting: brighter camera in both.
  const r0 = (await out(page, 200, 300))[0];
  await set(page, { lighting: { mode: 'manual', brightness: 1.25, contrast: 1, saturation: 1 } });
  const r1 = (await out(page, 200, 300))[0];
  expect(r1).toBeGreaterThan(r0 + 20);
  expect((await preview(page, 200, 300))[0]).toBeGreaterThan(r0 + 20);
  await set(page, { lighting: { mode: 'off', brightness: 1, contrast: 1, saturation: 1 } });
  noErrors();
});

test('auto lighting lifts a dark camera', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await stubCamera(page, 60);
  await set(page, { mirror: false, lighting: { mode: 'off', brightness: 1, contrast: 1, saturation: 1 } });
  const dark = (await out(page, 200, 300))[0];
  await set(page, { lighting: { mode: 'auto', brightness: 1, contrast: 1, saturation: 1 } });
  await expect
    .poll(async () => (await out(page, 200, 300))[0], { timeout: 5000 })
    .toBeGreaterThan(dark * 1.6);
  await set(page, { mirror: true, lighting: { mode: 'off', brightness: 1, contrast: 1, saturation: 1 } });
  noErrors();
});

test('left-handed mode moves the side panel to the left and the bubble to the bottom-left', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.updateSettings('hands', { leftHanded: true }));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains('left-handed')))
    .toBe(true);
  const [right, stage] = await page.evaluate(() => [
    document.querySelector('.slot-right')!.getBoundingClientRect().left,
    document.querySelector('.stage-wrap')!.getBoundingClientRect().left,
  ]);
  expect(right).toBeLessThanOrEqual(stage);
  expect(await page.evaluate(() => window.__livelab.app.bubbleCorner)).toBe('bl');
  await page.evaluate(() => window.__livelab.updateSettings('hands', { leftHanded: false }));
  expect(await page.evaluate(() => window.__livelab.app.bubbleCorner)).toBe('br');
  noErrors();
});
