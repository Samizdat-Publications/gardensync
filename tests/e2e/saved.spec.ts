import { readFileSync } from 'node:fs';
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
