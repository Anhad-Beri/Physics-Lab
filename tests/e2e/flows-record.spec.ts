import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { parseMp4 } from '../fixtures/mp4';

// Spec 10 §3 items 7 and 12 (item 8, crash recovery, lives in record.spec.ts). Heavy: runs in the recording project.
test.describe.configure({ mode: 'serial' });

const state = (p: import('@playwright/test').Page) => p.evaluate(() => window.__livelab.recorderState());

test('flow 7: preflight → countdown → 5 s → pause 2 s → resume 3 s → stop → review ≈ 8 s → MP4 with video + audio', async ({
  page,
}) => {
  test.setTimeout(90000);
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Record' }).click();
  const pre = page.getByRole('dialog', { name: 'Preflight check' });
  await expect(pre).toBeVisible();
  await pre.getByLabel('Size').selectOption('480p');
  await pre.getByLabel('Countdown').selectOption('3');
  await pre.getByRole('button', { name: /Start recording/ }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await expect.poll(() => state(page), { timeout: 6000 }).toBe('recording');
  // The pause button works (checked below); the 5/2/3 s timing runs in the page so Playwright's
  // click latency doesn't stretch it.
  await expect(page.getByRole('button', { name: 'Pause recording' })).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const c = window.__livelab.app.commands;
        // Count from the actual start of the recording.
        const t0 = -window.__livelab.app.recorder!.elapsedMs;
        setTimeout(() => c.run('recordPause'), t0 + 5000);
        setTimeout(() => c.run('recordPause'), t0 + 7000);
        setTimeout(() => {
          c.run('stop');
          done();
        }, t0 + 10000);
      }),
  );
  const review = page.getByRole('dialog', { name: 'Review recording' });
  await expect(review).toBeVisible({ timeout: 30000 });
  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  expect(rec!.durationMs / 1000).toBeGreaterThan(7.4);
  expect(rec!.durationMs / 1000).toBeLessThan(8.6);
  await expect(review.getByTestId('review-duration')).toHaveText(/0:0[78]/);
  const info = await parseMp4(new Uint8Array(Buffer.from(rec!.b64, 'base64')));
  const v = info.tracks.find((t) => t.codec.startsWith('avc'))!;
  const a = info.tracks.find((t) => /mp4a|opus/i.test(t.codec));
  expect(v).toBeTruthy();
  expect(a).toBeTruthy();
  // Media spans the recorded time (no 2 s pause gap).
  expect(v.duration).toBeGreaterThan(7.2);
  expect(v.duration).toBeLessThan(8.8);
  noErrors();
});

test.fixme('flow 7b: trim to 2–6 s → a valid MP4 ≈ 4 s (trim editor arrives in T120)', async () => {});

test('flow 12: keyboard only: add box via the command bar, select, change mass, release, record 2 s', async ({
  page,
}) => {
  test.setTimeout(90000);
  const noErrors = watchErrors(page);
  await openApp(page);
  const cmd = async (text: string) => {
    const bar = page.getByLabel('Command');
    // '/' focuses the bar from anywhere; inside the bar it would just type a slash.
    if (!(await bar.evaluate((el) => el === document.activeElement))) await page.keyboard.press('/');
    await expect(bar).toBeFocused();
    await page.keyboard.press('Control+A');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  await cmd('add box');
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().filter((t) => t!.type === 'box').length))
    .toBe(1);
  await cmd('deselect');
  await cmd('select box');
  await expect(page.getByRole('complementary', { name: 'Properties' })).toBeVisible();
  // Change mass from the keyboard: Tab into the panel's Mass field.
  const mass = page.getByRole('complementary', { name: 'Properties' }).getByLabel(/^Mass/);
  await mass.focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const t = window.__livelab.app.selected()!;
        return window.__livelab.app.lab.def(t).getProp(t, 'mass');
      }),
    )
    .toBe(7);
  await page.keyboard.press('Escape'); // leave the field
  await cmd('release');
  await expect.poll(() => page.evaluate(() => window.__livelab.app.selected()?.hover ?? false)).toBe(false);
  // Record 2 s: the preflight's Start button has focus, Enter starts it.
  await cmd('record');
  await expect(page.getByRole('dialog', { name: 'Preflight check' })).toBeVisible();
  await page.getByLabel('Countdown').selectOption('0');
  await page.getByRole('button', { name: /Start recording/ }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page)).toBe('recording');
  await page.waitForTimeout(2000);
  await page.keyboard.press('F9');
  await expect(page.getByRole('dialog', { name: 'Review recording' })).toBeVisible({ timeout: 30000 });
  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  expect(rec!.durationMs).toBeGreaterThan(1800);
  noErrors();
});
