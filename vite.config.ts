import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as {
  version: string;
};
/** Bump when the MediaPipe wasm/models change so old caches are dropped. */
export const VISION_CACHE = 'livelab-vision-v0.10';

export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version),
  },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // registered in src/app/pwa.ts (shows the "Offline ready" toast)
      includeAssets: ['icons/logo.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'LiveLab',
        short_name: 'LiveLab',
        description: 'Teach physics with your hands: record lectures with live, hand-controlled simulations.',
        theme_color: '#0a1020',
        background_color: '#0a1020',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/logo.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // App shell: html/js/css/icons. The big vision files use a versioned runtime cache instead.
        globPatterns: ['**/*.{html,js,css,svg,png,ico,webmanifest}'],
        globIgnores: ['wasm/**', 'models/**'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/(phone|student)\.html/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/wasm/') || url.pathname.startsWith('/models/'),
            handler: 'CacheFirst',
            options: {
              cacheName: VISION_CACHE,
              expiration: { maxEntries: 20 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  // Pre-bundle deps that are only imported deep in the graph (avoids a mid-test reload on first use).
  optimizeDeps: { include: ['poly-decomp', 'matter-js'] },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        phone: resolve(import.meta.dirname, 'phone.html'),
        student: resolve(import.meta.dirname, 'student.html'),
      },
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
