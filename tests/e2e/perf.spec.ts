import { test, expect, type Page } from '@playwright/test';
import { openApp } from './helpers';

/** Spec 10 §4: 50 dynamic bodies + trails + 2 graphs; 300 frames (physics + render) < 10 ms mean. */
async function busyScene(page: Page) {
  await page.evaluate(() => {
    const L = window.__livelab;
    for (let i = 0; i < 50; i++)
      L.add(i % 2 ? 'ball' : 'box', 200 + (i % 10) * 120, 100 + Math.floor(i / 10) * 80);
    L.select(L.app.lab.things[0].id);
    L.runText('trails on');
    L.runText('graph velocity');
    L.runText('graph energy');
    L.tick(1000 / 60, 120); // settle into the contact-heavy state
  });
}

test('perf: 50 bodies + trails + 2 graphs, 300 frames: mean frame < 10 ms', async ({ page }) => {
  await openApp(page);
  await busyScene(page);
  // rAF-paced like the app: each frame is presented before the next. (Also logged: a tight
  // synchronous loop never presents, so Chromium batches canvas work and stalls periodically.)
  const r = await page.evaluate(async () => {
    const L = window.__livelab;
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      await new Promise((res) => requestAnimationFrame(res));
      const t0 = performance.now();
      L.tick(1000 / 60);
      times.push(performance.now() - t0);
    }
    const t0 = performance.now();
    L.tick(1000 / 60, 300);
    const sync = (performance.now() - t0) / 300;
    times.sort((a, b) => a - b);
    return {
      mean: times.reduce((a, b) => a + b, 0) / times.length,
      p95: times[Math.floor(times.length * 0.95)],
      sync,
      things: L.app.lab.things.length,
    };
  });
  console.log(
    `[perf] frame (physics + render), 50 bodies + trails + 2 graphs: mean ${r.mean.toFixed(2)} ms, p95 ${r.p95.toFixed(2)} ms (unpresented sync loop: ${r.sync.toFixed(2)} ms)`,
  );
  expect(r.things).toBeGreaterThanOrEqual(50);
  expect(r.mean).toBeLessThan(10);
});

test('perf: no memory growth > 50 MB over a 2-minute stepped run', async ({ page }) => {
  // The assertion is about memory, not speed: allow a slow machine to finish the 7200 frames.
  test.setTimeout(300000);
  await openApp(page);
  await busyScene(page);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6;
  };
  const before = await heap();
  // 2 minutes of simulated time (7200 frames at 60 fps), in chunks.
  for (let i = 0; i < 12; i++) await page.evaluate(() => window.__livelab.tick(1000 / 60, 600));
  const after = await heap();
  console.log(`[perf] heap: ${before.toFixed(1)} MB → ${after.toFixed(1)} MB after 2 min stepped`);
  expect(after - before).toBeLessThan(50);
});
