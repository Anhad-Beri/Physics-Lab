import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('F9 → countdown overlay → recording (red border, timer, Present mode) → pause → F9 stops → review', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem(
      'livelab.settings',
      JSON.stringify({ recording: { skipPreflight: true, countdown: 3 } }),
    );
  });
  await page.reload();
  await page.waitForFunction(() => !!window.__livelab);
  const state = () => page.evaluate(() => window.__livelab.app.recorder!.state);
  await page.keyboard.press('F9');
  await expect(page.getByRole('timer')).toContainText('3');
  expect(await state()).toBe('countdown');
  await expect.poll(state, { timeout: 5000 }).toBe('recording');
  await expect(page.getByRole('timer')).toBeHidden();
  await expect(page.locator('html')).toHaveClass(/is-recording/);
  expect(await page.evaluate(() => window.__livelab.app.commands.has('mode'))).toBe(true);
  await expect(page.getByRole('button', { name: /Present mode/ })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Recording status' })).toContainText(/0:0\d/);
  await page.getByRole('button', { name: 'Pause recording' }).click();
  await expect(page.locator('html')).toHaveClass(/is-rec-paused/);
  await page.getByRole('button', { name: 'Resume recording' }).click();
  await page.keyboard.press('F9');
  await expect.poll(state).toBe('review');
  await expect(page.locator('html')).not.toHaveClass(/is-recording/);
  noErrors();
});

test('Esc cancels the countdown', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('recordStart', { countdown: 3 }));
  await expect(page.getByRole('timer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('timer')).toBeHidden();
  expect(await page.evaluate(() => window.__livelab.app.recorder!.state)).toBe('idle');
});
