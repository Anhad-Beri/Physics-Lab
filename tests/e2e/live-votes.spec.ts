import { test, expect, type Page } from '@playwright/test';
import { openApp, watchErrors } from './helpers';

test('S08 §4 live votes: two students vote (one changes), tallies show on the card, students see the reveal', async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const noErrors = watchErrors(page);
  await openApp(page, 'remote=bc');
  await page.evaluate(() => window.__livelab.app.commands.run('goLive'));
  const dlg = page.getByRole('dialog', { name: 'Live class' });
  const url = await dlg.getByTestId('live-url').inputValue();
  const students: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const s = await context.newPage();
    await s.goto(url);
    await expect(s.getByTestId('live-status')).toContainText('Live', { timeout: 10000 });
    students.push(s);
  }
  await expect(dlg.getByTestId('live-count')).toHaveText('2 students watching');
  await page.keyboard.press('Escape');

  await page.evaluate(() => window.__livelab.runText('ask Which lands first? | 1 kg | 10 kg | *Same time'));
  const [a, b] = students;
  // Student A taps an option button; student B uses a key, then changes their mind.
  const vote = a.getByRole('group', { name: 'Your answer' });
  await expect(vote).toBeVisible();
  await vote.getByRole('button', { name: /^A\./ }).click();
  await expect(b.getByRole('group', { name: 'Your answer' })).toBeVisible();
  await b.keyboard.press('3');
  await expect.poll(() => page.evaluate(() => window.__livelab.card().votes)).toEqual([1, 0, 1]);
  await b.keyboard.press('2');
  await expect.poll(() => page.evaluate(() => window.__livelab.card().votes)).toEqual([1, 1, 0]);
  // Students see the tallies too, and their own pick stays.
  await expect.poll(() => a.evaluate(() => window.__livelab.card().votes)).toEqual([1, 1, 0]);
  expect(await a.evaluate(() => window.__livelab.card().chosen)).toBe(0);
  await expect(vote.getByRole('button', { name: /^A\./ })).toHaveAttribute('aria-pressed', 'true');

  // The teacher reveals (Space), then shows the answer: votes close, students see the result.
  await page.keyboard.press('Space');
  await expect.poll(() => a.evaluate(() => window.__livelab.card().phase)).toBe('revealed');
  await b.keyboard.press('1'); // too late: voting has closed
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__livelab.card().votes)).toEqual([1, 1, 0]);
  await page.keyboard.press('Space');
  await expect(a.getByTestId('vote-result')).toHaveText('✗ The answer was C');
  await expect(b.getByTestId('vote-result')).toHaveText('✗ The answer was C');
  noErrors();
});
