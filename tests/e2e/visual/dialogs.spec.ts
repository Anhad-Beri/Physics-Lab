import { test, expect } from '@playwright/test';
import { openApp } from '../helpers';

/** HTML UI consistency (spec 07 §6, T134): dialog chrome, buttons, fields in dark and whiteboard themes. */
for (const theme of ['dark', 'whiteboard'] as const) {
  test(`dialog snapshot: Ask dialog (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openApp(page);
    if (theme !== 'dark') await page.evaluate((t) => window.__livelab.runText(`theme ${t}`), theme);
    await page.evaluate(() => window.__livelab.app.commands.run('askDialog'));
    const dlg = page.getByRole('dialog').first();
    await expect(dlg).toBeVisible();
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(dlg).toHaveScreenshot(`dialog-ask-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}
