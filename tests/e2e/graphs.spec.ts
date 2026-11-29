import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('graphs: G toggles x–t + v–t; the props-panel buttons; "graph energy"; saved with the scene', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 300, 100, { v: { x: 4, y: -2 } }));
  await page.evaluate((i) => window.__livelab.select(i), id);
  await page.keyboard.press('Escape');
  await page.evaluate((i) => window.__livelab.select(i), id);
  await page.keyboard.press('g');
  const kinds = () => page.evaluate(() => window.__livelab.serializeScene().tools.graphs.map((g) => g.kind));
  await expect.poll(kinds).toEqual(['x', 'v']);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await panel.getByRole('button', { name: 'a–t graph' }).click();
  await expect.poll(kinds).toEqual(['x', 'v', 'a']);
  await expect(panel.getByRole('button', { name: 'a–t graph' })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.__livelab.runText('graph energy'));
  await expect.poll(kinds).toEqual(['v', 'a', 'E']);
  await panel.getByRole('button', { name: /Pin/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.graphs.every((g) => g.pinned)))
    .toBe(true);
  await page.waitForTimeout(600);
  noErrors();
});
