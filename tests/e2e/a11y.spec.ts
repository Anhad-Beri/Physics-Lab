import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openApp } from './helpers';

/** Serious / critical axe violations (spec 09 §7); the stage canvas is drawn content, not HTML. */
async function serious(page: Page, include?: string) {
  let b = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (include) b = b.include(include);
  const r = await b.analyze();
  return r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 4)
          .join(' | ')}`,
    );
}

test('a11y: main screen, settings and help have no serious axe violations', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__livelab.add('ball', 800, 300));
  await page.evaluate(() => window.__livelab.select(window.__livelab.app.lab.things[0].id));
  expect(await serious(page)).toEqual([]);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog').first()).toBeVisible();
  expect(await serious(page, '[role="dialog"]')).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('dialog').first()).toBeVisible();
  expect(await serious(page, '[role="dialog"]')).toEqual([]);
});

test('a11y: student and phone pages have no serious axe violations', async ({ page }) => {
  await page.goto('/student.html');
  await page.waitForFunction(() => !!window.__livelab?.app.lessons?.isReady);
  expect(await serious(page)).toEqual([]);
  await page.goto('/phone.html');
  await page.waitForLoadState('networkidle');
  expect(await serious(page)).toEqual([]);
});

test('a11y: keyboard only — skip link, dialogs trap focus and give it back', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the stage' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#stage')).toBeFocused();

  const settingsBtn = page.getByRole('button', { name: 'Settings' });
  await settingsBtn.focus();
  await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog').first();
  await expect(dlg).toBeVisible();
  await expect.poll(() => dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  // 60 tabs never leave the dialog.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
    expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(settingsBtn).toBeFocused();
});
