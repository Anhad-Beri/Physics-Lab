import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { parseMp4 } from '../fixtures/mp4';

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
  // 3 s of recording, not 5.
  expect(v.samples).toBeGreaterThan(60);
  expect(v.samples).toBeLessThan(115);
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
