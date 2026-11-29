import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('stopwatch: W shows and starts it; buttons stop/lap/reset; a tap on the display toggles', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.keyboard.press('w');
  const controls = page.getByRole('group', { name: 'Stopwatch' });
  await expect(controls).toBeVisible();
  await expect(controls.getByRole('button', { name: /Stop/ })).toBeVisible();
  await page.waitForTimeout(300);
  await controls.getByRole('button', { name: 'Lap' }).click();
  await controls.getByRole('button', { name: /Stop/ }).click();
  await expect(controls.getByRole('button', { name: /Start/ })).toBeVisible();
  // Tap on the on-stage display (top centre) starts it again.
  const c = await page.evaluate(() => window.__livelab.stageToClient(800, 45));
  await page.mouse.click(c.x, c.y);
  await expect(controls.getByRole('button', { name: /Stop/ })).toBeVisible();
  await controls.getByRole('button', { name: 'Reset' }).click();
  await controls.getByRole('button', { name: 'Close stopwatch' }).click();
  await expect(controls).toHaveCount(0);
  noErrors();
});
