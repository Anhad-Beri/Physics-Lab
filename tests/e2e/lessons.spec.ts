import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('lessons: autosaved lesson is restored after a reload', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.add('box', 500, 600, {});
    window.__livelab.add('ball', 900, 300, {});
  });
  await page.keyboard.press('Control+s');
  const badge = page.locator('.save-badge');
  await expect(badge).toHaveText('Saved ✓');
  await page.reload();
  await page.waitForFunction(() => !!window.__livelab);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type).sort()))
    .toEqual(['ball', 'box']);
  await expect(badge).toHaveText('Saved ✓');
  noErrors();
});

test('lessons: library lists lessons; new + open switches between them', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.add('box', 500, 600, {}));
  await page.getByRole('button', { name: 'Lesson library' }).click();
  const dlg = page.getByRole('dialog', { name: 'Lesson library' });
  await dlg.getByRole('button', { name: '＋ New lesson' }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__livelab.app.lab.things.length)).toBe(0);
  await page.getByRole('button', { name: 'Lesson library' }).click();
  await expect(dlg.locator('.lesson-list li')).toHaveCount(2);
  await dlg.locator('.lesson-list li:not(.current)').getByRole('button', { name: 'Open' }).click();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type)))
    .toEqual(['box']);
  noErrors();
});
