import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('cards: "ask …" shows a card and pauses; Space reveals and the sim resumes', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 400, 200, {}));
  await page.evaluate(() => window.__livelab.runText('ask Which lands first? | 1 kg | 10 kg | *Same time'));
  await expect.poll(() => page.evaluate(() => window.__livelab.store.paused.value)).toBe(true);
  const y0 = await page.evaluate((i) => window.__livelab.thing(i)!.y, id);
  await page.waitForTimeout(300);
  expect(await page.evaluate((i) => window.__livelab.thing(i)!.y, id)).toBe(y0);
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.__livelab.store.paused.value)).toBe(false);
  await expect.poll(() => page.evaluate((i) => window.__livelab.thing(i)!.y, id)).toBeGreaterThan(y0 + 20);
  expect(await page.evaluate(() => window.__livelab.serializeScene().cards.length)).toBe(1);
  noErrors();
});

test('cards: the 🗳 Ask dialog creates a card; a click reveals it', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Ask' }).click();
  const dlg = page.getByRole('dialog', { name: 'Ask' });
  await dlg.getByLabel('Question').fill('Which falls faster?');
  await dlg.getByLabel('Option A', { exact: true }).fill('Feather');
  await dlg.getByLabel('Option B', { exact: true }).fill('Hammer');
  await dlg.getByLabel('Option B is correct').check();
  await dlg.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__livelab.store.paused.value)).toBe(true);
  const card = await page.evaluate(() => window.__livelab.serializeScene().cards[0]);
  expect(card).toMatchObject({ question: 'Which falls faster?', options: ['Feather', 'Hammer'], answer: 1 });
  const c = await page.evaluate(() => window.__livelab.stageToClient(800, 450));
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => page.evaluate(() => window.__livelab.store.paused.value)).toBe(false);
  noErrors();
});
