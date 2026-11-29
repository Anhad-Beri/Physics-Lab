import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { KEYMAP } from '../../src/input/sources/KeyboardSource';

const press = (b: (typeof KEYMAP)[number]) => {
  const k = b.key === ' ' ? 'Space' : b.key.length === 1 && b.shift ? b.key.toUpperCase() : b.key;
  return [b.ctrl ? 'Control' : '', b.shift ? 'Shift' : '', k].filter(Boolean).join('+');
};

test('every key in the map triggers its command (table)', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page
    .locator('#stage')
    .click({ position: { x: 5, y: 5 } })
    .catch(() => {});
  const registered = await page.evaluate(
    (names) => names.filter((n) => window.__livelab.app.commands.has(n)),
    [...new Set(KEYMAP.map((b) => b.command))],
  );
  // Record dispatches without executing (effects are covered by their own tests).
  await page.evaluate(() => {
    const c = window.__livelab.app.commands;
    (window as unknown as { __runs: string[] }).__runs = [];
    c.run = (name: string, args?: Record<string, unknown>) => {
      (window as unknown as { __runs: string[] }).__runs.push(`${name}${args?.tool ? ':' + args.tool : ''}`);
      return true;
    };
  });
  const checked: string[] = [];
  for (const b of KEYMAP) {
    if (!registered.includes(b.command)) continue;
    await page.evaluate(() => ((window as unknown as { __runs: string[] }).__runs = []));
    await page.keyboard.press(press(b));
    const runs = await page.evaluate(() => (window as unknown as { __runs: string[] }).__runs);
    expect(runs, `${b.label}`).toEqual([`${b.command}${b.args?.tool ? ':' + b.args.tool : ''}`]);
    checked.push(b.label ?? b.key);
  }
  expect(checked.length).toBeGreaterThan(25);
  noErrors();
});

test('? opens the cheat sheet with gestures and keys; Esc closes', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('Shift+?');
  const dlg = page.getByRole('dialog', { name: 'Help' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('region', { name: 'Gestures' })).toContainText('Fist');
  await expect(dlg.getByRole('region', { name: 'Keyboard map' })).toContainText('Gesture lock');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await page.keyboard.press('h');
  await expect(dlg).toBeVisible();
});

test('B blanks the stage layers; + / 0 zoom; [ hides the side panel', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.__livelab.app.blankSkip())).toContain('things');
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.__livelab.app.blanked)).toBe(false);
  await page.keyboard.press('Shift+Equal');
  await page.keyboard.press('=');
  expect(await page.evaluate(() => window.__livelab.app.view.zoom)).toBeGreaterThan(1.5);
  await page.keyboard.press('0');
  expect(await page.evaluate(() => window.__livelab.app.view.zoom)).toBe(1);
  await page.keyboard.press('[');
  await expect(page.locator('.slot-right')).toBeHidden();
  await page.keyboard.press('[');
  await expect(page.locator('.slot-right')).not.toHaveAttribute('hidden');
});
