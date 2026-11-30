import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;
const PWA_PORT = 4175;
const TIMING = /(frameloop|grab|smoke|perf).spec.ts/;
/** Specs that open several app pages at once (host + students / phone). */
const MULTIPAGE = /(live|live-votes|phone|student).spec.ts/;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1600, height: 1000 },
    permissions: ['camera', 'microphone'],
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: [/record(er)?.spec.ts/, /pwa.spec.ts/, TIMING, MULTIPAGE],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } },
    },
    // Multi-page specs (3 app instances each) time out when run beside the parallel batch: one at a time.
    {
      name: 'multipage',
      testMatch: MULTIPAGE,
      dependencies: ['chromium'],
      workers: 1,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } },
    },
    // Specs that measure fps / throw speed: run after the main batch so parallel load can't skew them.
    {
      name: 'timing',
      testMatch: TIMING,
      dependencies: ['multipage'],
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } },
    },
    // Encoding specs are CPU-heavy: run them after everything else so timing-sensitive specs aren't starved.
    {
      name: 'recording',
      testMatch: /record(er)?.spec.ts/,
      dependencies: ['timing'],
      workers: 1,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } },
    },
    // Offline/PWA needs a production build with the service worker (vite preview on another port).
    {
      name: 'pwa',
      testMatch: /pwa.spec.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PWA_PORT}`, serviceWorkers: 'allow' },
    },
  ],
  webServer: [
    {
      command: `npx vite --mode test --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --logLevel warn && npx vite preview --port ${PWA_PORT} --strictPort`,
      url: `http://localhost:${PWA_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
  ],
});
