import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('manual tick mode advances fixed steps deterministically', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page, 'manual=1');
  const r = await page.evaluate(() => {
    const api = window.__livelab;
    const id = api.add('ball', 800, 300);
    api.tick(1000 / 60, 60);
    const s = api.getState();
    return { steps: s.steps as number, y: api.thing(id)!.y };
  });
  expect(r.steps).toBeGreaterThanOrEqual(59);
  expect(r.steps).toBeLessThanOrEqual(61);
  expect(r.y).toBeGreaterThan(300);
  noErrors();
});

test('runs near 60 fps with 30 objects', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++)
      window.__livelab.add(i % 2 ? 'ball' : 'box', 100 + (i % 10) * 140, 150 + Math.floor(i / 10) * 150);
  });
  await page.waitForTimeout(2200);
  const st = await page.evaluate(() => ({
    fps: window.__livelab.getState().fps as number,
    ...window.__livelab.stats(),
  }));
  console.log(
    `fps=${st.fps} frameMs=${st.frameMs.toFixed(2)} stepMs=${st.stepMs.toFixed(2)} renderMs=${st.renderMs.toFixed(2)}`,
  );
  expect(st.fps).toBeGreaterThanOrEqual(50);
  expect(st.frameMs).toBeLessThan(16);
  noErrors();
});

test('a throwing layer does not stop the loop', async ({ page }) => {
  await openApp(page, 'manual=1');
  const steps = await page.evaluate(() => {
    const api = window.__livelab;
    api.app.addLayer({
      name: 'boom',
      order: 55,
      draw: () => {
        throw new Error('boom');
      },
    });
    api.tick(1000 / 60, 10);
    return api.getState().steps as number;
  });
  expect(steps).toBeGreaterThanOrEqual(9);
});
