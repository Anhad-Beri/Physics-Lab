import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('S08 §4 / S10 §3 item 10 (live): a student follows the host: positions, new things, chalk, pause', async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const noErrors = watchErrors(page);
  await openApp(page, 'remote=bc');
  const id = await page.evaluate(() => window.__livelab.add('ball', 400, 250, { v: { x: 2, y: 0 } }));
  await page.evaluate(() => window.__livelab.app.commands.run('goLive'));
  const dlg = page.getByRole('dialog', { name: 'Live class' });
  await expect(dlg.getByTestId('live-code')).toHaveText(/^[A-Z0-9]{6}$/);
  const url = await dlg.getByTestId('live-url').inputValue();
  expect(url).toMatch(/student\.html#live=livelab-live-[A-Z0-9]{6}&t=bc$/);

  const s = await context.newPage();
  const studentErrors = watchErrors(s);
  await s.goto(url);
  await expect(s.getByTestId('live-status')).toContainText('Live', { timeout: 10000 });
  await expect(dlg.getByTestId('live-count')).toHaveText('1 student watching');
  await expect(page.getByRole('button', { name: 'Live class: 1 student' })).toBeVisible();

  // The same ball, following the host (no local physics). While it falls (≈ 1 px/ms) the student is
  // ≈ 140 ms behind plus the gap between the two reads, so only a loose bound here; at rest it is exact.
  await expect.poll(() => s.evaluate((i) => !!window.__livelab.thing(i), id)).toBe(true);
  for (let k = 0; k < 6; k++) {
    const [h, st] = await Promise.all([
      page.evaluate((i) => window.__livelab.thing(i)!, id),
      s.evaluate((i) => window.__livelab.thing(i)!, id),
    ]);
    expect(Math.hypot(h.x - st.x, h.y - st.y)).toBeLessThan(300);
    await page.waitForTimeout(150);
  }
  // At rest they agree closely.
  await page.evaluate((i) => {
    const l = window.__livelab;
    l.app.lab.def(l.app.lab.getThing(i)!).setProp(l.app.lab.getThing(i)!, 'frozen', true, l.app.lab);
  }, id);
  await expect
    .poll(async () => {
      const [h, st] = await Promise.all([
        page.evaluate((i) => window.__livelab.thing(i)!, id),
        s.evaluate((i) => window.__livelab.thing(i)!, id),
      ]);
      return Math.hypot(h.x - st.x, h.y - st.y);
    })
    .toBeLessThan(1);

  // A new thing and a chalk stroke arrive; a pause shows on the student side.
  const box = await page.evaluate(() => window.__livelab.add('box', 1200, 300));
  await expect.poll(() => s.evaluate((i) => !!window.__livelab.thing(i), box)).toBe(true);
  await page.evaluate(() =>
    window.__livelab.app.chalk.add(
      {
        kind: 'chalk',
        color: '#fff',
        width: 4,
        persist: true,
        points: [
          { x: 10, y: 10 },
          { x: 200, y: 60 },
        ],
      },
      window.__livelab.app.now,
    ),
  );
  await expect.poll(() => s.evaluate(() => window.__livelab.app.chalk.strokes.length)).toBe(1);
  await page.evaluate(() => window.__livelab.app.pause());
  await expect.poll(() => s.evaluate(() => window.__livelab.app.clock.paused)).toBe(true);

  // Read-only: a drag on the student's stage does not move anything.
  const st = (await s.evaluate((i) => window.__livelab.thing(i)!, id))!;
  const from = await s.evaluate(([x, y]) => window.__livelab.stageToClient(x, y), [st.x, st.y]);
  await s.mouse.move(from.x, from.y);
  await s.mouse.down();
  await s.mouse.move(from.x + 200, from.y - 150, { steps: 6 });
  await s.mouse.up();
  await s.waitForTimeout(300);
  const after = (await s.evaluate((i) => window.__livelab.thing(i)!, id))!;
  expect(Math.hypot(after.x - st.x, after.y - st.y)).toBeLessThan(1);

  // Ending the class tells the student.
  await page.evaluate(() => window.__livelab.app.commands.run('goLiveStop'));
  await expect(s.getByTestId('live-status')).not.toContainText('🔴 Live', { timeout: 10000 });
  studentErrors();
  noErrors();
});
