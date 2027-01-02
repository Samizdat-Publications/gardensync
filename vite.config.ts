import { readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

/** The list of paintings, so the app can put them by for use without a connection (`src/platform/offline.ts`). */
const artList = (): Plugin => ({
  name: 'art-list',
  apply: 'build',
  generateBundle() {
    const files = readdirSync('public/art', { recursive: true }).map((f) => `art/${String(f).replaceAll('\\', '/')}`);
    this.emitFile({ type: 'asset', fileName: 'art.json', source: JSON.stringify(files.filter((f) => /\.\w+$/.test(f)).sort()) });
  },
});

export default defineConfig({
  plugins: [
    preact(),
    artList(),
    // Installable and offline after the first visit. Only the app's own files are cached; weather
    // requests always go to the network (and the app says so when it is offline).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/crest.png'],
      manifest: {
        name: 'GardenSync',
        short_name: 'GardenSync',
        description: 'Build your garden as it really is, plant it where things will thrive, and be told what to do and when.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#17332d',
        theme_color: '#17332d',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // A new version takes over as soon as it has arrived and shows at the next load. Without this it
        // waits for every tab of the old one to close, and a visitor can be left on the old app for days.
        skipWaiting: true,
        // On a first visit it looks after the page straight away, so the paintings can be put by.
        clientsClaim: true,
        // Only the app itself is fetched before the new version takes over. The paintings are over 300 files:
        // waiting for them kept people on the old version, so they are kept as they are used, and the rest
        // are put by once the garden is up.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}', 'art.json'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        globIgnores: ['404.html', 'art/**'],
        runtimeCaching: [{
          urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes('/art/'),
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'art', cacheableResponse: { statuses: [200] } },
        }],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
