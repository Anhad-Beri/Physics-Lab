import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

const live = (p: import('@playwright/test').Page, id: string) =>
  p.evaluate((i) => {
    const b = window.__livelab.app.lab.getThing(i)!.bodies[0];
    return { x: b.position.x, y: b.position.y, a: b.angle, vx: b.velocity.x, vy: b.velocity.y };
  }, id);

test('instant replay: Q plays the last seconds with a badge; the live state is unchanged after it', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 400, 150, { v: { x: 4, y: 0 } }));
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__livelab.pause());
  const before = await live(page, id);
  await page.keyboard.press('q');
  await expect(page.getByRole('button', { name: 'Instant replay' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  const during = await live(page, id);
  expect(Math.hypot(during.x - before.x, during.y - before.y)).toBeGreaterThan(20);
  // Q again stops it: back to the exact paused live state.
  await page.keyboard.press('q');
  await expect(page.getByRole('button', { name: 'Instant replay' })).toHaveAttribute('aria-pressed', 'false');
  expect(await live(page, id)).toEqual(before);
  // A full replay (sped up for the test) also ends on the live state.
  await page.getByRole('button', { name: 'Instant replay' }).click();
  await page.evaluate(() => (window.__livelab.app.replayer!.speed = 4));
  await expect(page.getByRole('button', { name: 'Instant replay' })).toHaveAttribute(
    'aria-pressed',
    'false',
    { timeout: 5000 },
  );
  expect(await live(page, id)).toEqual(before);
  expect(await page.evaluate(() => window.__livelab.store.paused.value)).toBe(true);
  noErrors();
});

test('scrubber: drag back while paused, Resume from here, undo', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 300, 200, { v: { x: 5, y: -3 } }));
  await page.waitForTimeout(1500);
  await page.keyboard.press('p');
  const scrubber = page.getByRole('group', { name: 'Replay scrubber' });
  await expect(scrubber).toBeVisible();
  const before = await live(page, id);
  const slider = scrubber.getByRole('slider', { name: 'Replay time' });
  await slider.focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
  await expect(scrubber.getByRole('button', { name: /Resume from here/ })).toBeVisible();
  const mid = await live(page, id);
  expect(Math.hypot(mid.x - before.x, mid.y - before.y)).toBeGreaterThan(5);
  await scrubber.getByRole('button', { name: /Resume from here/ }).click();
  await expect.poll(() => page.evaluate(() => window.__livelab.store.paused.value)).toBe(false);
  await page.keyboard.press('p');
  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => {
      const s = await page.evaluate((i) => window.__livelab.thing(i)!, id);
      return Math.hypot(s.x - before.x, s.y - before.y);
    })
    .toBeLessThan(1);
  // Back to live restores the paused state.
  await page.keyboard.press('p');
  await page.waitForTimeout(400);
  await page.keyboard.press('p');
  const now = await live(page, id);
  await slider.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  await scrubber.getByRole('button', { name: 'Back to live' }).click();
  expect(await live(page, id)).toEqual(now);
  noErrors();
});
