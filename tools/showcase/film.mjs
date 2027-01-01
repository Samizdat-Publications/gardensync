// Films GardenSync 9, one frame at a time, so a busy computer makes slow work and not a choppy film.
//
//   npx vite --port 5199                                   (in one terminal)
//   node tools/showcase/film.mjs [names...]                (default: everything)
//
// "Scenes" are the painted garden alone, drawn straight from the world at 2560 by 1440. "Clips" are the
// whole app being used, with the clock stopped between frames and a drawn-on pointer. Frames go to
// D:\AI\projects\gardensync\film and are deleted once cut; finished films go to showcase/ and site/media.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://localhost:5199/index.html';
const RAW = 'D:/AI/projects/gardensync/film';
const FPS = 30;
const only = process.argv.slice(2);
mkdirSync('showcase', { recursive: true });
mkdirSync('site/media', { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
const cut = (dir, out, { size, crf = 20, every = 250 }) => ffmpeg('-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-g', String(every), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-vf', `scale=${size}:flags=lanczos`, out);

// ---------------------------------------------------------------------------------------------- scenes
/** The example garden with nothing over it, and its clock in our hands. */
async function world() {
  const page = await (await browser.newContext({ viewport: { width: 2560, height: 1440 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.route('https://api.open-meteo.com/**', (r) => r.abort());
  await page.goto(`${BASE}?today=2027-02-20`);
  await page.getByRole('button', { name: 'Try it with this one' }).click();
  await page.addStyleTag({ content: '.app{display:block!important}.app>*:not(.stage),.stage>*:not(canvas){display:none!important}.stage{position:fixed!important;inset:0!important}' });
  await page.waitForTimeout(6000);
  await page.evaluate(() => {
    const w = window.stage.world;
    cancelAnimationFrame(w.raf);
    w.start = () => {};
    w.pace.note = () => false;
    window.stage.room = () => {};
    w.view.inset = { left: 0, right: 0, top: 0, bottom: 0 };
    const raf = window.requestAnimationFrame.bind(window);
    window.__still = new Promise((ok) => raf(() => { cancelAnimationFrame(w.raf); ok(); }));
    w.resize(2560, 1440);
    w.renderer.setPixelRatio(1);
    w.renderer.setSize(2560, 1440, false);
    w.renderer.shadowMap.autoUpdate = true;
  });
  const day = (m, d) => page.evaluate(([m, d]) => Math.round(Date.UTC(2027, m - 1, d) / 864e5 - Date.UTC(1970, 0, 1) / 864e5), [m, d]);
  const offset = await page.evaluate(() => { const s = window.store; return s.highSummer.value - Math.round(Date.UTC(2027, 6, 24) / 864e5); });
  return { page, day: async (m, d) => (await day(m, d)) + offset };
}
/** Draw `n` frames. pose(t) gives the camera, the day and the hour for t from 0 to 1. */
async function roll(w, dir, from, n, pose, settle = 40) {
  for (let i = -settle; i < n; i++) {
    const p = pose(Math.max(0, i) / (n - 1));
    const data = await w.page.evaluate(([p, keep]) => {
      const { world } = window.stage, s = window.store;
      if (s.day.value !== Math.round(p.day)) s.day.value = Math.round(p.day);
      if (p.hour !== undefined) { world.hour = p.hour; world.hourNow = p.hour; world.light(); }
      world.view.now = { ...p.view }; world.view.want = { ...p.view }; world.view.apply();
      world.frame(1 / 30);
      return keep ? world.renderer.domElement.toDataURL('image/jpeg', 0.95).slice(23) : null;
    }, [p, i >= 0]);
    if (data) writeFileSync(`${dir}/${String(from + i).padStart(4, '0')}.jpg`, Buffer.from(data, 'base64'));
    else await w.page.waitForTimeout(25);
  }
  return from + n;
}
const fresh = (name) => { const d = `${RAW}/${name}`; rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); return d; };

const SCENES = {
  /** Landing page: one whole year from the grass, ending where it began. */
  async year() {
    const w = await world(), dir = fresh('year');
    // Room for sky, and for the words that stand in it.
    await w.page.evaluate(() => { window.stage.world.view.inset.top = 460; });
    const jul = await w.day(7, 24), dec = await w.day(12, 20), jan = await w.day(1, 12);
    const view = (t) => ({ x: 0.5, z: -1, dist: 27, yaw: 0.12 * Math.sin(t * 2 * Math.PI), pitch: 0.1 });
    let n = 0;
    const first = 165, second = 165;
    n = await roll(w, dir, n, first, (t) => ({ view: view(t / 2), day: mix(jul, dec, t) }));
    n = await roll(w, dir, n, second, (t) => ({ view: view(0.5 + t / 2), day: mix(jan, jul, t) }), 0);
    // A whole picture every few frames, so the ruler on the page can pull the film to any day.
    cut(dir, 'site/media/year.mp4', { size: '1920:1080', crf: 25, every: 10 });
    cut(dir, 'site/media/year-small.mp4', { size: '1280:720', crf: 28, every: 10 });
    ffmpeg('-i', `${dir}/0000.jpg`, '-vf', 'scale=1920:-1', '-q:v', '3', 'site/media/year.jpg');
    await w.page.context().close();
  },
  /** The hub's film: three scenes of four seconds, hard cuts, no words. */
  async film() {
    const w = await world(), dir = fresh('film');
    const jul = await w.day(7, 24), dec = await w.day(12, 24), apr = await w.day(4, 20);
    let n = 0;
    await w.page.evaluate(() => { window.stage.world.view.inset.top = 260; });
    n = await roll(w, dir, n, 120, (t) => ({ view: { x: 0.6, z: -1, dist: mix(24, 22, t), yaw: mix(-0.07, 0.07, ease(t)), pitch: 0.1 }, day: mix(jul, dec, ease(Math.max(0, (t - 0.12) / 0.8))) }));
    await w.page.evaluate(() => { window.stage.world.view.inset.top = 0; });
    n = await roll(w, dir, n, 120, (t) => ({ view: { x: mix(-4.5, 1.5, t), z: 1, dist: 13, yaw: mix(-0.25, 0.1, t), pitch: 0.1 }, day: jul }));
    n = await roll(w, dir, n, 120, (t) => ({ view: { x: 0, z: -4, dist: mix(25, 20, ease(t)), yaw: mix(0.35, 0.05, t), pitch: 0.34 }, day: mix(apr, jul, ease(t)) }));
    // 20, not 18: the grass is fine-grained, and the file has to stay under 50 MB.
    cut(dir, 'showcase/film.mp4', { size: '2560:1440', crf: 20 });
    ffmpeg('-i', `${dir}/0000.jpg`, '-q:v', '2', 'showcase/poster.jpg');
    await w.page.context().close();
  },
};

// ----------------------------------------------------------------------------------------------- clips
const POINTER = `<svg width="30" height="36" viewBox="0 0 20 24" style="position:absolute;left:-3px;top:-2px;filter:drop-shadow(0 2px 3px #0006)"><path d="M2 1v18l5-4.6 3.2 7.4 3.4-1.5-3.2-7.2H17z" fill="#fff" stroke="#17332d" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
async function clip(name, today, script, { example = true, poster } = {}) {
  const dir = fresh(name);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => console.log('ERR', name, e.message));
  await page.route('https://api.open-meteo.com/**', (r) => r.abort());
  await page.clock.install({ time: new Date(`${today}T10:00:00`) });
  await page.goto(`${BASE}?today=${today}`);
  await page.getByRole('button', { name: example ? 'Try it with this one' : 'Build my garden' }).click();
  await page.waitForTimeout(7000);
  await page.clock.pauseAt(new Date(Date.parse(`${today}T10:00:00`) + 600_000));
  if (example) await page.evaluate(() => { window.store.day.value = window.store.highSummer.value; });
  let n = 0, at = { x: 760, y: 420 }, on = false;
  await page.evaluate((svg) => { const d = document.createElement('div'); d.id = 'hand'; d.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;left:0;top:0'; d.innerHTML = svg; document.documentElement.append(d); }, POINTER);
  const put = async (p) => { at = p; await page.evaluate(([x, y]) => { document.getElementById('hand').style.transform = `translate(${x}px,${y}px)`; }, [p.x, p.y]); await page.mouse.move(p.x, p.y); };
  await put(at);
  const frame = async () => {
    await page.clock.runFor(1000 / FPS);
    await page.evaluate((ms) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime ?? 0) + ms; const end = a.effect?.getComputedTiming().endTime; if (typeof end === 'number' && a.currentTime >= end) a.finish(); } }, 1000 / FPS);
    if (on) await page.screenshot({ path: `${dir}/${String(n++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
  };
  const nearer = (k, dx = 0) => page.evaluate(([k, dx]) => { const w = window.stage.world; w.view.want.dist *= k; w.view.want.x += dx; w.poke(); }, [k, dx]);
  const hold = async (s) => { for (let i = 0; i < Math.round(s * FPS); i++) await frame(); };
  const go = async (to, s = 0.8) => { const a = { ...at }, k = Math.round(s * FPS); for (let i = 1; i <= k; i++) { const t = ease(i / k); await put({ x: mix(a.x, to.x, t), y: mix(a.y, to.y, t) }); await frame(); } };
  const mid = async (l) => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const spot = (x, y, h = 0) => page.evaluate(([x, y, h]) => { const s = window.stage, p = s.world.view.project(x / 12, h / 12, y / 12), r = s.canvas.getBoundingClientRect(); return { x: p.x + r.left, y: p.y + r.top }; }, [x, y, h]);
  const press = async (l, s) => { await go(await mid(l), s); await hold(0.15); await page.mouse.down(); await frame(); await page.mouse.up(); await frame(); };
  const shelf = (t) => page.locator('.bed-item, .plantling').filter({ has: page.getByText(t, { exact: true }) }).first();
  const start = () => { on = true; };
  try { await script({ page, hold, go, mid, spot, press, shelf, start, put, nearer }); } catch (e) { console.log(name, 'stopped:', e.message.split('\n')[0]); await page.screenshot({ path: `${RAW}/${name}-stopped.png` }); }
  cut(dir, `site/media/${name}.mp4`, { size: '1600:900', crf: 23 });
  const pick = poster === undefined ? n - 1 : Math.min(n - 1, Math.round(poster * FPS));
  ffmpeg('-i', `${dir}/${String(pick).padStart(4, '0')}.jpg`, '-vf', 'scale=1600:-1', '-q:v', '3', `site/media/${name}.jpg`);
  console.log(name, (n / FPS).toFixed(1), 's');
  await page.context().close();
}

const CLIPS = {
  /** January: the bed you own, to the inch, and a tank beside it. */
  build: () => clip('build', '2027-01-20', async ({ page, hold, go, mid, spot, press, shelf, start, put }) => {
    await put({ x: 560, y: 470 }); start(); await hold(0.5);
    await go(await mid(shelf('Wood raised bed')), 0.7); await page.mouse.down(); await hold(0.1);
    await go(await spot(-20, -10), 1.1); await hold(0.3); await page.mouse.up(); await hold(1);
    const grip = page.getByRole('button', { name: 'Resize length' }).first();
    const g = await mid(grip); await go(g, 0.6); await page.mouse.down(); await go({ x: g.x + 74, y: g.y }, 1.2); await hold(0.5); await page.mouse.up(); await hold(0.6);
    await press(page.getByRole('button', { name: 'Beds', exact: true }), 0.7); await hold(0.2);
    await press(page.getByRole('button', { name: 'Metal', exact: true }).or(page.getByRole('tab', { name: 'Metal' })).first(), 0.5); await hold(0.9);
    await go(await mid(shelf('Oval stock tank')), 0.5); await page.mouse.down(); await hold(0.1);
    await go(await spot(64, 46), 1); await hold(0.3); await page.mouse.up(); await hold(1.6);
  }, { example: false }),
  /** May: a pepper behind the tomatoes is told why not, and hops. */
  refuse: () => clip('refuse', '2027-05-20', async ({ page, hold, go, mid, spot, shelf, start, put }) => {
    const plant = async (what, x, y) => { await go(await mid(shelf(what)), 0.2); await page.mouse.down(); await go(await spot(x, y, 10), 0.3); await page.mouse.up(); await hold(0.7); };
    await plant('Wood raised bed', 0, 0); await hold(1.6);
    await page.getByRole('button', { name: 'Plants', exact: true }).click(); await hold(1.2);
    const bed = await page.evaluate(() => { const b = window.store.garden.value.beds[0]; return { x: b.x, y: b.y }; });
    for (const x of [-34, -8, 18]) await plant('Tomato', bed.x + x, bed.y + 10);
    await page.keyboard.press('Escape'); await hold(1.5);
    await put({ x: 470, y: 560 }); start(); await hold(0.5);
    await go(await mid(shelf('Sweet pepper')), 0.7); await page.mouse.down(); await hold(0.1);
    await go(await spot(bed.x - 8, bed.y - 14, 10), 1.6); await hold(1.3); await page.mouse.up(); await hold(3);
  }, { example: false }),
  /** April: the job at hand is ticked, and the ruler runs the garden into summer. */
  jobs: () => clip('jobs', '2027-04-10', async ({ page, hold, go, mid, press, start, put, nearer }) => {
    await nearer(0.74, -2.5);
    await put({ x: 560, y: 300 }); await page.getByRole('button', { name: 'My year', exact: true }).click(); await hold(1.5); start(); await hold(1.6);
    await press(page.getByRole('button', { name: 'Done', exact: true }).first(), 0.8); await hold(1.6);
    const b = await page.locator('.stick, .ruler').first().boundingBox();
    const day = await page.evaluate(() => window.store.day.value - window.store.highSummer.value);
    const box = await page.locator('canvas').first().boundingBox(); void box; void day;
    await go({ x: b.x + b.width * 0.445, y: b.y + b.height * 0.62 }, 0.7); await page.mouse.down(); await go({ x: b.x + b.width * 0.7, y: b.y + b.height * 0.62 }, 3.4); await page.mouse.up(); await hold(1.2);
  }),
  /** June: hours of sun on every bed, and the shadows that make them. */
  sun: () => clip('sun', '2027-05-20', async ({ page, hold, press, start, put, nearer }) => {
    await nearer(0.74, -2.5); await hold(1.2); await put({ x: 760, y: 560 }); start(); await hold(0.4);
    await press(page.getByRole('button', { name: 'Show where the sun falls' }), 0.8); await hold(1.2);
    await press(page.getByRole('button', { name: 'Watch the day' }), 0.8); await hold(6);
  }),
  /** July: who helps the squash, and the flower that would help most. */
  friends: () => clip('friends', '2027-05-20', async ({ page, hold, go, press, start, put }) => {
    await put({ x: 900, y: 620 }); start(); await hold(0.4);
    const z = await page.evaluate(() => { const s = window.store, g = s.garden.value, p = g.plantings.find((q) => q.plantId === 'zucchini'), b = s.site.value.beds.get(p.bedId); return { x: b.x + p.x, y: b.y + p.y }; });
    const at = await page.evaluate(({ x, y }) => { const s = window.stage, p = s.world.view.project(x / 12, 2, y / 12), r = s.canvas.getBoundingClientRect(); return { x: p.x + r.left, y: p.y + r.top }; }, z);
    await go(at, 0.8); await page.mouse.down(); await hold(0.05); await page.mouse.up(); await hold(3);
    await press(page.getByRole('button', { name: 'Close', exact: true }).first(), 0.7); await hold(0.2);
    await press(page.getByRole('tab', { name: 'Flowers' }), 0.9); await hold(1.2);
    await go({ x: 250, y: 560 }, 0.4);
    for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, 12); await hold(0.04); }
    await hold(0.5); await press(page.locator('.helpers .do').first(), 0.6); await hold(3);
  }),
};
for (const [name, run] of Object.entries({ ...SCENES, ...CLIPS })) if (!only.length || only.includes(name)) { const t = Date.now(); await run(); console.log('done', name, Math.round((Date.now() - t) / 1000), 's'); }
await browser.close();
