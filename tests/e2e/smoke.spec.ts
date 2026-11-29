import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { pinchDrag, seq } from '../fixtures/hands';

const things = (page: Page, type: string) =>
  page.evaluate((t) => window.__livelab.things().filter((x) => x!.type === t), type);

async function entryClient(page: Page, ref: string) {
  return page.evaluate((r) => {
    const e = window.__livelab.menu().entries.find((x) => x.ref === r)!;
    return window.__livelab.stageToClient(e.x, e.y);
  }, ref);
}

/** Spec 10 §3 flow 1. */
test('smoke 1: start → mouse mode → hold menu → ball → grab and throw > 2 m/s', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page, 'start');
  await page.getByRole('button', { name: /Mouse/ }).click();
  await page.evaluate(() => window.__livelab.app.setGravity(0, 'Zero-g'));
  const c = await page.evaluate(() => window.__livelab.stageToClient(800, 450));
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.__livelab.menu().open), { timeout: 3000 }).toBe(true);
  const ball = await entryClient(page, 'ball');
  await page.mouse.move(ball.x, ball.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await things(page, 'ball')).length).toBe(1);
  // Grab the new ball and throw it.
  const b = (await things(page, 'ball'))[0]!;
  const bc = await page.evaluate(([x, y]) => window.__livelab.stageToClient(x, y), [b.x, b.y]);
  await page.mouse.move(bc.x, bc.y);
  await page.mouse.down();
  await page.mouse.move(bc.x + 120, bc.y, { steps: 6 });
  await page.mouse.move(bc.x + 380, bc.y - 30, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(60);
  const speed = (await things(page, 'ball'))[0]!.speed;
  expect(speed).toBeGreaterThan(2);
  noErrors();
});

/** Spec 10 §3 flow 2 (hands injected; the fake camera itself is covered by camera.spec). */
test('smoke 2: injected hand pinch-hold → menu → Box → release → pinch-grab and move it', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  const start = { x: 700, y: 450 };
  await page.evaluate((p) => window.__livelab.openMenu(p.x, p.y), start);
  const box = await page.evaluate(() => window.__livelab.menu().entries.find((x) => x.ref === 'box')!);
  await page.evaluate(() => window.__livelab.app.menu!.close());
  await page.evaluate(
    (f) => window.__livelab.injectHands(f),
    seq(pinchDrag(start, start, 900).slice(0, -2), pinchDrag(start, { x: box.x, y: box.y }, 400).slice(2)),
  );
  await expect.poll(async () => (await things(page, 'box')).length, { timeout: 5000 }).toBe(1);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.handsPlaying()), { timeout: 3000 })
    .toBe(false);
  // Hold it in place while we grab: pause the sim so the box stays where it spawned.
  await page.evaluate(() => window.__livelab.pause());
  const b0 = (await things(page, 'box'))[0]!;
  const to = { x: b0.x + 250, y: b0.y - 120 };
  await page.evaluate((f) => window.__livelab.injectHands(f), pinchDrag({ x: b0.x, y: b0.y }, to, 600));
  await expect
    .poll(async () => (await things(page, 'box'))[0]!.x, { timeout: 5000 })
    .toBeGreaterThan(b0.x + 200);
  noErrors();
});

/** Spec 10 §3 flow 3 (presets part; lesson templates arrive later). */
test('smoke 3: every preset loads and runs 3 s (stepped) with no errors and no NaN', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page, 'manual');
  const ids = await page.evaluate(() => {
    window.__livelab.app.commands.run('experiments');
    const ids = window.__livelab
      .menu()
      .entries.filter((e) => e.kind === 'experiment')
      .map((e) => e.ref!);
    window.__livelab.app.menu!.close();
    return ids;
  });
  for (const id of ids) {
    const bad = await page.evaluate((i) => {
      const api = window.__livelab;
      api.preset(i);
      api.runCommand('release');
      api.tick(1000 / 60, 180);
      return api.things().filter((t) => ![t!.x, t!.y, t!.vx, t!.vy].every(Number.isFinite)).length;
    }, id);
    expect(bad, id).toBe(0);
  }
  const errors = await page.evaluate(() => window.__livelab.logs().filter((l) => l.level === 'error'));
  expect(errors).toEqual([]);
  noErrors();
});

/** Spec 10 §3 flow 3 (templates part): every scene of every lesson template runs 3 s with no errors / NaN. */
test('smoke 3b: every lesson template scene loads and runs 3 s (stepped) with no errors and no NaN', async ({
  page,
}) => {
  test.setTimeout(120000);
  const noErrors = watchErrors(page);
  await openApp(page, 'manual');
  const result = await page.evaluate(async () => {
    // Same module instance as the app (Vite dev serves it at this URL).
    const url = '/src/lessons/templateCatalog.ts';
    const cat = (await import(/* @vite-ignore */ url)) as typeof import('../../src/lessons/templateCatalog');
    const api = window.__livelab;
    const lessons = api.app.lessons!;
    const bad: string[] = [];
    let scenes = 0;
    for (const meta of cat.TEMPLATES) {
      const t = await cat.loadTemplate(meta.id);
      if (!t) {
        bad.push(`${meta.id}: did not load`);
        continue;
      }
      await lessons.newFromTemplate(t);
      for (const scene of lessons.snapshot().scenes) {
        lessons.showScene(scene);
        api.runCommand('release');
        api.tick(1000 / 60, 180);
        scenes++;
        const nan = api.things().filter((x) => ![x!.x, x!.y, x!.vx, x!.vy].every(Number.isFinite)).length;
        if (nan) bad.push(`${meta.id} / ${scene.title}: ${nan} NaN`);
      }
    }
    return { bad, scenes, templates: cat.TEMPLATES.length };
  });
  expect(result.templates).toBeGreaterThanOrEqual(10);
  expect(result.scenes).toBeGreaterThan(result.templates);
  expect(result.bad).toEqual([]);
  const errors = await page.evaluate(() => window.__livelab.logs().filter((l) => l.level === 'error'));
  expect(errors).toEqual([]);
  noErrors();
});
