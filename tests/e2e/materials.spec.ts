import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('material chips and the "material <name>" command change the selected object', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => {
    const l = window.__livelab;
    l.app.lab.clear();
    const id = l.add('box', 800, 700, {});
    l.app.select(id);
    return id;
  });
  const mat = () =>
    page.evaluate((i) => (window.__livelab.thing(i)?.data as { material: string }).material, id);
  const chips = page.getByRole('radiogroup', { name: 'Material' });
  await expect(chips.getByRole('radio', { name: 'Wood' })).toHaveAttribute('aria-checked', 'true');
  await chips.getByRole('radio', { name: 'Ice' }).click();
  expect(await mat()).toBe('ice');
  await expect(chips.getByRole('radio', { name: 'Ice' })).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => window.__livelab.runText('material steel'));
  expect(await mat()).toBe('steel');
  noErrors();
});
