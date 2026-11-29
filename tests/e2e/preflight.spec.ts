import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('Record opens preflight with fake media: preview, all checks, output choices, saved settings', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Record' }).click();
  const dlg = page.getByRole('dialog', { name: 'Preflight check' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByLabel('Camera preview with framing guide')).toBeVisible();
  for (const k of ['framing', 'light', 'hands', 'mic', 'storage'])
    await expect(dlg.locator(`[data-check="${k}"]`)).toBeVisible();
  // Fake camera → a light reading; storage estimate → a level (not pending).
  await expect(dlg.locator('[data-check="light"]')).not.toHaveAttribute('data-level', 'pending', {
    timeout: 8000,
  });
  await expect(dlg.locator('[data-check="storage"]')).not.toHaveAttribute('data-level', 'pending');
  await expect(dlg.locator('[data-check="mic"]')).toContainText(/Microphone/);
  await expect(dlg.getByRole('meter', { name: 'Microphone level' })).toBeVisible();
  await dlg.getByLabel('Size').selectOption('vertical');
  await expect(dlg.getByLabel('Layout')).toHaveValue('vertical');
  await dlg.getByLabel('Countdown').selectOption('5');
  await dlg.getByLabel("Don't show this again").check();
  await dlg.getByRole('button', { name: /Start recording/ }).click();
  await expect(dlg).toBeHidden();
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('livelab.settings')!).recording);
  expect(s).toMatchObject({ preset: 'vertical', layout: 'vertical', countdown: 5, skipPreflight: true });
  expect(await page.evaluate(() => window.__livelab.app.lastPreflight?.preset)).toBe('vertical');
  // Skipped next time.
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(dlg).toBeHidden();
  noErrors();
});
