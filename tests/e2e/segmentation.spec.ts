import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('segmentation backgrounds render with the fake camera; performance mode reduces cost', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const noErrors = watchErrors(page);
  await openApp(page);
  expect(await page.evaluate(() => window.__livelab.startCamera())).toBe('ok');
  await expect
    .poll(() => page.evaluate(() => !!window.__livelab.app.camera?.ready), { timeout: 30_000 })
    .toBe(true);
  const runs = () => page.evaluate(() => window.__livelab.app.segmentation?.processor?.runs ?? 0);
  for (const mode of ['camera', 'blur', 'replace', 'remove', 'theme'] as const) {
    await page.getByRole('combobox', { name: 'Camera background' }).selectOption(mode);
    if (mode === 'blur') {
      await expect
        .poll(() => page.evaluate(() => window.__livelab.app.segmentation?.state), { timeout: 30_000 })
        .toBe('ready');
    }
    if (mode === 'blur' || mode === 'replace' || mode === 'remove') {
      const r0 = await runs();
      await expect.poll(runs, { timeout: 15_000 }).toBeGreaterThan(r0 + 3);
    }
    const png = await page.evaluate(() => window.__livelab.outputPNG(320, 180));
    expect(png.length).toBeGreaterThan(1000);
    const cutout = await page.evaluate(() => !!window.__livelab.app.lastFrame?.ext.cameraCutout);
    expect(cutout).toBe(mode === 'remove');
    if (mode === 'theme')
      expect(await page.evaluate(() => !!window.__livelab.app.lastFrame?.video)).toBe(false);
  }
  // Board layout cuts the teacher into the bubble.
  await page.getByRole('combobox', { name: 'Camera background' }).selectOption('remove');
  await page.evaluate(() => window.__livelab.app.commands.run('layout', { layout: 'board' }));
  expect((await page.evaluate(() => window.__livelab.outputPNG(320, 180))).length).toBeGreaterThan(1000);

  // Performance mode: smaller segmenter input, every other frame.
  const proc = () =>
    page.evaluate(() => {
      const s = window.__livelab.app.segmentation!;
      return { w: s.processor!.input.width, runs: s.processor!.runs, frames: s.frames };
    });
  expect((await proc()).w).toBe(256);
  await page.evaluate(() => window.__livelab.updateSettings('performance', { mode: 'on' }));
  await page.waitForTimeout(300);
  const a = await proc();
  await page.waitForTimeout(1500);
  const b = await proc();
  expect(b.w).toBe(160);
  const ratio = (b.runs - a.runs) / Math.max(1, b.frames - a.frames);
  expect(ratio).toBeLessThan(0.7);
  await page.evaluate(() => window.__livelab.updateSettings('performance', { mode: 'auto' }));
  noErrors();
});
