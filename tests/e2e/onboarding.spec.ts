import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { gap, holdPose, pinchDrag, seq } from '../fixtures/hands';

const TARGET = { x: 1280, y: 750 };
const card = (p: Page) => p.getByRole('region', { name: 'Tutorial' });
const ballPos = (p: Page) =>
  p.evaluate(() => {
    const t = window.__livelab.app.lab.things.find((x) => x.type === 'ball')!;
    return window.__livelab.app.lab.position(t);
  });
const goalDone = (p: Page, id: string) =>
  expect(card(p).locator(`[data-goal="${id}"]`)).toHaveClass(/done/, { timeout: 6000 });

async function mouseDrag(p: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const a = await p.evaluate((q) => window.__livelab.stageToClient(q.x, q.y), from);
  const b = await p.evaluate((q) => window.__livelab.stageToClient(q.x, q.y), to);
  await p.mouse.move(a.x, a.y);
  await p.mouse.down();
  await p.mouse.move(b.x, b.y, { steps: 25 });
  await p.waitForTimeout(150);
  await p.mouse.up();
}

test('onboarding with the mouse: drag, equip, keyboard, done → experiments; scene restored', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page, 'onboarding');
  await expect(card(page)).toContainText('Drag and throw');
  // 1 · drag the ball into the box
  await mouseDrag(page, await ballPos(page), TARGET);
  await expect(card(page)).toContainText('Get equipment', { timeout: 6000 });
  // 2 · hold empty space → menu → Box
  const at = await page.evaluate(() => window.__livelab.stageToClient(700, 300));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await expect.poll(() => page.evaluate(() => window.__livelab.app.menu?.open ?? false)).toBe(true);
  const box = await page.evaluate(() => window.__livelab.menu().entries.find((e) => e.ref === 'box')!);
  const bc = await page.evaluate((q) => window.__livelab.stageToClient(q.x, q.y), box);
  await page.mouse.move(bc.x, bc.y, { steps: 10 });
  await page.mouse.up();
  await expect(card(page)).toContainText('Keyboard', { timeout: 6000 });
  // 3 · Space releases the frozen ball, P pauses, P resumes
  await page.keyboard.press('Space');
  await goalDone(page, 'release');
  await page.keyboard.press('p');
  await page.keyboard.press('p');
  await expect(card(page)).toContainText('Record and shortcuts', { timeout: 6000 });
  await page.getByRole('button', { name: /Done: try an experiment/ }).click();
  await expect(card(page)).toBeHidden();
  expect(await page.evaluate(() => window.__livelab.menu().open)).toBe(true);
  expect(await page.evaluate(() => window.__livelab.app.lab.things.length)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('livelab.onboarded'))).toBe('1');
  noErrors();
});

test('onboarding with fake hands: detect, pinch, equip, lock/unlock, poses, done', async ({ page }) => {
  test.setTimeout(60000);
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('onboarding', { variant: 'hands' }));
  await expect(card(page)).toContainText('Get in the frame');
  const inject = (f: unknown) => page.evaluate((x) => window.__livelab.injectHands(x as never), f);
  const idle = () =>
    expect.poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 8000 }).toBe(false);
  // 1 · a hand appears
  await inject(holdPose('point', { x: 900, y: 400 }, 400));
  await expect(card(page)).toContainText('Pinch to grab', { timeout: 6000 });
  await idle();
  // 2 · pinch the ball into the box
  await page.waitForTimeout(300);
  await inject(pinchDrag(await ballPos(page), TARGET, 900));
  await expect(card(page)).toContainText('Get equipment', { timeout: 6000 });
  await idle();
  // 3 · pinch-hold empty space → menu → Box
  const start = { x: 700, y: 300 };
  await page.evaluate((p) => window.__livelab.openMenu(p.x, p.y), start);
  const box = await page.evaluate(() => window.__livelab.menu().entries.find((x) => x.ref === 'box')!);
  await page.evaluate(() => window.__livelab.app.menu!.close());
  await inject(
    seq(pinchDrag(start, start, 900).slice(0, -2), pinchDrag(start, { x: box.x, y: box.y }, 400).slice(2)),
  );
  await expect(card(page)).toContainText('Gesture lock', { timeout: 6000 });
  await idle();
  // 4 · palm lock, then unlock after the cooldown
  await inject(
    seq(
      holdPose('palm', { x: 900, y: 400 }, 1300, { facing: 'camera' }),
      gap(1400),
      holdPose('palm', { x: 900, y: 400 }, 1300, { facing: 'camera' }),
    ),
  );
  await expect(card(page)).toContainText('Poses', { timeout: 8000 });
  await idle();
  // 5 · pose holds: 👍 releases the ball, ✊ pauses, ✊ again resumes.
  await inject(
    seq(
      holdPose('thumbsUp', { x: 900, y: 400 }, 600),
      gap(800),
      holdPose('fist', { x: 900, y: 400 }, 600),
      gap(800),
      holdPose('fist', { x: 900, y: 400 }, 600),
    ),
  );
  await expect(card(page)).toContainText('Record and shortcuts', { timeout: 6000 });
  await page.getByRole('button', { name: /Done: try an experiment/ }).click();
  await expect(card(page)).toBeHidden();
  noErrors();
});

test('tutorial can be skipped and reopened from Help', async ({ page }) => {
  await openApp(page, 'onboarding');
  await page.getByRole('button', { name: 'Skip tutorial' }).click();
  await expect(card(page)).toBeHidden();
  await page.keyboard.press('Shift+?');
  await page.getByRole('button', { name: /Quick start tutorial/ }).click();
  await expect(card(page)).toBeVisible();
});
