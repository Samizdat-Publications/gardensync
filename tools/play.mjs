// Play the app with a script: node tools/play.mjs SCRIPT.mjs [WxH] [query] [touch]
// It plays the dev server, or whatever address BASE names (the preview, say).
// The script exports default async ({ page, shot, wait, at }) => {}. Pictures go to D:\AI\projects\gardensync\shots\.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const [file, size = '1600x900', query = '', touch] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width, height }, hasTouch: !!touch, isMobile: !!touch, deviceScaleFactor: touch ? 2 : 1 });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message, e.stack?.split('\n').slice(1, 4).join(' | ')));
await page.goto(`${process.env.BASE ?? 'http://localhost:5199/index.html'}${query}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => 'stage' in window, undefined, { timeout: 60_000 });
await page.waitForTimeout(1200);
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => { await page.screenshot({ path: `D:/AI/projects/gardensync/shots/${name}.png` }); console.log('shot', name); };
/** Screen point of a place in the garden: inches, and height in inches. */
const at = (x, y, h = 0) => page.evaluate(([x, y, h]) => { const s = window.stage; const p = s.world.view.project(x / 12, h / 12, y / 12); const r = s.canvas.getBoundingClientRect(); return { x: p.x + r.left, y: p.y + r.top }; }, [x, y, h]);
const drag = async (from, to, steps = 14) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); for (let i = 1; i <= steps; i++) { await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps); await wait(16); } await wait(250); };
const middle = async (sel) => { const r = await page.locator(sel).first().boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
try { await (await import(pathToFileURL(resolve(file)))).default({ page, shot, wait, at, drag, middle }); } catch (e) { console.log('SCRIPT', e.message); await shot('failed'); }
await b.close();
