import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { holdPose, twoHandStretch, seq, gap } from '../fixtures/hands';
import type { FakeHandSpec } from '../../src/input/synthHand';

/** Flow 5 (spec 10 §3): every core gesture via fake hands, in one session. */
test('flow 5 · gestures via fake hands', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const L = <T>(fn: () => T) => page.evaluate(fn);
  const play = async (frames: FakeHandSpec[][]) => {
    await page.evaluate((f) => window.__livelab.injectHands(f), seq(gap(100), frames, gap(300)));
    await expect.poll(() => L(() => window.__livelab.handsPlaying()), { timeout: 8000 }).toBe(false);
  };
  const at = { x: 1200, y: 300 };

  // Lock / unlock (palm to camera, held).
  await play(holdPose('palm', at, 1300, { facing: 'camera' }));
  expect(await L(() => window.__livelab.app.input!.recognizer.locked)).toBe(true);
  await play(seq(gap(1400), holdPose('palm', at, 1300, { facing: 'camera' })));
  expect(await L(() => window.__livelab.app.input!.recognizer.locked)).toBe(false);

  // Fist toggles pause (twice).
  const paused = () => L(() => window.__livelab.store.paused.value);
  expect(await paused()).toBe(false);
  await play(holdPose('fist', at, 700));
  expect(await paused()).toBe(true);
  await play(holdPose('fist', at, 700));
  expect(await paused()).toBe(false);

  // Thumbs-up releases a frozen ball.
  const ball = await L(() => window.__livelab.add('ball', 400, 300));
  await page.evaluate((id) => {
    const l = window.__livelab;
    const t = l.app.lab.getThing(id)!;
    l.app.lab.def(t).setProp(t, 'frozen', true, l.app.lab);
  }, ball);
  await play(holdPose('thumbsUp', at, 700));
  await expect
    .poll(async () => (await page.evaluate((i) => window.__livelab.thing(i), ball))!.frozen)
    .toBe(false);
  await expect
    .poll(async () => (await page.evaluate((i) => window.__livelab.thing(i), ball))!.y)
    .toBeGreaterThan(400);

  // Call-me plays an instant replay of that fall.
  await play(holdPose('callMe', at, 700));
  await expect.poll(() => L(() => !!window.__livelab.app.replayer?.active), { timeout: 4000 }).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => L(() => !!window.__livelab.app.replayer?.active)).toBe(false);

  // Peace goes to the next scene.
  const sceneId = () => L(() => window.__livelab.app.scene?.id ?? null);
  await L(() => {
    const a = window.__livelab.app;
    a.scenes!.add('blank');
    a.scenes!.goto(0);
  });
  const first = await sceneId();
  await play(holdPose('peace', at, 700));
  await expect.poll(sceneId).not.toBe(first);

  // Two-hand rotate a ramp by 20° ± 3°.
  const ramp = await L(() => window.__livelab.add('ramp', 800, 500));
  const deg = async () =>
    ((await page.evaluate((i) => window.__livelab.thing(i), ramp))!.angle * 180) / Math.PI;
  const a0 = await deg();
  await play(twoHandStretch({ x: 800, y: 500 }, 320, 320, 0, 20, 900));
  expect(Math.abs((await deg()) - a0 - 20)).toBeLessThanOrEqual(3);
  noErrors();
});
