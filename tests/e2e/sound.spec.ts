import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('fake mic: "sound on" shows rings without errors; "sound off" stops the mic', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.runText('sound on'));
  await expect.poll(() => page.evaluate(() => window.__livelab.sound().mic), { timeout: 20_000 }).toBe('on');
  // Chromium's fake mic plays periodic beeps: rings appear.
  await expect
    .poll(() => page.evaluate(() => window.__livelab.sound().rings), { timeout: 20_000 })
    .toBeGreaterThan(0);
  expect((await page.evaluate(() => window.__livelab.sound())).on).toBe(true);
  // The pitch is only defined while a beep is sounding: poll rather than sample once.
  await expect
    .poll(() => page.evaluate(() => window.__livelab.sound().hz), { timeout: 20_000 })
    .toBeGreaterThan(80);
  await page.evaluate(() => window.__livelab.runText('sound off'));
  await expect.poll(() => page.evaluate(() => window.__livelab.sound().mic)).toBe('off');
  noErrors();
});

test('the Sound waves preset turns the mic on', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.preset('sound'));
  await expect.poll(() => page.evaluate(() => window.__livelab.sound().on), { timeout: 20_000 }).toBe(true);
});
