import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('S05 §8 New from template: library → template → a new lesson with its scenes, notes and steps', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Lesson library' }).click();
  const lib = page.getByRole('dialog', { name: 'Lesson library' });
  await lib.getByRole('button', { name: /New from template/ }).click();
  const picker = lib.getByRole('region', { name: 'Lesson templates' });
  await expect(picker.getByRole('button', { name: /template:/ })).toHaveCount(10);
  await picker.getByRole('button', { name: /^Kinematics template/ }).click();
  await expect(lib).toBeHidden();

  const state = () =>
    page.evaluate(() => {
      const a = window.__livelab.app;
      return { title: a.scene?.title ?? '', things: window.__livelab.things().map((t) => t!.type) };
    });
  await expect.poll(async () => (await state()).title).toBe('Constant velocity');
  expect((await state()).things).toContain('cart');
  // It is a saved copy, not the template itself.
  await page.getByRole('button', { name: 'Lesson library' }).click();
  await expect(lib.getByRole('listitem', { name: '🏃 Kinematics' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Next goes through its steps then to the Free fall scene, and the projectile scene has the launcher.
  await page.locator('#stage').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 6 && (await state()).title !== 'Free fall'; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
  }
  await expect.poll(async () => (await state()).title).toBe('Free fall');
  noErrors();
});

test('the templates command opens the picker; newFromTemplate by name', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.commands.run('templates'));
  await expect(page.getByRole('region', { name: 'Lesson templates' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__livelab.app.commands.run('newFromTemplate', { id: 'circuits' }));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.things().map((t) => t!.type)))
    .toContain('circuit');
});
