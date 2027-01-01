import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { example, listen, saved } from './helpers';

test('the year says what is next, a tick moves it on, and the other pages have their numbers', async ({ page }) => {
  const errors = listen(page);
  await example(page);
  await page.getByRole('button', { name: 'My year' }).click();
  const next = page.getByRole('region', { name: 'Next job' });
  const first = await next.getByRole('heading').textContent();
  await next.getByRole('button', { name: 'Done' }).click();
  await expect(next.getByRole('heading')).not.toHaveText(first!);
  await expect.poll(async () => Object.keys((await saved(page))?.done ?? {}).length).toBeGreaterThan(0);

  await page.getByRole('tab', { name: 'Shopping' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /About \$\d+/ })).toBeVisible();
  // Each line reads across: picture, words, box. The words get the room.
  const rows = await page.locator('.year .month .job').all();
  expect(rows.length).toBeGreaterThan(8);
  for (const row of rows) {
    const words = (await row.locator('.job-main b').boundingBox())!, box = (await row.getByRole('checkbox').boundingBox())!;
    expect(words.width).toBeGreaterThan(140);
    expect(box.x).toBeGreaterThan(words.x + words.width - 2);
  }
  await page.getByRole('tab', { name: 'Harvest' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /pounds of food/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Water' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/water/i);
  expect(errors.filter((e) => !/ERR_FAILED|open-meteo/.test(e))).toEqual([]);
});

test('jobs go into a calendar file', async ({ page }) => {
  await example(page);
  await page.getByRole('button', { name: 'My year' }).click();
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Put in my calendar' }).click();
  const file = await wait;
  expect(file.suggestedFilename()).toBe('garden-2027.ics');
  const text = readFileSync(await file.path(), 'utf8');
  expect(text).toMatch(/^BEGIN:VCALENDAR\r\n/);
  expect(text.match(/BEGIN:VEVENT/g)!.length).toBeGreaterThan(20);
  expect(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
});

test('the fridge page opens with the plan and the jobs on it', async ({ page, context }) => {
  await context.addInitScript(() => { window.print = () => { document.documentElement.dataset.printed = 'yes'; }; });
  await example(page);
  await page.getByRole('button', { name: 'My year' }).click();
  const wait = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Print for the fridge' }).click();
  const sheet = await wait;
  await expect(sheet.locator('body')).toContainText('Example backyard');
  await expect(sheet.locator('svg').first()).toBeVisible();
  expect(await sheet.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
});

test('what was picked is written down, added up and kept with the year', async ({ page }) => {
  await example(page, '2027-08-12');
  await page.getByRole('button', { name: 'My year' }).click();
  await page.getByRole('tab', { name: 'Harvest' }).click();
  const form = page.locator('.write-down');
  await form.getByRole('button', { name: 'Write it down' }).click();
  await expect(form.getByRole('alert')).toContainText('Type a number');
  await form.getByLabel('What').selectOption('tomato');
  for (const n of ['4.5', '3']) { await form.getByLabel('How much').fill(n); await form.getByLabel('How much').press('Enter'); await expect(form.getByLabel('How much')).toHaveValue(''); }
  await expect(page.locator('.lines .got')).toHaveText('7.5 lb picked so far');
  await expect.poll(async () => (await saved(page))?.picked.map((p) => p.oz)).toEqual([72, 48]);
  await page.getByText('The 2 pickings you wrote down').click();
  await page.getByRole('button', { name: 'Take it off the list' }).first().click();
  await expect.poll(async () => (await saved(page))?.picked.length).toBe(1);
});

test('a frost date of your own holds the tomatoes back, and a wild one is refused', async ({ page }) => {
  await example(page);
  const day = () => page.evaluate(() => { const s = (window as unknown as { stage: { world: { site: { planted: Map<string, { planting: { plantId: string }; life: { in: number } }> } } } }).stage.world.site; return [...s.planted.values()].find((p) => p.planting.plantId === 'tomato')!.life.in; });
  const was = await day();
  await page.getByRole('button', { name: 'Settings: town, compass, backup' }).click();
  const box = page.getByLabel('Safe from frost after', { exact: true });
  await expect(box).toHaveValue('May 15');
  await box.fill('May 25');
  await box.press('Enter');
  await expect(box).toHaveValue('May 25');
  await page.getByRole('button', { name: 'Safe from frost after: a day later' }).click();
  await expect(box).toHaveValue('May 26');
  await expect.poll(async () => (await saved(page))?.climate.lastFrost.p90).toBe('05-26');
  // Warm soil set the day before; now the frost does.
  const safe = Date.UTC(2027, 4, 26) / 864e5;
  expect(was).toBeLessThan(safe);
  expect(await day()).toBe(safe);
  await box.fill('December 1');
  await box.press('Enter');
  await expect(box).toHaveValue('May 26');
});
