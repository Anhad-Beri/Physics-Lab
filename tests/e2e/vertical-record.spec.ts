import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { parseMp4 } from '../fixtures/mp4';

test.describe.configure({ mode: 'serial' });

for (const [preset, label, w, h] of [
  ['vertical', 'Vertical', 1080, 1920],
  ['1080p', '1080p', 1920, 1080],
] as const) {
  test(`S06 §2 output preset ${label} chosen in preflight → MP4 is ${w}×${h}`, async ({ page }) => {
    test.setTimeout(90000);
    const noErrors = watchErrors(page);
    await openApp(page);
    await page.evaluate(() => {
      const l = window.__livelab;
      l.add('ball', 400, 300, { v: { x: 3, y: 0 } });
      l.updateSettings('recording', { skipPreflight: false });
    });
    await page.getByRole('button', { name: 'Record' }).click();
    const dlg = page.getByRole('dialog', { name: 'Preflight check' });
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('Size').selectOption(preset);
    if (preset === 'vertical') await expect(dlg.getByLabel('Layout')).toHaveValue('vertical');
    await dlg.getByLabel('Countdown').selectOption('0');
    await dlg.getByRole('button', { name: /Start recording/ }).click();
    await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__livelab.app.commands.run('stop'));
    await expect
      .poll(() => page.evaluate(() => window.__livelab.recorderState()), { timeout: 30000 })
      .toBe('review');
    const rec = await page.evaluate(() => window.__livelab.recordingBase64());
    const info = await parseMp4(Uint8Array.from(Buffer.from(rec!.b64, 'base64')));
    const v = info.tracks.find((t) => t.type === 'video')!;
    expect([v.width, v.height]).toEqual([w, h]);
    expect(v.duration).toBeGreaterThan(1.5);
    // Leave the defaults for the other tests.
    await page.evaluate(() =>
      window.__livelab.updateSettings('recording', { preset: '720p', layout: 'full' }),
    );
    noErrors();
  });
}
