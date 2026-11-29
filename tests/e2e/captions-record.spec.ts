import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test.describe.configure({ mode: 'serial' });

test('S06 §5 live captions (speech mocked): burned into the stage, cues in review, .srt download', async ({
  page,
}) => {
  test.setTimeout(60000);
  // A scripted SpeechRecognition stands in for Web Speech (no speech service in CI).
  await page.addInitScript(() => {
    type Res = { transcript: string }[] & { isFinal: boolean };
    class FakeSpeech {
      continuous = false;
      interimResults = false;
      lang = '';
      onresult: ((e: { resultIndex: number; results: Res[] }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        (window as unknown as { __speech: FakeSpeech[] }).__speech.push(this);
      }
      stop() {}
    }
    (window as unknown as { __speech: FakeSpeech[] }).__speech = [];
    // Chromium has both names; the app prefers the unprefixed one.
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FakeSpeech;
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeSpeech;
    (window as unknown as { __say: (t: string, f: boolean) => void }).__say = (text, isFinal) => {
      const list = (window as unknown as { __speech: FakeSpeech[] }).__speech;
      const r = list.filter((x) => x.interimResults).pop();
      r?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });
    };
  });
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(async () => {
    const { updateSettings } = await import('/src/core/settings.ts');
    updateSettings('recording', { burnInCaptions: true });
  });
  await page.evaluate(() =>
    window.__livelab.app.commands.run('recordStart', {
      preset: '480p',
      countdown: 0,
      layout: 'full',
      captions: true,
    }),
  );
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  const say = (t: string, f: boolean) =>
    page.evaluate(
      ([text, fin]) =>
        (window as unknown as { __say: (a: string, b: boolean) => void }).__say(
          text as string,
          fin as boolean,
        ),
      [t, f],
    );
  // Burned-in: the caption box darkens the stage just above the floor while a phrase is on.
  const px = () => page.evaluate(() => window.__livelab.outputPixel(800, 820));
  const before = await px();
  await say('watch the ball', false);
  await page.waitForTimeout(400);
  await say('Watch the ball fall to the floor.', true);
  await expect.poll(async () => JSON.stringify(await px())).not.toBe(JSON.stringify(before));
  await page.waitForTimeout(1200);
  await say('It speeds up as it falls.', true);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  const dlg = page.getByRole('dialog', { name: 'Review recording' });
  await expect(dlg).toBeVisible({ timeout: 30000 });
  await expect(dlg.getByTestId('caption-count')).toHaveText('2 caption cues');
  await dlg
    .getByText(/Chapters/)
    .first()
    .click()
    .catch(() => undefined);
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: /Captions \.srt/ }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/\.srt$/);
  const path = await dl.path();
  const fs = await import('node:fs');
  const srt = fs.readFileSync(path!, 'utf8');
  expect(srt).toMatch(/^1\n00:00:0\d,\d{3} --> 00:00:0\d,\d{3}\nWatch the ball fall to the floor\.\n\n2\n/);
  await page.evaluate(async () => {
    const { updateSettings } = await import('/src/core/settings.ts');
    updateSettings('recording', { burnInCaptions: false });
  });
  noErrors();
});
