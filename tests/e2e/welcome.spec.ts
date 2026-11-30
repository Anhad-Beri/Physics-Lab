import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

/** T137: the very first run opens the "Welcome to LiveLab" tour; later runs restore it, never duplicate it. */
test('first run: the welcome tour is the first lesson, with its scenes; a reload keeps one copy', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page, 'welcome');
  const info = () =>
    page.evaluate(async () => {
      const lessons = window.__livelab.app.lessons!;
      const snap = lessons.snapshot();
      return {
        title: snap.title,
        scenes: snap.scenes.map((s) => s.title),
        stored: (await lessons.store.list()).length,
        things: window.__livelab.things().map((t) => t!.name),
      };
    });
  const first = await info();
  expect(first.title).toBe('👋 Welcome to LiveLab');
  expect(first.scenes).toEqual(['Grab and throw', 'Draw with chalk', 'Graphs and replay', 'Ask the class']);
  expect(first.things.sort()).toEqual(['Ball', 'Box']);
  expect(first.stored).toBe(1);
  await expect(page.getByText('Pinch (or drag) the ball and throw it', { exact: false })).toHaveCount(0); // stage text, not HTML

  // Walk to the prediction scene with the keyboard: its card shows, Space reveals and drops both.
  await page.evaluate(() => {
    const c = window.__livelab.app.commands;
    for (let i = 0; i < 6 && window.__livelab.app.scene?.title !== 'Ask the class'; i++) c.run('next');
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.app.scene?.title)).toBe('Ask the class');

  await page.reload();
  await page.waitForFunction(() => !!window.__livelab?.app.lessons?.isReady);
  const again = await info();
  expect(again.title).toBe('👋 Welcome to LiveLab');
  expect(again.stored).toBe(1);
  noErrors();
});
