import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('settings persist across reload and apply (big text, pinch sensitivity)', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  const dlg = page.getByRole('dialog', { name: 'Settings' });
  await expect(dlg).toBeVisible();
  await dlg.getByRole('tab', { name: /Display/ }).click();
  await dlg.getByLabel('Big text').check();
  await dlg.getByLabel('Theme').selectOption('chalkboard');
  await dlg.getByRole('tab', { name: /Hands/ }).click();
  await dlg.getByLabel('Pinch sensitivity').fill('0.33');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page.locator('html')).toHaveClass(/big-text/);

  await page.reload();
  await page.waitForFunction(() => !!window.__livelab);
  await expect(page.locator('html')).toHaveClass(/big-text/);
  const st = await page.evaluate(() => ({
    theme: window.__livelab.app.themeName,
    pinch: window.__livelab.app.input!.settings.pinchOn,
  }));
  expect(st).toEqual({ theme: 'chalkboard', pinch: 0.33 });
  // Reset the tab restores defaults.
  await page.evaluate(() => window.__livelab.app.commands.run('settings'));
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('tab', { name: /Hands/ }).click();
  await page.getByRole('button', { name: 'Reset this tab' }).click();
  expect(await page.evaluate(() => window.__livelab.app.input!.settings.pinchOn)).toBe(0.28);
  noErrors();
});

test('settings tabs are keyboard navigable', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('settings'));
  await expect(page.getByRole('tab', { name: /Hands/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('tab', { name: /Display/ })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('Big text');
});
