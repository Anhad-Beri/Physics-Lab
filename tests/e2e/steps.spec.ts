import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('steps: build a 3-step scene in the step editor and play it back', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const [ball, box] = await page.evaluate(() => [
    window.__livelab.add('ball', 400, 300, {}),
    window.__livelab.add('box', 900, 600, {}),
  ]);
  await page.getByRole('button', { name: 'Lesson scenes' }).click();
  const bar = page.getByRole('complementary', { name: 'Lesson scenes' });
  await bar.getByRole('button', { name: /Steps/ }).click();
  const ed = bar.getByRole('region', { name: 'Step editor' });
  await ed.getByRole('button', { name: '● Record steps' }).click();

  // Step 1: hide the box (props panel 👁 Hide).
  await page.evaluate((id) => window.__livelab.select(id), box);
  await page
    .getByRole('complementary', { name: 'Properties' })
    .getByRole('button', { name: '👁 Hide' })
    .click();
  await ed.getByRole('button', { name: '📸 Capture step' }).click();
  // Step 2: show it again from the hidden list.
  await ed.getByRole('button', { name: /^Show / }).click();
  await ed.getByRole('button', { name: '📸 Capture step' }).click();
  // Step 3: Moon gravity.
  await page.getByLabel('Gravity').selectOption('Moon');
  await ed.getByRole('button', { name: '📸 Capture step' }).click();
  await expect(ed.locator('.step-list > li')).toHaveCount(3);
  await ed.getByRole('button', { name: '✓ Done' }).click();

  const st = () =>
    page.evaluate(
      ([b, x]) => ({
        boxHidden: window.__livelab.thing(x)!.hidden,
        ballHidden: window.__livelab.thing(b)!.hidden,
        g: window.__livelab.app.lab.world.g,
      }),
      [ball, box],
    );
  await expect.poll(st).toEqual({ boxHidden: false, ballHidden: false, g: 9.81 });
  const ind = page.locator('.step-indicator');
  await expect(ind).toHaveText('Start · 3 steps');
  await page.keyboard.press('ArrowRight');
  await expect.poll(st).toEqual({ boxHidden: true, ballHidden: false, g: 9.81 });
  await expect(ind).toHaveText('Step 1/3');
  await page.keyboard.press('ArrowRight');
  await expect.poll(st).toEqual({ boxHidden: false, ballHidden: false, g: 9.81 });
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => st().then((s) => s.g)).toBeCloseTo(1.62);
  await expect(ind).toHaveText('Step 3/3');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(st).toEqual({ boxHidden: false, ballHidden: false, g: 9.81 });
  await expect(ind).toHaveText('Step 2/3');
  noErrors();
});
