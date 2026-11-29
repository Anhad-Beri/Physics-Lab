import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, watchErrors } from './helpers';
import { pngSize } from '../../src/recording/thumbnail';

test.describe.configure({ mode: 'serial' });

test('S06 §7 thumbnail: 4 candidate frames with the title, PNG 1280×720', async ({ page }) => {
  test.setTimeout(90000);
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const l = window.__livelab;
    const id = l.add('ball', 800, 200);
    const t = l.app.lab.getThing(id)!;
    l.app.lab.def(t).setProp(t, 'frozen', true, l.app.lab);
    l.app.commands.run('recordStart', { preset: '480p', countdown: 0, layout: 'full', captions: false });
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__livelab.app.commands.run('release'));
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  const review = page.getByRole('dialog', { name: 'Review recording' });
  await expect(review).toBeVisible({ timeout: 30000 });

  await review.getByRole('button', { name: /Thumbnail/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Thumbnail' });
  await expect(dlg).toBeVisible();
  await dlg.getByLabel('Thumbnail title').fill('Falling balls');
  const frames = dlg.getByRole('radio');
  await expect(frames).toHaveCount(4, { timeout: 20000 });
  // The release (t ≈ 1.5 s) gives a candidate about a second later.
  await expect(dlg.getByRole('radio', { name: /Frame at 0:0[23]\.\d/ }).first()).toBeVisible();
  await frames.nth(1).click();
  await expect(frames.nth(1)).toHaveAttribute('aria-checked', 'true');
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: /Download PNG/ }).click(),
  ]);
  expect(dl.suggestedFilename()).toBe('falling-balls-thumbnail.png');
  const bytes = new Uint8Array(readFileSync((await dl.path())!));
  expect(pngSize(bytes)).toEqual({ w: 1280, h: 720 });
  expect(bytes.length).toBeGreaterThan(20_000);
  noErrors();
});
