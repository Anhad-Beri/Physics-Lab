import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from '../helpers';
import { holdPose, seq, gap } from '../../fixtures/hands';

test('cursor styles render in the output; "show in recording" off removes them (visual)', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(async () => {
    const l = window.__livelab;
    l.pause();
    l.app.lab.clear();
    l.app.select(null);
    await document.fonts.ready;
  });
  const hash = () => page.evaluate(() => window.__livelab.outputHash(800, 450));
  const set = (patch: Record<string, unknown>) =>
    page.evaluate((p) => window.__livelab.updateSettings('display', p as never), patch);
  // A still, open (non-pinching, non-lock) hand for a few seconds.
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    seq(gap(50), holdPose('none', { x: 800, y: 450 }, 3000)),
  );
  await expect.poll(() => page.evaluate(() => window.__livelab.app.input!.frames.length)).toBe(1);
  const seen: Record<string, string> = {};
  let ringPng = '';
  for (const style of ['ring', 'dot', 'glow', 'hidden']) {
    await set({ cursorStyle: style, cursorInRecording: true });
    seen[style] = await hash();
    if (style === 'ring') ringPng = await page.evaluate(() => window.__livelab.outputPNG(800, 450));
  }
  await set({ cursorStyle: 'ring', cursorInRecording: false });
  const off = await hash();
  expect(await page.evaluate(() => window.__livelab.handsPlaying())).toBe(true);
  // Baseline once the hand has left.
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 10_000 })
    .toBe(false);
  await expect.poll(() => page.evaluate(() => window.__livelab.app.input!.frames.length)).toBe(0);
  const none = await hash();
  // Each visible style draws something different; hidden and "not in recording" draw nothing.
  expect(new Set([seen.ring, seen.dot, seen.glow, none]).size).toBe(4);
  expect(seen.hidden).toBe(none);
  expect(off).toBe(none);
  // The ring as a snapshot.
  await set({ cursorStyle: 'ring', cursorInRecording: true });
  expect(Buffer.from(ringPng.split(',')[1], 'base64')).toMatchSnapshot('cursor-ring.png', {
    maxDiffPixelRatio: 0.005,
  });
  noErrors();
});
