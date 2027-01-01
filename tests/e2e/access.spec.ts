import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { example, quietNet, visit } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const clean = async (page: Page, where: string) => {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`)).toEqual([]);
};

test('every screen passes the accessibility rules', async ({ page }) => {
  await quietNet(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, '/?today=2027-02-20');
  await expect(page.getByRole('button', { name: 'Build my garden' })).toBeVisible();
  await clean(page, 'opening');
  await example(page);
  await clean(page, 'plants');
  await page.getByRole('tab', { name: 'Flowers' }).click();
  await expect(page.locator('.helpers')).toBeVisible({ timeout: 15_000 });
  await clean(page, 'flowers');
  await page.getByRole('button', { name: 'Beds', exact: true }).click();
  await clean(page, 'beds');
  await page.locator('.mine button').first().click();
  await clean(page, 'bed card');
  await page.locator('.tag .plantling').first().click();
  await clean(page, 'plant card');
  await page.getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('button', { name: 'My year' }).click();
  for (const t of ['Jobs', 'Water', 'Shopping', 'Harvest']) { await page.getByRole('tab', { name: t }).click(); await clean(page, t); }
  await page.getByRole('button', { name: 'Settings: town, compass, backup' }).click();
  await clean(page, 'settings');
});
