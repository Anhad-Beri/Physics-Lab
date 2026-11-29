import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

const balls = (page: Page) =>
  page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'ball').length);

test('launcher fires with Space, the Fire button and a tap on the barrel', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => {
    const l = window.__livelab;
    l.app.lab.clear();
    l.resume();
    return l.add('launcher', 300, 860, { angle: 45, v0: 8 });
  });
  // Space: nothing frozen, so it fires.
  await page.locator('#stage').click({ position: { x: 5, y: 5 } });
  // That click reaches the input pipeline as a tap on empty space on the next frame (deselecting):
  // let it land before selecting the launcher below.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.keyboard.press('Space');
  await expect.poll(() => balls(page), { timeout: 15_000 }).toBe(1);
  // The props panel Fire button.
  await page.evaluate((i) => window.__livelab.select(i), id);
  await page.getByRole('button', { name: /Fire/ }).click();
  await expect.poll(() => balls(page), { timeout: 15_000 }).toBe(2);
  // Tap on the barrel (mouse click).
  // (Wait until the last shot has cleared the muzzle so the click hits the barrel, not the ball.)
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Math.min(
            ...window.__livelab
              .things()
              .filter((t) => t!.type === 'ball')
              .map((t) => t!.x),
          ),
        ),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(450);
  const p = await page.evaluate(() => window.__livelab.stageToClient(300 + 40, 860 - 34 - 40));
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => balls(page), { timeout: 15_000 }).toBe(3);
  // The ball flies along the preview: lands near R ≈ 6.5 m to the right.
  await page.waitForTimeout(2000);
  const xs = await page.evaluate(() =>
    window.__livelab
      .things()
      .filter((t) => t!.type === 'ball')
      .map((t) => t!.x),
  );
  expect(Math.max(...xs)).toBeGreaterThan(300 + 500);
  noErrors();
});
