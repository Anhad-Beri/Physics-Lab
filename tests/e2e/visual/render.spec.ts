import { test, expect } from '@playwright/test';

test('demo scene render is stable', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/?snapshot=demo');
  const canvas = page.locator('#snapshot[data-ready="1"]');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveScreenshot('demo-scene.png');
  expect(errors).toEqual([]);
});
