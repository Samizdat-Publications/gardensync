import { expect, test } from '@playwright/test';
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

test('nothing runs off the side of the screen', async ({ page }) => {
  await start(page);
  for (const name of ['Beds', 'Plants', 'My year']) {
    await page.getByRole('button', { name, exact: true }).tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});
