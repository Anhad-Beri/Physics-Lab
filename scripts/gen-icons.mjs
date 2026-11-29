// Render public/icons/logo.svg to the PNG sizes the PWA manifest needs (uses Playwright's Chromium).
// Run: node scripts/gen-icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const svg = readFileSync(resolve(root, 'public/icons/logo.svg'), 'utf8');
const out = [
  { file: 'icon-192.png', size: 192, pad: 0 },
  { file: 'icon-512.png', size: 512, pad: 0 },
  // Maskable: keep the art inside the 80 % safe zone.
  { file: 'icon-maskable-512.png', size: 512, pad: 0.12, bg: '#0a1020' },
  { file: 'apple-touch-icon.png', size: 180, pad: 0 },
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const o of out) {
  const inner = Math.round(o.size * (1 - 2 * o.pad));
  await page.setViewportSize({ width: o.size, height: o.size });
  await page.setContent(
    `<html><body style="margin:0;background:${o.bg ?? 'transparent'};display:grid;place-items:center;width:${o.size}px;height:${o.size}px">` +
      svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) +
      '</body></html>',
  );
  await page.screenshot({ path: resolve(root, 'public/icons', o.file), omitBackground: !o.bg });
  console.log('wrote', o.file);
}
await browser.close();
