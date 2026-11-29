import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('rehearse: practice run disables recording, then shows the summary', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const a = window.__livelab.app;
    a.commands.run('sceneAdd', { kind: 'blank' });
    a.commands.run('sceneGoto', { index: 0 });
  });
  await page.getByRole('button', { name: 'Lesson library' }).click();
  await page
    .getByRole('dialog', { name: 'Lesson library' })
    .getByRole('button', { name: '🎭 Rehearse' })
    .click();
  const run = page.getByRole('group', { name: 'Practice run' });
  await expect(run).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record' })).toHaveCount(0);
  await page.keyboard.press('F9');
  expect(await page.evaluate(() => window.__livelab.recorderState())).toMatch(/idle|none/);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1100);
  await expect(run.getByLabel('Rehearsal time')).not.toHaveText('0:00');
  await run.getByRole('button', { name: '■ End' }).click();
  const sum = page.getByRole('dialog', { name: 'Rehearsal summary' });
  await expect(sum).toBeVisible();
  await expect(sum.getByTestId('rehearsal-scenes')).toHaveText('2 of 2');
  await expect(sum.getByTestId('rehearsal-steps')).toHaveText('0');
  await expect(sum.getByTestId('rehearsal-duration')).toHaveText(/^0:0[1-9]$/);
  await sum.getByRole('button', { name: 'Done' }).click();
  await expect(sum).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Record' })).toBeVisible();
  noErrors();
});
