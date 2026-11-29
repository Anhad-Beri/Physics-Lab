import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { parseMp4 } from '../fixtures/mp4';

// Software video encoding is CPU-heavy: run these one at a time so parallel workers don't starve them.
test.describe.configure({ mode: 'serial' });

test('records 5 s to MP4: mp4box parses an H.264 video track and an audio track', async ({ page }) => {
  test.setTimeout(60000);
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.add('ball', 800, 200);
    window.__livelab.app.commands.run('recordStart', {
      preset: '480p',
      countdown: 0,
      layout: 'full',
      captions: false,
    });
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(5000);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.recorderState()), { timeout: 15000 })
    .toBe('review');
  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  expect(rec, 'a recording').not.toBeNull();
  expect(rec!.mime).toBe('video/mp4');
  expect(rec!.kind).toBe('mp4');
  expect(rec!.durationMs).toBeGreaterThan(4800);
  const info = await parseMp4(new Uint8Array(Buffer.from(rec!.b64, 'base64')));
  const video = info.tracks.find((t) => t.type === 'video' || t.codec.startsWith('avc'));
  const audio = info.tracks.find((t) => t.type === 'audio' || /mp4a|opus/i.test(t.codec));
  expect(video?.codec, JSON.stringify(info)).toMatch(/^avc1/);
  expect(audio?.codec, JSON.stringify(info)).toMatch(/mp4a|opus|Opus/);
  expect(info.fragmented).toBe(true);
  // ~30 fps for ~5 s (allow drops on slow CI).
  expect(video!.samples).toBeGreaterThan(90);
  expect(audio!.samples).toBeGreaterThan(50);
  noErrors();
});

test('pause keeps one file without the gap', async ({ page }) => {
  test.setTimeout(60000);
  await openApp(page);
  await page.evaluate(() =>
    window.__livelab.app.commands.run('recordStart', {
      preset: '480p',
      countdown: 0,
      layout: 'full',
      captions: false,
    }),
  );
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__livelab.app.commands.run('recordPause'));
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__livelab.app.commands.run('recordPause'));
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.recorderState()), { timeout: 15000 })
    .toBe('review');
  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  const info = await parseMp4(new Uint8Array(Buffer.from(rec!.b64, 'base64')));
  const v = info.tracks.find((t) => t.codec.startsWith('avc'))!;
  // 3 s of media, not 5 (timestamps exclude the pause; frame drops don't change the span).
  expect(v.duration, JSON.stringify(info)).toBeGreaterThan(2.4);
  expect(v.duration).toBeLessThan(3.8);
});

test('MediaRecorder WebM fallback produces a playable webm', async ({ page }) => {
  test.setTimeout(60000);
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.app.forcePipeline = 'webm';
    window.__livelab.app.commands.run('recordStart', {
      preset: '480p',
      countdown: 0,
      layout: 'full',
      captions: false,
    });
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.recorderState()), { timeout: 15000 })
    .toBe('review');
  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  expect(rec!.mime).toBe('video/webm');
  expect(rec!.kind).toBe('webm');
  const bytes = Buffer.from(rec!.b64, 'base64');
  expect(bytes.length).toBeGreaterThan(10000);
  // EBML magic.
  expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
});

test('reload mid-recording → recovery dialog → a valid MP4 in review', async ({ page }) => {
  test.setTimeout(90000);
  await openApp(page);
  await page.evaluate(() =>
    window.__livelab.app.commands.run('recordStart', {
      preset: '480p',
      countdown: 0,
      layout: 'full',
      captions: false,
    }),
  );
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(5000);
  await page.reload(); // the "crash"
  await page.waitForFunction(() => !!window.__livelab);
  const dlg = page.getByRole('alertdialog', { name: 'Recover recording' });
  await expect(dlg).toBeVisible({ timeout: 8000 });
  await expect(dlg).toContainText(/0:0[3-6]/);
  await dlg.getByRole('button', { name: 'Recover' }).click();
  await expect(dlg).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('review');
  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  const info = await parseMp4(new Uint8Array(Buffer.from(rec!.b64, 'base64')));
  const v = info.tracks.find((t) => t.codec.startsWith('avc'));
  expect(v, JSON.stringify(info)).toBeTruthy();
  // Everything flushed before the reload (every ~2 s) is recovered: at least ~1 s of video.
  expect(v!.samples).toBeGreaterThan(20);
  expect(info.tracks.some((t) => /mp4a|opus/i.test(t.codec))).toBe(true);
  // Not offered again.
  await page.reload();
  await page.waitForFunction(() => !!window.__livelab);
  await page.waitForTimeout(800);
  await expect(dlg).toBeHidden();
});

test('review dialog: player, duration/size, Download MP4 saves a file, Re-record confirms, Back closes', async ({
  page,
}) => {
  test.setTimeout(60000);
  await openApp(page);
  const rec = () =>
    page.evaluate(() =>
      window.__livelab.app.commands.run('recordStart', {
        preset: '480p',
        countdown: 0,
        layout: 'full',
        captions: false,
      }),
    );
  await rec();
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(2000);
  await page.keyboard.press('F9');
  const dlg = page.getByRole('dialog', { name: 'Review recording' });
  await expect(dlg).toBeVisible({ timeout: 30000 });
  await expect(dlg.getByLabel('Recorded video')).toBeVisible();
  await expect(dlg.getByTestId('review-duration')).toHaveText(/0:0[1-3]/);
  await expect(dlg.getByTestId('review-size')).toHaveText(/KB|MB/);
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: /Download MP4/ }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^LiveLab - .+\.mp4$/);
  const path = await dl.path();
  const { statSync } = await import('node:fs');
  expect(statSync(path!).size).toBeGreaterThan(5000);
  // Re-record: cancel keeps the take; accept discards it and starts again (preflight is on by default).
  page.once('dialog', (d) => d.dismiss());
  await dlg.getByRole('button', { name: /Re-record/ }).click();
  await expect(dlg).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await dlg.getByRole('button', { name: /Re-record/ }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Preflight check' })).toBeVisible();
  await page.keyboard.press('Escape');
  // Back to lesson.
  await rec();
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  await expect(dlg).toBeVisible({ timeout: 30000 });
  await dlg.getByRole('button', { name: 'Back to lesson' }).click();
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => window.__livelab.recorderState())).toBe('idle');
});
