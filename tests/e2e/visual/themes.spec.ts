import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from '../helpers';

const CASES: [string, string][] = [
  ['chalkboard', '?snapshot=demo&theme=chalkboard'],
  ['whiteboard', '?snapshot=demo&theme=whiteboard'],
  ['contrast', '?snapshot=demo&theme=contrast'],
  ['big-text', '?snapshot=demo&big'],
  ['colour-blind', '?snapshot=demo&cb'],
];

for (const [name, q] of CASES) {
  test(`theme snapshot: ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(`/${q}`);
    const canvas = page.locator('#snapshot[data-ready="1"]');
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveScreenshot(`theme-${name}.png`);
    expect(errors).toEqual([]);
  });
}

test('typed "theme whiteboard" switches the canvas theme and syncs the HTML CSS variables', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.app.runText('theme whiteboard'));
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()),
    )
    .toBe('#f7f7f2');
  expect(await page.evaluate(() => window.__livelab.app.themeName)).toBe('whiteboard');
  await page.evaluate(() => window.__livelab.app.commands.run('bigText', { on: true }));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains('big-text')))
    .toBe(true);
  await page.evaluate(() => {
    window.__livelab.app.commands.run('bigText', { on: false });
    window.__livelab.app.runText('theme dark');
  });
  noErrors();
});
