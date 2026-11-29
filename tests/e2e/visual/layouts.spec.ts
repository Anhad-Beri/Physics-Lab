import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from '../helpers';

const LAYOUTS = ['full', 'board', 'side', 'teacher', 'vertical'] as const;

test('each layout composes the output deterministically (visual snapshots)', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(async () => {
    const l = window.__livelab;
    const app = l.app;
    l.pause();
    // A deterministic stand-in camera: gradient wall + a "teacher" disc.
    const cam = document.createElement('canvas');
    cam.width = 1280;
    cam.height = 720;
    const g = cam.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, 720);
    gr.addColorStop(0, '#6d7f99');
    gr.addColorStop(1, '#2c3442');
    g.fillStyle = gr;
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle = '#e0b48f';
    g.beginPath();
    g.arc(640, 330, 120, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3b6fd8';
    g.fillRect(470, 470, 340, 250);
    (app as unknown as { camera: unknown }).camera = {
      ready: true,
      video: cam,
      size: { w: 1280, h: 720 },
    };
    app.cursorOpts = { ...app.cursorOpts, inRecording: false };
    app.lab.clear();
    app.chalk.add(
      {
        points: [
          { x: 200, y: 200 },
          { x: 420, y: 260 },
        ],
        color: '#ffd166',
        width: 6,
        kind: 'chalk',
        persist: true,
      },
      app.now,
    );
    for (const [type, x, y] of [
      ['ramp', 500, 700],
      ['box', 1100, 600],
      ['ball', 1300, 400],
    ] as const) {
      const id = l.add(type, x, y);
      const t = app.lab.getThing(id)!;
      app.lab.def(t).setProp(t, 'frozen', true, app.lab);
      t.hover = false;
    }
    app.select(null);
    app.actionRegion = null;
    await document.fonts.ready;
  });
  for (const name of LAYOUTS) {
    await page.evaluate((n) => window.__livelab.app.commands.run('layout', { layout: n }), name);
    const [w, h] = name === 'vertical' ? [360, 640] : [640, 360];
    const png = await page.evaluate(([a, b]) => window.__livelab.outputPNG(a, b), [w, h]);
    expect(Buffer.from(png.split(',')[1], 'base64')).toMatchSnapshot(`layout-${name}.png`, {
      maxDiffPixelRatio: 0.01,
    });
  }
  noErrors();
});

test('layout switches crossfade for 400 ms; B shows the teacher layout; preflight follows the layout', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.getByRole('combobox', { name: 'Layout' }).selectOption('board');
  expect(await page.evaluate(() => window.__livelab.app.layout)).toBe('board');
  await expect.poll(() => page.evaluate(() => window.__livelab.app.layoutTransitioning)).toBe(false);
  await page.evaluate(() => window.__livelab.app.commands.run('layout', { layout: 'side' }));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.layoutTransitioning), { timeout: 300 })
    .toBe(true);
  await expect.poll(() => page.evaluate(() => window.__livelab.app.layoutTransitioning)).toBe(false);
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.__livelab.app.effectiveLayout())).toBe('teacher');
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.__livelab.app.effectiveLayout())).toBe('side');
  // Typed command and the scene keep it.
  await page.evaluate(() => window.__livelab.app.runText('layout vertical'));
  expect(await page.evaluate(() => window.__livelab.app.layout)).toBe('vertical');
  expect(await page.evaluate(() => window.__livelab.app.lessons!.snapshot().scenes[0].layout)).toBe(
    'vertical',
  );
  noErrors();
});
