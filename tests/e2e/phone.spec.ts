import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('S08 §2 phone remote: a second page connects with the key and sends Next and Release', async ({
  page,
  context,
}) => {
  const noErrors = watchErrors(page);
  // Same-browser BroadcastChannel transport: no broker needed in CI.
  await openApp(page, 'remote=bc');
  await page.evaluate(() => {
    const a = window.__livelab.app;
    a.scenes!.add('blank');
    a.scenes!.goto(0);
  });
  const sceneId = () => page.evaluate(() => window.__livelab.app.scene?.id ?? null);
  const first = await sceneId();
  const ball = await page.evaluate(() => {
    const l = window.__livelab;
    const id = l.add('ball', 400, 300);
    const t = l.app.lab.getThing(id)!;
    l.app.lab.def(t).setProp(t, 'frozen', true, l.app.lab);
    return id;
  });

  await page
    .getByRole('button', { name: /^📱|Phone remote/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Phone remote' });
  await expect(dialog.getByAltText(/QR code/)).toBeVisible();
  const url = await dialog.getByTestId('phone-url').getAttribute('href');
  expect(url).toMatch(/phone\.html#peer=.+&key=[A-Z0-9]{6}&t=bc$/);

  // A wrong key is refused.
  const bad = await context.newPage();
  await bad.goto(url!.replace(/key=[A-Z0-9]{6}/, 'key=WRONG1'));
  await expect(bad.getByTestId('status')).toHaveAttribute('data-status', 'rejected');
  await bad.close();

  const phone = await context.newPage();
  await phone.goto(url!);
  await expect(phone.getByTestId('status')).toHaveAttribute('data-status', 'connected');
  await expect(dialog.getByTestId('phone-count')).toContainText('1 phone connected');
  await expect(page.getByRole('button', { name: 'Phone remote: connected' })).toBeVisible();

  // Release unfreezes the ball.
  await phone.getByRole('button', { name: /Release/ }).click();
  await expect
    .poll(async () => (await page.evaluate((i) => window.__livelab.thing(i), ball))!.frozen)
    .toBe(false);
  // Next goes to the next scene; the phone shows the new scene title.
  const before = await phone.getByTestId('scene').textContent();
  await phone.getByRole('button', { name: /Next/ }).click();
  await expect.poll(sceneId).not.toBe(first);
  const title = await page.evaluate(() => window.__livelab.app.scene?.title ?? '');
  if (title !== before) await expect(phone.getByTestId('scene')).toHaveText(title || 'LiveLab');
  // Pause reflects back on the phone.
  await phone.getByRole('button', { name: /Pause/ }).click();
  await expect(phone.getByRole('button', { name: /Resume/ })).toBeVisible();
  expect(await page.evaluate(() => window.__livelab.app.clock.paused)).toBe(true);

  // Host closes: the phone shows it is reconnecting.
  await page.evaluate(() => window.__livelab.app.commands.run('phoneRemoteStop'));
  await expect(phone.getByTestId('status')).toHaveAttribute('data-status', 'reconnecting');
  await phone.close();
  noErrors();
});
