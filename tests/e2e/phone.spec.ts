import { expect, test, type Page } from '@playwright/test';
import { saved, spot, start } from './helpers';

test.skip(({ isMobile }) => !isMobile, 'for a phone');

test('tap a pot, tap the grass, tap a plant, tap the soil', async ({ page }) => {
  await start(page);
  await page.locator('.bed-item').filter({ hasText: '5 gallon bucket' }).tap();
  await expect(page.getByText('then tap the grass where it goes')).toBeVisible();
  const p = await spot(page, 0, 0);
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(1);
  await page.getByRole('button', { name: 'Close' }).first().tap();
  await page.getByRole('button', { name: 'Plants', exact: true }).tap();
  await page.locator('.plantling').filter({ hasText: /^Sweet pepper$/ }).tap();
  await page.getByRole('button', { name: 'Put it in the best spot' }).tap();
  await expect.poll(async () => (await saved(page))?.plantings[0]?.plantId).toBe('pepper');
});

/** A finger that slides, the way a real one does: many small moves. */
async function swipe(page: Page, a: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const at = (k: number) => [{ x: a.x + dx * k, y: a.y + dy * k }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 12) }); await page.waitForTimeout(25); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('one tap on the shelf does one thing, and nothing is planted or sized by itself', async ({ page }) => {
  await start(page);
  const bed = page.locator('.bed-item').filter({ hasText: 'Wood raised bed' });
  await bed.tap();
  await page.waitForTimeout(600);
  await expect(page.getByText('then tap the grass where it goes')).toBeVisible();
  await expect(page.locator('.sizes [aria-pressed="true"]')).toHaveText('4 by 8 ft');
  const p = await spot(page, 0, 0);
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(1);
  await page.getByRole('button', { name: 'Close' }).first().tap();
  await page.getByRole('button', { name: 'Plants', exact: true }).tap();
  for (const name of [/^Carrot$/, /^Zucchini$/]) {
    await page.locator('.plantling').filter({ hasText: name }).tap();
    await page.waitForTimeout(600);
    expect((await saved(page))?.plantings).toHaveLength(0);
    await page.getByRole('button', { name: 'Put it back' }).first().tap();
  }
});

test('a pot dragged by finger goes where the finger goes', async ({ page }) => {
  await start(page);
  await page.locator('.bed-item').filter({ hasText: '5 gallon bucket' }).tap();
  const p = await spot(page, 0, 0);
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(1);
  await page.getByRole('button', { name: 'Close' }).first().tap();
  const was = (await saved(page))!.beds[0]!;
  const from = await spot(page, was.x, was.y), to = await spot(page, was.x + 24, was.y);
  await swipe(page, from, to.x - from.x, to.y - from.y);
  await expect.poll(async () => (await saved(page))!.beds[0]!.x).not.toBe(was.x);
  const now = (await saved(page))!.beds[0]!;
  expect(Math.abs(now.x - was.x - 24)).toBeLessThan(7);
  expect(Math.abs(now.y - was.y)).toBeLessThan(7);
});

test('nothing runs off the side of the screen', async ({ page }) => {
  await start(page);
  for (const name of ['Beds', 'Plants', 'My year']) {
    await page.getByRole('button', { name, exact: true }).tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});
