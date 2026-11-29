import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('notes + teleprompter are HTML only: the recorded output frame is unchanged', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const id = window.__livelab.add('ball', 600, 400, {});
    // Not floating (the equipped hover bobs with time).
    const t = window.__livelab.app.lab.getThing(id)!;
    t.hover = false;
    t.frozen = true;
    window.__livelab.pause();
    // No selection: its outline pulses with time.
    window.__livelab.select(null);
  });
  const hash = () => page.evaluate(() => window.__livelab.outputHash());
  // Wait for web fonts and a settled frame (two equal hashes 300 ms apart).
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  let before = await hash();
  await expect
    .poll(async () => {
      await page.waitForTimeout(300);
      const h = await hash();
      const same = h === before;
      before = h;
      return same;
    })
    .toBe(true);
  await page.evaluate(() =>
    window.__livelab.app.commands.run('setNotes', {
      text: '# SECRET NOTE\n- **Ask** which lands first\n- then release',
    }),
  );
  await page.keyboard.press('n');
  const panel = page.getByRole('complementary', { name: 'Speaker notes' });
  await expect(panel).toContainText('SECRET NOTE');
  await expect(panel.locator('.notes-body li strong')).toHaveText('Ask');
  await panel.getByRole('button', { name: 'Teleprompter' }).click();
  const tp = page.getByRole('region', { name: 'Teleprompter' });
  await expect(tp).toContainText('SECRET NOTE');
  await tp.getByRole('button', { name: 'Mirror' }).click();
  await expect(tp).toHaveClass(/mirror/);
  // Notes are on screen, but not in the recorded output.
  expect(await hash()).toBe(before);
  await page.screenshot({ path: 'test-results/notes-visible.png' });
  noErrors();
});
