import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('properties panel edits mass and the readout updates', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => {
    const id = window.__livelab.add('ball', 600, 400);
    window.__livelab.select(id);
    return id;
  });
  const massOf = () =>
    page.evaluate((i) => {
      const lab = window.__livelab.app.lab;
      const t = lab.getThing(i)!;
      return Number(lab.def(t).getProp(t, 'mass'));
    }, id);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await expect(panel).toBeVisible();
  const before = await massOf();
  await panel.getByRole('button', { name: 'Increase Mass' }).click();
  await expect.poll(massOf).toBeGreaterThan(before);
  const mass = panel.getByLabel('Mass', { exact: true });
  await mass.fill('5');
  await mass.press('Enter');
  await expect.poll(massOf).toBe(5);
  await expect(panel.getByTestId('readout')).toContainText('5');
  noErrors();
});

test('toolbar and panel are keyboard reachable', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.select(window.__livelab.add('box', 600, 400)));
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__livelab.getState().paused)).toBe(true);
  await page.getByRole('button', { name: 'Increase Mass' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
  // "/" focuses the command bar; typing a thing name and Enter adds it.
  await page.locator(':focus').blur();
  await page.keyboard.press('/');
  const cmd = page.getByRole('combobox', { name: 'Command' });
  await expect(cmd).toBeFocused();
  const n = (await page.evaluate(() => window.__livelab.getState().count)) as number;
  await cmd.fill('ball');
  await cmd.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__livelab.getState().count)).toBe(n + 1);
  noErrors();
});

test('start screen offers camera or mouse', async ({ page }) => {
  await openApp(page, 'start');
  const dlg = page.getByRole('dialog', { name: 'LiveLab' });
  await expect(dlg).toBeVisible();
  await page.getByRole('button', { name: /Mouse/ }).click();
  await expect(dlg).toBeHidden();
});
