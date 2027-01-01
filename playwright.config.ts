import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against the production build, served with the live site's own security headers,
// so what passes here is what ships.
const browsers = (process.env.E2E_BROWSERS ?? 'chromium,firefox,webkit').split(',');

// Headless Chromium draws WebGL in software unless told otherwise; this PC has a graphics card.
const gpu = process.env.CI ? {} : { launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } };
// Firefox without a window gets no WebGL on a machine without a card. CI gives it a pretend screen (xvfb) and says yes to software drawing.
const fox = process.env.CI ? { launchOptions: { headless: false, firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } } } : {};

export default defineConfig({
  timeout: process.env.CI ? 120_000 : 60_000,
  testDir: 'tests/e2e',
  testIgnore: '**/shots.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Every page asks the one graphics card for a surface, and WebKit waits in line for it: with six gardens
  // at once (and a game running beside them) a page can stand still for 15 s. Three is dependable.
  // GitHub's machines have no card at all and draw on the processor, so there it is one at a time.
  workers: process.env.CI ? 1 : 3,
  reporter: process.env.CI ? 'github' : 'line',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    // Page routing cannot see requests from a page the service worker controls (WebKit), so mocks
    // would leak to the real network. Only the offline spec turns the service worker on.
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'node tools/serve.mjs dist 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    ...browsers.map((name) => ({
      name,
      use: { ...(name === 'chromium' ? gpu : name === 'firefox' ? fox : {}), ...devices[name === 'chromium' ? 'Desktop Chrome' : name === 'firefox' ? 'Desktop Firefox' : 'Desktop Safari'] },
    })),
    ...(browsers.includes('chromium') ? [{ name: 'phone', use: { ...devices['Pixel 7'], ...gpu } }] : []),
  ],
});
