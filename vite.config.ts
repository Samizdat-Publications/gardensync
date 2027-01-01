import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    // Installable and offline after the first visit. Only the app's own files are cached; weather
    // requests always go to the network (and the app says so when it is offline).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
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
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        globIgnores: ['404.html'],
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
