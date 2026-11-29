import { test, expect } from '@playwright/test';
import { openApp, watchErrors } from './helpers';
import { makePdf } from './pdfGen';

test('import a 3-page PDF → 3 scenes with boards (rendered locally)', async ({ page }) => {
  const noErrors = watchErrors(page);
  const external: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) external.push(r.url());
  });
  await openApp(page);
  await page.getByRole('button', { name: 'Lesson scenes' }).click();
  const bar = page.getByRole('complementary', { name: 'Lesson scenes' });
  await bar.getByRole('button', { name: '📄 PDF / images' }).click();
  const dlg = page.getByRole('dialog', { name: 'Import slides' });
  await dlg.getByLabel('PDF or image files').setInputFiles({
    name: 'slides.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf(3),
  });
  await dlg.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dlg).toHaveCount(0, { timeout: 20_000 });
  const scenes = () =>
    page.evaluate(() =>
      window.__livelab.app
        .lessons!.snapshot()
        .scenes.map((s) => ({ title: s.title, board: s.board?.image ?? null })),
    );
  await expect.poll(async () => (await scenes()).length).toBe(4);
  const s = await scenes();
  expect(s.slice(1).map((x) => x.title)).toEqual(['Page 1', 'Page 2', 'Page 3']);
  for (const x of s.slice(1)) expect(x.board).toMatch(/^asset:[0-9a-f]{64}$/);
  // Three distinct page images, stored on this device.
  expect(new Set(s.slice(1).map((x) => x.board)).size).toBe(3);
  // The current scene's board is drawn (decoded) on the recorded stage.
  const ref = s[3].board!;
  await expect.poll(() => page.evaluate((r) => window.__livelab.app.boards!.ready(r), ref)).toBe(true);
  expect(external).toEqual([]);
  noErrors();
});
