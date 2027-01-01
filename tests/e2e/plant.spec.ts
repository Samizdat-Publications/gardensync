import { expect, test } from '@playwright/test';
import { carry, example, listen, saved, spot, start } from './helpers';

test.skip(({ isMobile }) => isMobile, 'phones have their own tests');

test('a tomato goes in, a second one too close is moved with the reason said, and can be forced', async ({ page }) => {
  const errors = listen(page);
  await start(page);
  await carry(page, 'Wood raised bed', await spot(page, 0, 0));
  await page.mouse.up();
  await page.getByRole('button', { name: 'Plants', exact: true }).click();
  await carry(page, 'Tomato', await spot(page, 0, 0, 10));
  await expect(page.locator('.hand-note')).toContainText(/Good here|hours of sun/);
  await page.mouse.up();
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(1);

  await carry(page, 'Tomato', await spot(page, 10, 2, 10));
  await expect(page.locator('.hand-note')).toContainText('inches apart');
  await page.mouse.up();
  await expect(page.locator('.toast')).toContainText('I moved it');
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(2);
  const [a, b] = (await saved(page))!.plantings;
  expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(19);

  await page.getByRole('button', { name: 'Plant it where I pointed' }).click();
  await expect.poll(async () => (await saved(page))?.plantings.at(-1)?.forced).toBe(true);
  // Forcing it replaces the one that was moved: still two tomatoes, and one undo takes the second away.
  expect((await saved(page))?.plantings.length).toBe(2);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(1);
  expect(errors.filter((e) => !/ERR_FAILED|open-meteo/.test(e))).toEqual([]);
});

test('the flower shelf says what would help this garden and plants it', async ({ page }) => {
  await example(page);
  await page.getByRole('tab', { name: 'Flowers' }).click();
  await expect(page.getByRole('heading', { name: 'What would help your garden most' })).toBeVisible({ timeout: 15_000 });
  const before = (await saved(page))?.plantings.length ?? 0;
  await page.locator('.helpers .do').first().click();
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(before + 1);
});

test('"Plan this one for me" fills an empty bed with things that get along', async ({ page }) => {
  await start(page);
  await carry(page, 'Wood raised bed', await spot(page, 0, 0));
  await page.mouse.up();
  await page.locator('.moods button').first().click();
  await expect.poll(async () => (await saved(page))?.plantings.length ?? 0, { timeout: 20_000 }).toBeGreaterThan(3);
});

test('broccoli let go on top of the spring peas is planted after them', async ({ page }) => {
  await start(page);
  await carry(page, 'Wood raised bed', await spot(page, 0, 0));
  await page.mouse.up();
  await page.getByRole('button', { name: 'Plants', exact: true }).click();
  await carry(page, 'Pea', await spot(page, -20, 0, 10));
  await page.mouse.up();
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(1);
  const pea = (await saved(page))!.plantings[0]!;
  await page.getByPlaceholder('Find a plant').fill('broccoli');
  await carry(page, 'Broccoli', await spot(page, pea.x, pea.y, 10));
  await expect(page.locator('.hand-note')).toContainText('goes in after them');
  await page.mouse.up();
  await expect(page.locator('.toast')).toContainText('so this goes in after them');
  await expect.poll(async () => (await saved(page))?.plantings.at(-1)?.anchor).toMatchObject({ kind: 'auto', window: 'fall' });
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await saved(page))?.plantings.length).toBe(1);
});

test('a plant goes in the ground without a mouse', async ({ page }) => {
  await example(page, '2027-04-20');
  await page.getByRole('button', { name: 'Plants', exact: true }).click();
  const count = async () => (await saved(page))?.plantings.filter((p) => p.plantId === 'basil').length ?? 0;
  const before = await count();
  await page.getByRole('tab', { name: 'Herbs' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.plantling', { hasText: 'Basil' }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Put it in the best spot' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(count).toBe(before + 1);
  await expect(page.locator('.tag')).toContainText('Basil');
});
