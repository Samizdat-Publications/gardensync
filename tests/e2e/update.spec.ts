import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
// An earlier version that keeps itself in the browser and answers from there, as 8.4 does.
const OLD: Record<string, string> = {
  '/': '<!doctype html><title>old</title><p>the old version</p><script src="/old.js"></script>',
  '/old.js': "navigator.serviceWorker.register('/sw.js')",
  '/sw.js': "self.addEventListener('install', (e) => e.waitUntil(caches.open('old').then((c) => c.add('/')))); self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(caches.match('/', { cacheName: 'old' }).then((r) => r ?? fetch(e.request))); });",
};

test('a new version reaches someone who still has the old one open in another tab', async ({ context }) => {
  let published = false;
  const server = createServer((q, r) => {
    const path = new URL(q.url!, 'http://x').pathname;
    const file = join('dist', path === '/' ? 'index.html' : path);
    const old = OLD[path];
    if (!published && old) return void r.writeHead(200, { 'Content-Type': path.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(old);
    if (!published || !existsSync(file) || statSync(file).isDirectory()) return void r.writeHead(404).end();
    r.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  try {
    const left = await context.newPage();
    await left.goto(url);
    await left.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await left.reload();
    published = true;
    const page = await context.newPage();
    await page.goto(url);
    await expect(page.getByText('the old version')).toBeVisible();
    // The new one arrives behind it while they look, and the next load shows it, with the first tab still
    // open. Reloading over and over would only put off the browser's own look for a new version.
    await expect.poll(() => page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return !r?.installing && !r?.waiting && (await caches.keys()).some((k) => k.includes('precache'));
    }), { timeout: 45_000, intervals: [500] }).toBe(true);
    await page.reload();
    await expect(page.getByText('the old version')).toHaveCount(0);
    await expect(page.locator('#app > :not(.wait)').first()).toBeVisible();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('the whole garden, paintings too, is there without a connection', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('#app > :not(.wait)').first()).toBeVisible();
  const files = JSON.parse(readFileSync('dist/art.json', 'utf8')) as string[];
  expect(files.length).toBeGreaterThan(300);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('art')).keys()).length), { timeout: 60_000 }).toBe(files.length);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app > :not(.wait)').first()).toBeVisible();
  const missing = await page.evaluate(async (all) => {
    const ok = await Promise.all(all.map((f) => fetch(f).then(async (r) => r.ok && (await r.blob()).size > 500, () => false)));
    return all.filter((_, i) => !ok[i]);
  }, files);
  expect(missing).toEqual([]);
});
