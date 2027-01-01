import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { example, quietNet, saved, visit } from './helpers';

test('a garden from version 8 in the same browser opens by itself, and the old save is untouched', async ({ page }) => {
  const old = readFileSync('tests/fixtures/v8/first-bed.storage.json', 'utf8');
  await quietNet(page);
  await page.addInitScript((t) => { if (!localStorage.getItem('gardensync.v8.doc')) localStorage.setItem('gardensync.v8.doc', t); }, old);
  await visit(page, '/?today=2027-02-20');
  await expect(page.locator('.toast')).toContainText('Your garden from the old GardenSync is here');
  await expect(page.locator('.mine li').first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gardensync.v8.doc'))).toBe(old);
});

test('a garden from version 7 opens by itself too, and its crowded plants are found better spots', async ({ page }) => {
  await quietNet(page);
  const old = { version: 2, containers: [
    { id: 'a', type: 'raised-bed', name: 'Main bed', canvasX: 0, canvasY: 0, w: 4, h: 8, diameter: null, vertical: true, plants: [{ id: 'p1', plantId: 'tomato-roma', x: 20, y: 40 }, { id: 'p2', plantId: 'tomato-roma', x: 60, y: 40 }, { id: 'p3', plantId: 'carrot', x: 0, y: 280 }] },
    { id: 'b', type: 'grow-bag', name: 'Bag', canvasX: 240, canvasY: 0, w: null, h: null, diameter: 1.5, plants: [] },
  ] };
  await page.addInitScript((s) => { if (!localStorage.getItem('gardensync.9')) localStorage.setItem('gardensync_state', s); }, JSON.stringify(old));
  await visit(page, '/?today=2027-02-20');
  await expect(page.getByText('Your garden from the old GardenSync is here')).toBeVisible();
  await page.getByRole('tab', { name: 'Plants' }).or(page.getByRole('button', { name: 'Plants', exact: true })).first().click();
  await expect(page.getByRole('heading', { name: 'One plant needs a better spot' })).toBeVisible();
  await page.getByRole('button', { name: 'Find it a better spot' }).click();
  await expect(page.getByText('One planting moved to a better spot.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /better spot/ })).toHaveCount(0);
  await expect.poll(async () => (await saved(page))?.beds.map((b) => [b.name, b.w, b.l])).toEqual([['Main bed', 48, 96], ['Bag', 18, 18]]);
  const g = (await saved(page))!;
  expect(g.plantings).toHaveLength(3);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('gardensync_state')))!)).toEqual(old);
});

test('a broken save does not stop the app from opening', async ({ page }) => {
  await quietNet(page);
  await page.addInitScript(() => { localStorage.setItem('gardensync.9', '{"schema":9,"beds":"no"'); localStorage.setItem('gardensync.v8.doc', 'not json'); });
  await visit(page, '/');
  await expect(page.getByRole('button', { name: 'Build my garden' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('It is set aside, not thrown away');
  expect(await page.evaluate(() => localStorage.getItem('gardensync.9.unread'))).toBe('{"schema":9,"beds":"no"');
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save it as a file' }).click();
  expect(readFileSync(await (await wait).path(), 'utf8')).toBe('{"schema":9,"beds":"no"');
});

test('one bad planting does not cost the whole garden', async ({ page }) => {
  await example(page);
  await expect.poll(async () => (await saved(page))?.beds.length).toBeGreaterThan(3);
  const g = (await saved(page))! as unknown as { plantings: { w: unknown }[] };
  const all = g.plantings.length;
  g.plantings[0]!.w = 'wide';
  await page.evaluate((s) => { window.addEventListener('pagehide', () => localStorage.setItem('gardensync.9', s)); }, JSON.stringify(g));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Part of your saved garden could not be read');
  await page.getByRole('button', { name: 'All right' }).click();
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(all - 1);
});

test('a browser that keeps nothing still opens the app, and says so', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
  await quietNet(page);
  await visit(page, '/?today=2027-02-20');
  await page.getByRole('button', { name: 'Try it with this one' }).click();
  await expect(page.getByPlaceholder('Find a plant')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('not letting the garden be saved');
});

test('the same garden in two windows stays one garden', async ({ page, context }) => {
  await example(page);
  await expect.poll(async () => (await saved(page))?.beds.length).toBeGreaterThan(3);
  const two = await context.newPage();
  await quietNet(two);
  await visit(two, '/?today=2027-02-20');
  await two.getByRole('button', { name: 'Beds', exact: true }).click();
  await page.getByRole('button', { name: 'Beds', exact: true }).click();
  const n = await page.locator('.mine li').count(), beds = (await saved(page))!.beds.length;
  await expect(two.locator('.mine li')).toHaveCount(n);
  await page.locator('.mine button').first().click();
  await page.locator('.tag').getByRole('button', { name: 'Remove' }).click();
  await expect(two.locator('.mine li')).toHaveCount(n - 1);
  await two.locator('.mine button').first().click();
  await two.locator('.tag').getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.mine li')).toHaveCount(n - 2);
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(beds - 2);
});

test('a year is not turned when there is no room to keep it', async ({ page }) => {
  await example(page);
  await page.goto('/?today=2028-01-10');
  await page.getByRole('button', { name: 'My year' }).click();
  await page.evaluate(() => { const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k: string, x: string) { if (k.includes('.year.')) throw new DOMException('full', 'QuotaExceededError'); put.call(this, k, x); }; });
  await page.getByRole('button', { name: 'Plan 2028 in these beds' }).click();
  await expect(page.locator('.toast')).toContainText('no room left to keep 2027');
  expect((await saved(page))?.year).toBe(2027);
});

test('a saved copy opens again just as it was', async ({ page }) => {
  await example(page);
  await page.getByRole('button', { name: 'Settings: town, compass, backup' }).click();
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a copy' }).click();
  const path = await (await wait).path();
  const { earlier, ...was } = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  expect(earlier).toEqual([]);
  await page.getByRole('button', { name: 'Bare grass' }).click();
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(0);
  await page.getByRole('button', { name: 'Settings: town, compass, backup' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'garden.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(was)) });
  await expect.poll(() => saved(page)).toEqual(was);
});

test('a file that is not a garden is refused in words', async ({ page }) => {
  await example(page);
  await page.getByRole('button', { name: 'Settings: town, compass, backup' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.getByText('That file is not a garden saved from here.')).toBeVisible();
});

test('a new year keeps the old one to look back at, and it can not be changed', async ({ page }) => {
  await example(page);
  const first = (await saved(page))!;
  await page.reload();
  await page.goto('/?today=2028-01-10');
  await page.getByRole('button', { name: 'My year' }).click();
  await page.getByRole('button', { name: 'Plan 2028 in these beds' }).click();
  await expect.poll(async () => (await saved(page))?.year).toBe(2028);
  const now = (await saved(page))!;
  expect(now.beds.map((b) => b.id)).toEqual(first.beds.map((b) => b.id));
  await page.getByRole('button', { name: 'Look back at 2027' }).click();
  await expect(page.getByRole('heading', { name: 'Your garden in 2027' })).toBeVisible();
  await expect(page.locator('.past li').first()).toBeVisible();
  const c = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(c.x + c.width * 0.5, c.y + c.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width * 0.6, c.y + c.height * 0.6, { steps: 5 });
  await page.mouse.up();
  expect(await saved(page)).toEqual(now);
  await page.getByRole('button', { name: 'Back to 2028' }).first().click();
  await expect(page.getByRole('heading', { name: 'Your garden in 2027' })).toBeHidden();
});

test('a page that never arrives says so and offers a way out', async ({ page }) => {
  await page.route(/assets\/Year-.*\.js/, () => {});
  await example(page);
  await page.getByRole('button', { name: 'My year' }).click();
  await expect(page.locator('.slow')).toContainText('One moment');
  await expect(page.getByRole('button', { name: 'Load the page again' })).toBeVisible({ timeout: 15_000 });
  await page.unroute(/assets\/Year-.*\.js/);
  await page.getByRole('button', { name: 'Load the page again' }).click();
  await page.getByRole('button', { name: 'My year' }).click();
  await expect(page.getByRole('tab', { name: 'Jobs' })).toBeVisible();
});

test('when the app itself never arrives, the page says what to do', async ({ page }) => {
  await page.route(/assets\/index-.*\.js/, (r) => r.fulfill({ status: 404, contentType: 'text/html', body: 'no' }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: 'load the page again' })).toBeVisible({ timeout: 12_000 });
  await page.unroute(/assets\/index-.*\.js/);
  // A page can stand in line for the graphics card. A person would tap the link again, and so does the test.
  const again = page.getByRole('link', { name: 'load the page again' });
  await expect(async () => {
    if (await again.isVisible()) await again.click();
    await expect(page.getByRole('button', { name: 'Build my garden' })).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.locator('.wait')).toHaveCount(0);
});

test('tapping My year at the very moment it arrives by itself still shows it', async ({ page }) => {
  // The app fetches the page quietly 2.5 s after opening. Hold that back, and let it land right after the tap.
  await page.addInitScript(() => {
    const real = window.setTimeout.bind(window);
    (window as unknown as { setTimeout: unknown }).setTimeout = (f: () => void, ms?: number, ...a: unknown[]) => { if (ms === 2500) { (window as unknown as { fetchNow: () => void }).fetchNow = f; return 0; } return real(f, ms, ...a); };
  });
  await example(page);
  const file = readdirSync('dist/assets').find((f) => /^Year-.*\.js$/.test(f))!;
  await page.evaluate(async (f) => {
    await import(`/assets/${f}`);
    [...document.querySelectorAll<HTMLButtonElement>('.steps button')].find((b) => b.textContent === 'My year')!.click();
    await Promise.resolve(); await Promise.resolve();
    (window as unknown as { fetchNow: () => void }).fetchNow();
  }, file);
  await expect(page.locator('.panel > *').first()).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('.panel')).toContainText('Order your seeds');
});

test('a plant picture that did not arrive is asked for again', async ({ page }) => {
  let asked = 0;
  await page.route('**/art/plants/tomato.webp', (r) => (++asked === 1 ? r.abort() : r.continue()));
  await example(page);
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect.poll(() => page.evaluate(() => (window as unknown as { stage: { world: { art: { sheet(id: string): { image: { width?: number } | null } } } } }).stage.world.art.sheet('tomato').image?.width ?? 0), { timeout: 15_000 }).toBeGreaterThan(100);
});
