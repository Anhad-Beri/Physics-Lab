import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

/** Stage → client, once the stage layout has settled (panels opening/closing re-fit the stage). */
async function client(page: Page, x: number, y: number) {
  let prev = '';
  for (let i = 0; i < 20; i++) {
    const c = await page.evaluate(([px, py]) => window.__livelab.stageToClient(px, py), [x, y]);
    const k = JSON.stringify(c);
    if (k === prev) return c;
    prev = k;
    await page.waitForTimeout(60);
  }
  throw new Error('stage layout did not settle');
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await client(page, from[0], from[1]);
  const b = await client(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  // Settle before letting go (cursor smoothing catches up, like a real hand).
  await page.waitForTimeout(150);
  await page.mouse.up();
}

const things = (page: Page, type: string) =>
  page.evaluate(
    (ty) =>
      window.__livelab
        .things()
        .filter((t) => t!.type === ty)
        .map((t) => t!.id),
    type,
  );

test('measure: M + drag places a persistent ruler; its end can be dragged; undo removes it', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.keyboard.press('m');
  await expect(page.getByRole('toolbar', { name: 'Measure tools' })).toBeVisible();
  await drag(page, [300, 300], [550, 300]);
  await expect.poll(() => things(page, 'ruler')).toHaveLength(1);
  const id = (await things(page, 'ruler'))[0];
  await expect(page.getByRole('complementary', { name: 'Properties' })).toContainText('d = 2.50 m');
  // Grab tool: drag end b 100 px further.
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__livelab.store.tool.value)).toBe('grab');
  await drag(page, [550, 300], [650, 300]);
  await expect
    .poll(() => page.evaluate((i) => window.__livelab.app.lab.getThing(i)!.data.b, id))
    .toEqual({ x: 650, y: 300 });
  // Saved with the scene.
  const saved = await page.evaluate(() =>
    window.__livelab.serializeScene().things.filter((t) => t.type === 'ruler'),
  );
  expect(saved).toHaveLength(1);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(() => things(page, 'ruler')).toHaveLength(0);
  noErrors();
});

test('measure: protractor (vertex, ray 1, tap ray 2) reads 90°', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.keyboard.press('m');
  await page
    .getByRole('toolbar', { name: 'Measure tools' })
    .getByRole('button', { name: 'Protractor' })
    .click();
  await drag(page, [400, 500], [600, 500]);
  // A real second tap comes well after the release (the recognizer debounces re-presses).
  await page.waitForTimeout(300);
  const tap = await client(page, 400, 300);
  await page.mouse.click(tap.x, tap.y);
  await expect.poll(() => things(page, 'protractor')).toHaveLength(1);
  await expect(page.getByRole('complementary', { name: 'Properties' })).toContainText('θ = 90.0°');
  noErrors();
});

test('measure: a drawn speed gate records a falling ball', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.keyboard.press('m');
  await page
    .getByRole('toolbar', { name: 'Measure tools' })
    .getByRole('button', { name: 'Speed gate' })
    .click();
  await drag(page, [740, 500], [860, 500]);
  await expect.poll(() => things(page, 'gate')).toHaveLength(1);
  const gid = (await things(page, 'gate'))[0];
  await page.evaluate(() => window.__livelab.add('ball', 800, 200, {}));
  await page.evaluate((i) => window.__livelab.select(i), gid);
  await expect(page.getByRole('complementary', { name: 'Properties' })).toContainText(/v = \d\.\d\d m\/s/, {
    timeout: 5000,
  });
  noErrors();
});

test('grid/axes: toggle from the measure toolbar; dragging the origin changes position readouts', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const id = await page.evaluate(() => window.__livelab.add('box', 600, 500, {}));
  await page.evaluate(() => window.__livelab.pause());
  await page.keyboard.press('m');
  await page
    .getByRole('toolbar', { name: 'Measure tools' })
    .getByRole('button', { name: 'Grid and axes' })
    .click();
  await expect.poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.grid)).toBe(true);
  await page.evaluate((i) => window.__livelab.select(i), id);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await expect(panel).toContainText('(x, y) = (');
  const before = await panel.innerText();
  // Drag the origin handle from (100, 860) to (300, 700).
  await drag(page, [100, 860], [300, 700]);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.serializeScene().tools.origin))
    .toEqual({ x: 300, y: 700 });
  await expect.poll(() => panel.innerText()).not.toBe(before);
  noErrors();
});
