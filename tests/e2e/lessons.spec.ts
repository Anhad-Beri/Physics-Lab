import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('lessons: autosaved lesson is restored after a reload', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.add('box', 500, 600, {});
    window.__livelab.add('ball', 900, 300, {});
  });
  await page.keyboard.press('Control+s');
  const badge = page.locator('.save-badge');
  await expect(badge).toHaveText('Saved ✓');
  await page.reload();
  await page.waitForFunction(() => !!window.__livelab?.app.lessons?.isReady);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type).sort()))
    .toEqual(['ball', 'box']);
  await expect(badge).toHaveText('Saved ✓');
  noErrors();
});

test('lessons: library lists lessons; new + open switches between them', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.add('box', 500, 600, {}));
  await page.getByRole('button', { name: 'Lesson library' }).click();
  const dlg = page.getByRole('dialog', { name: 'Lesson library' });
  await dlg.getByRole('button', { name: '＋ New lesson' }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__livelab.app.lab.things.length)).toBe(0);
  await page.getByRole('button', { name: 'Lesson library' }).click();
  await expect(dlg.locator('.lesson-list li')).toHaveCount(2);
  await dlg.locator('.lesson-list li:not(.current)').getByRole('button', { name: 'Open' }).click();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type)))
    .toEqual(['box']);
  noErrors();
});

test('lesson sidebar: create scenes, reorder (buttons + drag), delete and undo', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => window.__livelab.add('box', 500, 600, {}));
  await page.getByRole('button', { name: 'Lesson scenes' }).click();
  const bar = page.getByRole('complementary', { name: 'Lesson scenes' });
  await expect(bar).toBeVisible();
  const items = bar.locator('.scene-list > li');
  await expect(items).toHaveCount(1);
  await bar.getByRole('button', { name: '⧉ Duplicate' }).click();
  await bar.getByRole('button', { name: '＋ Blank' }).click();
  await expect(items).toHaveCount(3);
  const titles = () => items.locator('.title-btn').allInnerTexts();
  await expect.poll(titles).toEqual(['Scene 1', 'Scene 1 (copy)', 'Scene 3']);
  // The current scene (blank) is the last one, shown as current.
  await expect(items.nth(2)).toHaveAttribute('aria-current', 'true');
  expect(await page.evaluate(() => window.__livelab.app.lab.things.length)).toBe(0);
  // Rename by double-click.
  await items.nth(2).locator('.title-btn').dblclick();
  await bar.getByLabel('Rename scene title').fill('Ramp');
  await page.keyboard.press('Enter');
  await expect.poll(titles).toEqual(['Scene 1', 'Scene 1 (copy)', 'Ramp']);
  // Reorder with buttons, then by drag and drop.
  await bar.getByRole('button', { name: 'Move scene 3 up' }).click();
  await expect.poll(titles).toEqual(['Scene 1', 'Ramp', 'Scene 1 (copy)']);
  await items.nth(2).dragTo(items.nth(0));
  await expect.poll(titles).toEqual(['Scene 1 (copy)', 'Scene 1', 'Ramp']);
  // Thumbnails render.
  await expect.poll(() => items.locator('img').count()).toBe(3);
  // Navigate by clicking a thumbnail.
  await bar.getByRole('button', { name: 'Go to scene 2' }).click();
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type)))
    .toEqual(['box']);
  // Delete (undoable with Z).
  await bar.getByRole('button', { name: 'Delete scene 3' }).click();
  await expect.poll(titles).toEqual(['Scene 1 (copy)', 'Scene 1']);
  await page
    .locator('canvas')
    .first()
    .focus()
    .catch(() => {});
  await page.evaluate(() => window.__livelab.app.commands.run('undo'));
  await expect.poll(titles).toEqual(['Scene 1 (copy)', 'Scene 1', 'Ramp']);
  noErrors();
});

test('scene navigation: → / ← / PageDown / toolbar move across 3 scenes with a crossfade', async ({
  page,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const a = window.__livelab.app;
    window.__livelab.add('box', 400, 600, {});
    a.commands.run('sceneAdd', { kind: 'blank' });
    window.__livelab.add('ball', 800, 300, {});
    a.commands.run('sceneAdd', { kind: 'blank' });
    window.__livelab.add('ramp', 800, 700, {});
    a.commands.run('sceneGoto', { index: 0 });
    (window as unknown as { __changes: number[] }).__changes = [];
    a.bus.on('scene:change', (e) => (window as unknown as { __changes: number[] }).__changes.push(e.index));
  });
  const types = () => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type));
  await expect.poll(types).toEqual(['box']);
  const nav = page.getByRole('group', { name: 'Scenes' });
  await expect(nav).toContainText('1 / 3');
  await page.keyboard.press('ArrowRight');
  await expect.poll(types).toEqual(['ball']);
  // The crossfade runs on the (recorded) stage.
  expect(await page.evaluate(() => window.__livelab.app.transition?.progress() !== null)).toBe(true);
  await page.keyboard.press('PageDown');
  await expect.poll(types).toEqual(['ramp']);
  await expect(nav).toContainText('3 / 3');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(types).toEqual(['ball']);
  await nav.getByRole('button', { name: 'Previous scene (←)' }).click();
  await expect.poll(types).toEqual(['box']);
  expect(await page.evaluate(() => (window as unknown as { __changes: number[] }).__changes)).toEqual([
    1, 2, 1, 0,
  ]);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__livelab.app.transition?.progress())).toBeNull();
  noErrors();
});

test('.livelab export → import round-trip is identical (library + drag and drop)', async ({ page }) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const a = window.__livelab.app;
    window.__livelab.add('box', 500, 600, {});
    a.commands.run('setNotes', { text: 'Ask first' });
    a.commands.run('sceneAdd', { kind: 'blank' });
    window.__livelab.add('ball', 800, 300, {});
  });
  const before = await page.evaluate(() => window.__livelab.app.lessons!.snapshot());
  await page.getByRole('button', { name: 'Lesson library' }).click();
  const dlg = page.getByRole('dialog', { name: 'Lesson library' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: /^Export / }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.livelab$/);
  const path = await download.path();
  await dlg.getByLabel('Import lesson file').setInputFiles(path!);
  await expect(dlg).toHaveCount(0);
  const after = await page.evaluate(() => window.__livelab.app.lessons!.snapshot());
  expect(after.id).not.toBe(before.id);
  // Identical content (ids / timestamps aside).
  const strip = (l: typeof before) => ({ ...l, id: '', createdAt: 0, updatedAt: 0 });
  expect(strip(after)).toEqual(strip(before));
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lab.things.map((t) => t.type)))
    .toEqual(['box']);

  // Drag and drop the same file onto the app.
  const fs = await import('node:fs');
  const b64 = fs.readFileSync(path!).toString('base64');
  await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'drop.livelab'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  await expect
    .poll(() => page.evaluate(() => window.__livelab.app.lessons!.store.list().then((l) => l.length)))
    .toBe(3);
  noErrors();
});
