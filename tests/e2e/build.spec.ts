import { expect, test } from '@playwright/test';
import { carry, listen, saved, settle, spot, start } from './helpers';

test.skip(({ isMobile }) => isMobile, 'phones have their own tests');

test('drag a bed out, set it to the inch, copy it, undo, and find it all there after a reload', async ({ page }) => {
  const errors = listen(page);
  await start(page);
  await carry(page, 'Wood raised bed', await spot(page, 0, 0));
  await page.mouse.up();
  const card = page.getByRole('complementary', { name: 'What you picked' });
  await expect(card).toBeVisible();

  const long = card.getByLabel('Long', { exact: true });
  await long.fill('7 ft 3');
  await long.press('Enter');
  await expect(long).toHaveValue('7 ft 3 in');
  await card.getByRole('button', { name: 'Long: an inch more' }).click();
  await expect(long).toHaveValue('7 ft 4 in');
  await expect.poll(async () => (await saved(page))?.beds[0]?.w).toBe(88);

  await card.getByRole('button', { name: 'Copy' }).click();
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(2);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await saved(page))?.beds.length).toBe(1);

  await page.reload();
  await expect(page.getByRole('button', { name: /^Bed 1/ })).toContainText('7 ft 4 in by 4 ft');
  expect(errors.filter((e) => !/ERR_FAILED|open-meteo/.test(e))).toEqual([]);
});

test('pull a side of a bed to resize it', async ({ page }) => {
  await start(page);
  await carry(page, 'Wood raised bed', await spot(page, 0, 0));
  await page.mouse.up();
  await settle(page);
  const before = (await saved(page))?.beds[0]?.w ?? 96;
  const grip = page.getByRole('button', { name: 'Resize length' }).first();
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2 - 60, g.y + g.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await saved(page))?.beds[0]?.w ?? before).toBeLessThan(before - 6);
});

test('the keyboard alone can put down a bed, size it, move it and plant it', async ({ page }) => {
  await start(page);
  await page.locator('.bed-item').first().focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Set it down for me' }).press('Enter');
  const long = page.getByLabel('Long', { exact: true });
  await long.focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await saved(page))?.beds[0]?.w).toBe(97);
  const x = (await saved(page))!.beds[0]!.x;
  await page.getByRole('button', { name: /^Bed 1/ }).press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await saved(page))?.beds[0]?.x).toBe(x + 12);
  await page.getByRole('button', { name: 'Plants', exact: true }).press('Enter');
  await page.locator('.plantling').first().press('Enter');
  await page.getByRole('button', { name: 'Put it in the best spot' }).press('Enter');
  await expect.poll(async () => (await saved(page))?.plantings[0]?.plantId).toBe('tomato');
});
