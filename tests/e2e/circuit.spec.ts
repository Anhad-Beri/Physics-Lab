import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

interface Part {
  id: string;
  kind: string;
  a: { x: number; y: number };
  b: { x: number; y: number };
}
interface Board {
  origin: { x: number; y: number };
  parts: Part[];
}

const board = (page: Page, id: string) =>
  page.evaluate((i) => window.__livelab.thing(i)!.data as unknown as Board, id);

/**
 * Client point of a grid point (or a fractional one). Selecting a part swaps the props panel, which
 * resizes the stage view, so wait until the mapping holds still before using it.
 */
async function gp(page: Page, id: string, x: number, y: number) {
  const at = async () => {
    const d = await board(page, id);
    return page.evaluate(
      ([sx, sy]) => window.__livelab.stageToClient(sx, sy),
      [d.origin.x + x * 40, d.origin.y + y * 40],
    );
  };
  let prev = await at();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(60);
    const cur = await at();
    if (Math.abs(cur.x - prev.x) < 0.5 && Math.abs(cur.y - prev.y) < 0.5) return cur;
    prev = cur;
  }
  return prev;
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test('S10 §3.9 circuit builder: battery + 2 bulbs in parallel; switch off → zero current', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.preset('circuit'));
  const id = await page.evaluate(() => window.__livelab.things().find((t) => t!.type === 'circuit')!.id);
  const readout = page.getByTestId('readout');

  // The stage view changes when the props panel opens: always map points fresh.
  const clickHeader = async () => {
    const p = await gp(page, id, 1.5, -0.4);
    await page.mouse.click(p.x, p.y);
  };
  // Select the board by its header, add a bulb from the panel.
  await clickHeader();
  await expect(readout).toContainText('Battery: 6 V, I = 0.500 A');
  await page.getByRole('button', { name: /Add bulb/ }).click();
  await page.getByRole('button', { name: /Rotate/ }).click();
  let d = await board(page, id);
  const nb = d.parts[d.parts.length - 1];
  expect(nb.kind).toBe('bulb');
  // Drag it to x = 11, rows 2–4 (beside the first bulb at x = 9).
  const c = { x: (nb.a.x + nb.b.x) / 2, y: (nb.a.y + nb.b.y) / 2 };
  await drag(page, await gp(page, id, c.x + 0.25, c.y), await gp(page, id, 11.25, 3));
  d = await board(page, id);
  const moved = d.parts.find((p) => p.id === nb.id)!;
  expect([moved.a.x, moved.b.x]).toEqual([11, 11]);
  expect([moved.a.y, moved.b.y].sort()).toEqual([2, 4]);

  // Wire it across the first bulb: (9,2)→(11,2) and (9,4)→(11,4).
  await drag(page, await gp(page, id, 9, 2), await gp(page, id, 11, 2));
  await drag(page, await gp(page, id, 9, 4), await gp(page, id, 11, 4));
  d = await board(page, id);
  expect(d.parts.filter((p) => p.kind === 'wire').length).toBe(7);

  // Two 12 Ω bulbs in parallel on 6 V: 6 Ω → 1 A from the battery, 0.5 A each.
  await clickHeader();
  await expect(readout).toContainText(/Battery: 6 V, I = 1\.00 A/);
  await page.mouse.click(...(Object.values(await gp(page, id, 11.25, 3)) as [number, number]));
  await expect(readout).toContainText(/Bulb: I = 0\.500 A/);

  // Tap the switch (4,2)–(6,2): everything stops.
  const sw = await gp(page, id, 5, 2);
  await page.mouse.click(sw.x, sw.y);
  await clickHeader();
  await expect(readout).toContainText(/Battery: 6 V, I = 0(\.0+)? A/);
  noErrors();
});
