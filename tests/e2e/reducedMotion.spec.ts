import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('prefers-reduced-motion: menu opens without the pop, fades shorter, CSS animations off', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const noErrors = watchErrors(page);
  await openApp(page);
  expect(await page.evaluate(() => window.__livelab.app.reducedMotion)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.classList.contains('reduced-motion'))).toBe(true);
  await page.evaluate(() => {
    window.__livelab.pause();
    window.__livelab.app.lab.clear();
    window.__livelab.app.commands.run('menu');
  });
  // The menu is fully drawn on its first frame: no change between "just opened" and later.
  const first = await page.evaluate(() => window.__livelab.outputHash(800, 450));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__livelab.outputHash(800, 450))).toBe(first);
  // HTML animations collapse to ~0.
  const dur = await page.evaluate(() => {
    const el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
    const d = getComputedStyle(el).animationDuration;
    el.remove();
    return parseFloat(d);
  });
  expect(dur).toBeLessThan(0.01);
  noErrors();
});

test('without reduced motion the menu pops in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openApp(page);
  expect(await page.evaluate(() => window.__livelab.app.reducedMotion)).toBe(false);
  const [a, b] = await page.evaluate(async () => {
    const l = window.__livelab;
    l.pause();
    l.app.lab.clear();
    l.app.commands.run('menu');
    const h0 = l.outputHash(800, 450);
    await new Promise((r) => setTimeout(r, 300));
    return [h0, l.outputHash(800, 450)];
  });
  expect(a).not.toBe(b);
});
