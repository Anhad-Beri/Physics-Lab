import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('vectors: acceleration arrows and components toggle by text command and draw without errors', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('ball', 300, 100, { v: { x: 4, y: -2 } }));
  await page.evaluate(() => {
    window.__livelab.runText('vectors on');
    window.__livelab.runText('show acceleration arrows');
    window.__livelab.runText('show components');
  });
  await page.evaluate((i) => window.__livelab.select(i), id);
  await page.waitForTimeout(500);
  const tools = await page.evaluate(() => window.__livelab.serializeScene().tools);
  expect(tools.accel).toBe(true);
  expect(tools.components).toBe(true);
  expect(tools.vectors).toBe(true);
  noErrors();
});
