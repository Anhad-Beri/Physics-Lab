import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { pinchDrag, holdPose, seq } from '../fixtures/hands';

const count = (page: Page, type: string) =>
  page.evaluate((t) => window.__livelab.things().filter((x) => x!.type === t).length, type);

test('mouse: hold on empty space opens the menu, slide-release on Box spawns a box', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const c = await page.evaluate(() => window.__livelab.stageToClient(800, 400));
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.__livelab.menu().open), { timeout: 3000 }).toBe(true);
  const box = await page.evaluate(() => {
    const e = window.__livelab.menu().entries.find((x) => x.ref === 'box')!;
    return window.__livelab.stageToClient(e.x, e.y);
  });
  await page.mouse.move(box.x, box.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => count(page, 'box')).toBe(1);
  expect(await page.evaluate(() => window.__livelab.menu().open)).toBe(false);
  noErrors();
});

test('mouse: E opens the menu, click a category then an item', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('e');
  await expect.poll(() => page.evaluate(() => window.__livelab.menu().open)).toBe(true);
  const clickEntry = async (pred: string) => {
    const p = await page.evaluate((ref) => {
      const e = window.__livelab.menu().entries.find((x) => x.ref === ref)!;
      return window.__livelab.stageToClient(e.x, e.y);
    }, pred);
    await page.mouse.click(p.x, p.y);
  };
  await clickEntry('objects');
  await expect.poll(() => page.evaluate(() => window.__livelab.menu().page)).toBe('objects');
  await clickEntry('box');
  await expect.poll(() => count(page, 'box')).toBe(1);
  // Under full-suite load the key events can lag a frame: wait for each state instead of assuming it.
  await page.keyboard.press('e');
  await expect.poll(() => page.evaluate(() => window.__livelab.menu().open)).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__livelab.menu().open)).toBe(false);
});

test('fake hands: pinch-hold opens the menu, slide to Box and release spawns a box', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.openMenu(800, 450));
  const box = await page.evaluate(() => window.__livelab.menu().entries.find((x) => x.ref === 'box')!);
  await page.evaluate(() => window.__livelab.app.menu!.close());
  const start = { x: 800, y: 450 };
  // Pinch and hold still (> 550 ms) on empty space, then slide to Box and open the hand.
  const frames = seq(
    pinchDrag(start, start, 900).slice(0, -2),
    pinchDrag(start, { x: box.x, y: box.y }, 400).slice(2),
  );
  await page.evaluate((f) => window.__livelab.playHands(f), frames);
  await expect.poll(() => count(page, 'box'), { timeout: 5000 }).toBe(1);
  noErrors();
});

test('fake hands: dwell on a menu item for 900 ms picks it', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.openMenu(800, 450));
  const ball = await page.evaluate(() => window.__livelab.menu().entries.find((x) => x.ref === 'ball')!);
  await page.evaluate(
    (f) => window.__livelab.playHands(f),
    holdPose('point', { x: ball.x, y: ball.y }, 1300),
  );
  await expect.poll(() => count(page, 'ball'), { timeout: 5000 }).toBe(1);
});

test('fake hands: pinch over an HTML button clicks it', async ({ page }) => {
  await openApp(page);
  // The stage-space point that lands on the toolbar Pause button.
  const p = await page.evaluate(() => {
    const r = document.querySelector('[data-cmd="pause"]')!.getBoundingClientRect();
    const app = window.__livelab.app;
    return app.input!.clientToStage({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  });
  await page.evaluate((f) => window.__livelab.playHands(f), pinchDrag(p, p, 120));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.getState().paused), { timeout: 3000 })
    .toBe(true);
});

test('mechanics menu: Rope hangs a ball; Rod too (T097)', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.lab.clear());
  for (const item of ['rope', 'rod']) {
    await page.evaluate(() => window.__livelab.openMenu(800, 450));
    const click = async (ref: string) => {
      const p = await page.evaluate((r) => {
        const e = window.__livelab.menu().entries.find((x) => x.ref === r)!;
        return window.__livelab.stageToClient(e.x, e.y);
      }, ref);
      await page.mouse.click(p.x, p.y);
    };
    await click('mechanics');
    await expect.poll(() => page.evaluate(() => window.__livelab.menu().page)).toBe('mechanics');
    await page.waitForTimeout(250);
    await click(item);
    await expect.poll(() => count(page, item)).toBe(1);
  }
  expect(await count(page, 'ball')).toBe(2);
  noErrors();
});
