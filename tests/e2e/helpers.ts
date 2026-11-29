import { expect, type Page } from '@playwright/test';
import type { LiveLabTestApi } from '../../src/testApi';

export type Api = LiveLabTestApi;
declare global {
  interface Window {
    __livelab: LiveLabTestApi;
  }
}

/** Collect console errors; call the returned fn at the end of a test to assert none happened. */
export function watchErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return () => expect(errors, errors.join('\n')).toEqual([]);
}

export async function openApp(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query ? `?${query}` : ''}`);
  await page.waitForFunction(() => !!window.__livelab?.app.lessons?.isReady);
}
