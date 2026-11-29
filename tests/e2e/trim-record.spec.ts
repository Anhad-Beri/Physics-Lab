import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { parseMp4 } from '../fixtures/mp4';

test.describe.configure({ mode: 'serial' });

test('S06 §6 / S10 flow 7: record ≈ 8 s, trim 2–6 s in the editor → a valid MP4 of ≈ 4 s', async ({
  page,
}) => {
  test.setTimeout(90000);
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
  await page.waitForTimeout(8000);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  const review = page.getByRole('dialog', { name: 'Review recording' });
  await expect(review).toBeVisible({ timeout: 30000 });

  await review.getByRole('button', { name: /Trim/ }).click();
  const trim = page.getByRole('dialog', { name: 'Trim recording' });
  await expect(trim).toBeVisible();
  // Set IN 2.3 s (snaps to the 2 s keyframe) and OUT 6 s with the sliders.
  const setRange = async (label: string, ms: number) => {
    await trim.getByLabel(label).evaluate((el, v) => {
      const i = el as HTMLInputElement;
      i.value = String(v);
      i.dispatchEvent(new Event('input', { bubbles: true }));
    }, ms);
  };
  await setRange('Trim end', 6000);
  await setRange('Trim start', 2300);
  await expect(trim.getByTestId('trim-in')).toHaveText('0:02.3');
  await expect(trim.getByTestId('trim-out')).toHaveText('0:06.0');
  await expect(trim.getByTestId('trim-snap')).toContainText(/snapped to 0:0[12]\.\d \(keyframe\)/);
  await trim.getByRole('button', { name: /Apply trim/ }).click();
  await expect(trim).toBeHidden({ timeout: 15000 });
  await expect(review.getByTestId('review-duration')).toHaveText(/0:0[34]/);

  const rec = await page.evaluate(() => window.__livelab.recordingBase64());
  expect(rec!.mime).toBe('video/mp4');
  const bytes = Uint8Array.from(Buffer.from(rec!.b64, 'base64'));
  const info = await parseMp4(bytes);
  expect(info.tracks.find((t) => t.type === 'video')?.codec).toMatch(/^avc1/);
  expect(info.tracks.some((t) => t.type === 'audio')).toBe(true);
  expect(info.duration).toBeGreaterThan(3.4);
  expect(info.duration).toBeLessThan(4.6);
  // The trimmed take plays in the review player.
  await expect
    .poll(() =>
      review.getByLabel('Recorded video').evaluate(
        (v) =>
          new Promise((r) => {
            const el = v as HTMLVideoElement;
            if (el.readyState >= 1) r(el.duration);
            else el.addEventListener('loadedmetadata', () => r(el.duration), { once: true });
          }),
      ),
    )
    .toBeGreaterThan(3.4);
  noErrors();
});
