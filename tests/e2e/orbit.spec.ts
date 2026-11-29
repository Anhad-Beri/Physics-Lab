import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('orbit sandbox: g goes to 0; drag from empty space launches a satellite with a trail', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.add('orbit', 800, 430, {});
    window.__livelab.resume();
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.app.lab.world.g)).toBe(0);
  const [a, b] = await page.evaluate(() => [
    window.__livelab.stageToClient(800, 130),
    window.__livelab.stageToClient(1000, 130),
  ]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().filter((t) => t!.name === 'Satellite').length))
    .toBe(1);
  // The drag vector is the velocity: 2 m/s to the right.
  const v = await page.evaluate(() => {
    const s = window.__livelab.app.lab.things.find((t) => t.name === 'Satellite')!;
    return { x: (s.bodies[0].velocity.x * 60) / 100, y: (s.bodies[0].velocity.y * 60) / 100 };
  });
  expect(Math.hypot(v.x, v.y)).toBeGreaterThan(1.8);
  expect(Math.hypot(v.x, v.y)).toBeLessThan(2.2);
  // It orbits: after a while it is still about 3 m from the planet.
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const s = window.__livelab.app.lab.things.find((t) => t.name === 'Satellite')!;
    const p = s.bodies[0].position;
    return Math.hypot(p.x - 800, p.y - 430) / 100;
  });
  expect(r).toBeGreaterThan(2.7);
  expect(r).toBeLessThan(3.3);
  noErrors();
});
