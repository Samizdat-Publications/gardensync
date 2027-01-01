// Hands for the tests: where things are on the glass, and how to carry them there.
import { expect, type Page } from '@playwright/test';
import type { Garden } from '../../src/garden/model';

export const SUMMER = '2027-02-20';
type Win = Window & { stage: { world: { view: { project(x: number, y: number, z: number): { x: number; y: number }; now: object; want: object } } } };

/** Collects anything the page complains about. */
export function listen(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
/** The live forecast is the only thing the app asks for by itself; the tests answer it. */
export async function quietNet(page: Page): Promise<void> {
  await page.route('https://api.open-meteo.com/**', (r) => r.abort());
}
/** Open a page. A page can stand in line for the graphics card when many are open (see playwright.config.ts), so one that stalls is opened again. */
export async function visit(page: Page, url: string): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await page.goto(url, { timeout: 15_000, waitUntil: 'domcontentloaded' });
      await page.locator('#app > :not(.wait)').first().waitFor({ timeout: 15_000 });
      return;
    } catch (e) { if (i === 2) throw e; await page.waitForTimeout(500); }
  }
}
export async function start(page: Page, today = SUMMER): Promise<void> {
  await quietNet(page);
  await visit(page, `/?today=${today}`);
  await canDraw(page);
  await page.getByRole('button', { name: 'Build my garden' }).click();
  await expect(page.getByRole('heading', { name: 'Build your garden the way it really is' })).toBeVisible();
}
/** Say so at once when this machine's browser has no WebGL, instead of waiting for buttons that can never come. */
async function canDraw(page: Page): Promise<void> {
  await page.locator('.broken, .app canvas').first().waitFor();
  if (await page.locator('.broken').count()) throw new Error('This browser has no WebGL here, so the app showed its "cannot draw the garden" page.');
}
export async function example(page: Page, today = SUMMER): Promise<void> {
  await quietNet(page);
  await visit(page, `/?today=${today}`);
  await page.getByRole('button', { name: 'Try it with this one' }).click();
  await expect(page.getByPlaceholder('Find a plant')).toBeVisible();
  await settle(page);
}
/** Wait until the camera has stopped. */
export async function settle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => { const v = (window as unknown as Win).stage.world.view; return JSON.stringify(v.now) === JSON.stringify(v.want); }), { timeout: 15_000 }).toBe(true);
}
/** Screen point for a spot in the garden, in inches from the middle. */
export async function spot(page: Page, x: number, y: number, h = 0): Promise<{ x: number; y: number }> {
  await settle(page);
  return page.evaluate(([gx, gy, gh]) => {
    const p = (window as unknown as Win).stage.world.view.project(gx! / 12, gh! / 12, gy! / 12);
    const r = document.querySelector('canvas')!.getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  }, [x, y, h]);
}
export async function carry(page: Page, name: string, to: { x: number; y: number }): Promise<void> {
  const item = page.locator('.bed-item, .plantling').filter({ has: page.getByText(name, { exact: true }) }).first();
  await item.scrollIntoViewIfNeeded();
  const b = (await item.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.move(to.x + 1, to.y, { steps: 2 });
}
/** What is saved in the browser. */
export async function saved(page: Page): Promise<Garden | null> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('gardensync.9') ?? 'null') as never);
}
