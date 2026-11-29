import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { openApp, watchErrors } from './helpers';
import { parseMp4 } from '../fixtures/mp4';
import { pngSize } from '../../src/recording/thumbnail';

test.describe.configure({ mode: 'serial' });

test('S06 §8 export: ZIP bundle with video, captions, chapters, thumbnail, lesson and student link', async ({
  page,
}) => {
  test.setTimeout(120000);
  const noErrors = watchErrors(page);
  await page.addInitScript(() => {
    // A fake recognizer so the take has a caption.
    class FakeRec {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      start() {
        setTimeout(() => {
          const alt = { transcript: 'watch the ball fall', confidence: 0.9 };
          const r = Object.assign([alt], { isFinal: true });
          this.onresult?.({ resultIndex: 0, results: [r] });
        }, 1200);
      }
      stop() {
        setTimeout(() => this.onend?.(), 0);
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRec, webkitSpeechRecognition: FakeRec });
  });
  await openApp(page);
  await page.evaluate(() => {
    const l = window.__livelab;
    l.add('ball', 800, 200);
    l.app.commands.run('recordStart', { preset: '480p', countdown: 0, layout: 'full', captions: true });
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  const review = page.getByRole('dialog', { name: 'Review recording' });
  await expect(review).toBeVisible({ timeout: 30000 });

  await review.getByRole('button', { name: /Export bundle/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Export take' });
  await expect(dlg).toBeVisible();
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    dlg.getByRole('button', { name: /Download ZIP/ }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.zip$/);
  const z = unzipSync(new Uint8Array(readFileSync((await dl.path())!)));
  expect(Object.keys(z).sort()).toEqual([
    'captions.srt',
    'captions.vtt',
    'chapters.txt',
    'lesson.livelab',
    'lesson.mp4',
    'student-link.txt',
    'thumbnail.png',
  ]);
  const info = await parseMp4(z['lesson.mp4']);
  expect(info.tracks.find((t) => t.type === 'video')?.codec).toMatch(/^avc1/);
  expect(strFromU8(z['captions.srt'])).toMatch(/watch the ball fall/i);
  expect(strFromU8(z['chapters.txt'])).toMatch(/^0:00 /);
  expect(pngSize(z['thumbnail.png'])).toEqual({ w: 1280, h: 720 });
  expect(z['lesson.livelab'][0]).toBe(0x1f); // gzip
  expect(strFromU8(z['student-link.txt'])).toMatch(/student\.html#lesson=/);
  await expect(dlg.getByTestId('export-files')).toContainText('lesson.mp4');

  // Single files with slug-date names.
  for (const label of [
    'Video (lesson.mp4)',
    'Captions (.vtt)',
    'Chapters (YouTube description)',
    'Thumbnail (PNG)',
    'Lesson file (.livelab)',
  ])
    await dlg.getByLabel(label).uncheck();
  const [one] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: /Separate files/ }).click(),
  ]);
  expect(one.suggestedFilename()).toMatch(/-\d{4}-\d{2}-\d{2}\.(srt|txt)$/);
  noErrors();
});
