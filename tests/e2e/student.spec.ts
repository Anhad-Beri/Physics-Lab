import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, watchErrors } from './helpers';

const studentReady = (p: Page) => p.waitForFunction(() => !!window.__livelab?.app.lessons?.isReady);

test('S10 §3 item 10 (share): the student link opens the lesson in student.html and an object can be grabbed', async ({
  page,
  context,
}) => {
  const noErrors = watchErrors(page);
  await openApp(page);
  await page.evaluate(() => {
    const l = window.__livelab;
    l.add('ball', 800, 700);
    l.app.commands.run('share');
  });
  const dlg = page.getByRole('dialog', { name: 'Share with students' });
  await expect(dlg).toBeVisible();
  const url = await dlg.getByTestId('share-url').inputValue();
  expect(url).toMatch(/\/student\.html#lesson=[A-Za-z0-9+\-$]+/);
  // T127: Share to Classroom opens Google's share page with this link (nothing is sent before a click).
  const classroom = dlg.getByRole('link', { name: 'Share to Classroom' });
  await expect(classroom).toHaveAttribute('target', '_blank');
  const href = new URL((await classroom.getAttribute('href'))!);
  expect(href.origin + href.pathname).toBe('https://classroom.google.com/share');
  expect(href.searchParams.get('url')).toBe(url);

  const s = await context.newPage();
  const studentErrors = watchErrors(s);
  await s.goto(url);
  await studentReady(s);
  await expect.poll(() => s.evaluate(() => window.__livelab.app.lab.things.length)).toBe(1);
  // Student mode: no recording or teacher tools, the stage tools are there.
  await expect(s.getByRole('button', { name: 'Record' })).toHaveCount(0);
  await expect(s.getByRole('button', { name: /Speaker notes/ })).toHaveCount(0);
  await expect(s.getByRole('button', { name: 'Equip' })).toBeVisible();
  await expect(s.getByRole('button', { name: /Use my camera/ })).toBeVisible();
  expect(await s.evaluate(() => window.__livelab.app.recorder ?? null)).toBeNull();

  // Grab the ball once it has settled, and drag it.
  await s.waitForTimeout(1200);
  const id = await s.evaluate(() => window.__livelab.app.lab.things[0].id);
  const b0 = (await s.evaluate((i) => window.__livelab.thing(i), id))!;
  const from = await s.evaluate(([x, y]) => window.__livelab.stageToClient(x, y), [b0.x, b0.y]);
  const to = await s.evaluate(([x, y]) => window.__livelab.stageToClient(x, y), [b0.x - 300, b0.y - 250]);
  await s.mouse.move(from.x, from.y);
  await s.mouse.down();
  for (let i = 1; i <= 8; i++)
    await s.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  await expect
    .poll(async () => (await s.evaluate((i) => window.__livelab.thing(i), id))!.x)
    .toBeLessThan(b0.x - 200);
  await s.mouse.up();

  // Predict cards: the student must pick an answer before it moves on.
  await s.evaluate(() => window.__livelab.runText('ask Which lands first? | 1 kg | 10 kg | *Same time'));
  await expect.poll(() => s.evaluate(() => window.__livelab.app.clock.paused)).toBe(true);
  await s.keyboard.press('Space');
  await expect(s.getByText(/Pick an answer first/)).toBeVisible();
  expect(await s.evaluate(() => window.__livelab.app.clock.paused)).toBe(true);
  await s.keyboard.press('3');
  await expect.poll(() => s.evaluate(() => window.__livelab.app.clock.paused)).toBe(false);
  studentErrors();
  noErrors();
});

test('student.html opens a .livelab file and lists its scenes; a broken link says so', async ({ page }) => {
  const noErrors = watchErrors(page);
  await page.goto('/student.html#lesson=broken');
  await studentReady(page);
  await expect(page.getByText(/link is broken/)).toBeVisible();
  const lesson = readFileSync('src/lessons/templates/energy.json');
  const title = JSON.parse(lesson.toString()).title as string;
  await page.getByLabel('Lesson file').setInputFiles({
    name: 'energy.livelab',
    mimeType: 'application/json',
    buffer: lesson,
  });
  await expect(page.getByTestId('student-title')).toHaveText(title);
  const scenes = page.getByRole('list', { name: 'Scenes' }).getByRole('button');
  expect(await scenes.count()).toBeGreaterThan(1);
  await scenes.nth(1).click();
  await expect(scenes.nth(1)).toHaveAttribute('aria-current', 'true');
  noErrors();
});
