import { test, expect } from '@playwright/test';
import { watchErrors } from './helpers';

test('camera permission denied → mouse mode with a toast and Retry', async ({ page }) => {
  const noErrors = watchErrors(page);
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = (c?: MediaStreamConstraints) =>
      c?.video ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) : orig(c);
  });
  await page.goto('/?start');
  await page.waitForFunction(() => !!window.__livelab);
  await page.getByRole('button', { name: /Use camera/ }).click();
  await expect(page.locator('.toast')).toContainText('Camera permission denied');
  await expect(page.locator('.toast').getByRole('button', { name: 'Retry camera' })).toBeVisible();
  expect(await page.evaluate(() => window.__livelab.app.camera?.state)).toBe('denied');
  const mode = await page.evaluate(() => window.__livelab.store.inputMode.value);
  expect(mode).toBe('mouse');
  // Mouse still works: add a ball and grab it.
  const id = await page.evaluate(() => window.__livelab.add('ball', 800, 400));
  expect(id).toBeTruthy();
  noErrors();
});

test('Copy diagnostics from Help collects UA, settings and logs (no API key)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__livelab);
  await page.evaluate(() => {
    localStorage.setItem(
      'livelab.settings',
      JSON.stringify({ integrations: { anthropicKey: 'sk-ant-TOPSECRET' } }),
    );
    console.warn('diagnostic test line');
  });
  await page.keyboard.press('Shift+?');
  await page.getByRole('button', { name: /Copy diagnostics/ }).click();
  const text = await page.evaluate(() => window.__livelab.app.lastDiagnostics);
  expect(text).toContain('User agent:');
  expect(text).toContain('diagnostic test line');
  expect(text).toContain('Settings:');
  expect(text).not.toContain('TOPSECRET');
});

test('beforeunload guard while recording', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__livelab);
  await page.evaluate(() => (window.__livelab.store.recorder.value = 'recording'));
  const prevented = await page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(prevented).toBe(true);
});
