// A browser that stays open between commands, for play testing by hand.
//   node tools/hand.mjs open PORT WxH URL [touch]      start it (leave running in the background)
//   node tools/hand.mjs do PORT "CMD; CMD; ..."        drive it
// Commands: click X Y | tap X Y | drag X1 Y1 X2 Y2 | hold X1 Y1 X2 Y2 (press, move, do not let go) | up |
//   move X Y | wheel X Y DY | type TEXT | key NAME | wait MS | shot PATH | read (all visible words) | reload | focus (what has the keyboard)
// Only this user's own commands are obeyed: `open` writes a secret that `do` has to send back, so a web
// page that posts to the port gets nowhere. Pictures can only be written under OUT.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
const [mode, port, ...rest] = process.argv.slice(2);
if (!/^\d{2,5}$/.test(port ?? '')) throw new Error('give a port number');
const OUT = resolve(process.env.HAND_OUT ?? 'D:/AI/projects/gardensync');
const keyFile = join(tmpdir(), `gardensync-hand-${port}.key`);
function outPath(p) {
  const f = resolve(p);
  if (!f.startsWith(OUT + sep) || !/\.png$/i.test(f)) throw new Error(`pictures go under ${OUT} as .png`);
  return f;
}
if (mode === 'open') {
  const [size, url, touch] = rest;
  const [width, height] = size.split('x').map(Number);
  const b = await chromium.launch({ args: [`--remote-debugging-port=${port}`, '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: !!touch, isMobile: !!touch, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 400)); });
  await page.goto(url);
  const { createServer } = await import('node:http');
  const key = randomBytes(24).toString('hex');
  rmSync(keyFile, { force: true });
  writeFileSync(keyFile, key, { mode: 0o600, flag: 'wx' });
  createServer((q, r) => {
    if (q.method !== 'POST' || q.headers['x-hand-key'] !== key || q.headers.origin || q.headers.host !== `127.0.0.1:${+port + 1000}`) { r.writeHead(403); r.end('no'); return; }
    let s = '';
    q.on('data', (d) => { s += d; });
    q.on('end', async () => { const out = []; try { for (const c of s.split(';').map((x) => x.trim()).filter(Boolean)) out.push(await run(page, c, !!touch)); } catch (e) { out.push(`FAILED ${e.message.split('\n')[0]}`); } r.end(out.filter(Boolean).join('\n')); });
  }).listen(+port + 1000, '127.0.0.1');
  console.log('ready');
} else {
  const r = await fetch(`http://127.0.0.1:${+port + 1000}/`, { method: 'POST', body: rest.join(' '), headers: { 'x-hand-key': existsSync(keyFile) ? readFileSync(keyFile, 'utf8') : '' } });
  console.log(await r.text() || 'ok');
}
async function slide(page, x1, y1, x2, y2) {
  const k = Math.max(8, Math.round(Math.hypot(x2 - x1, y2 - y1) / 24));
  for (let i = 1; i <= k; i++) { await page.mouse.move(x1 + ((x2 - x1) * i) / k, y1 + ((y2 - y1) * i) / k); await page.waitForTimeout(16); }
}
async function finger(page, x1, y1, x2, y2, lift = true) {
  const c = await page.context().newCDPSession(page);
  const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await t('touchStart', x1, y1);
  const k = Math.max(8, Math.round(Math.hypot(x2 - x1, y2 - y1) / 18));
  for (let i = 1; i <= k; i++) { await t('touchMove', x1 + ((x2 - x1) * i) / k, y1 + ((y2 - y1) * i) / k); await page.waitForTimeout(16); }
  await page.waitForTimeout(250);
  if (lift) await t('touchEnd');
}
async function run(page, cmd, touch) {
  const [op, ...a] = cmd.split(/\s+/);
  const n = a.map(Number);
  if (op === 'click') { if (touch) await page.touchscreen.tap(n[0], n[1]); else await page.mouse.click(n[0], n[1]); await page.waitForTimeout(350); } else if (op === 'tap') { await page.touchscreen.tap(n[0], n[1]); await page.waitForTimeout(350); } else if (op === 'drag') {
    if (touch) await finger(page, ...n); else { await page.mouse.move(n[0], n[1]); await page.mouse.down(); await slide(page, ...n); await page.waitForTimeout(250); await page.mouse.up(); }
    await page.waitForTimeout(350);
  } else if (op === 'hold') { if (touch) await finger(page, ...n, false); else { await page.mouse.move(n[0], n[1]); await page.mouse.down(); await slide(page, ...n); } await page.waitForTimeout(400); } else if (op === 'up') { await page.mouse.up(); } else if (op === 'move') { await page.mouse.move(n[0], n[1], { steps: 8 }); await page.waitForTimeout(250); } else if (op === 'wheel') { await page.mouse.move(n[0], n[1]); await page.mouse.wheel(0, n[2]); await page.waitForTimeout(300); } else if (op === 'type') await page.keyboard.type(cmd.slice(5)); else if (op === 'key') { await page.keyboard.press(a[0]); await page.waitForTimeout(200); } else if (op === 'wait') await page.waitForTimeout(n[0]); else if (op === 'shot') { await page.screenshot({ path: outPath(a.join(' ')) }); return `shot ${a.join(' ')}`; } else if (op === 'read') return page.evaluate(() => document.body.innerText); else if (op === 'reload') { await page.reload(); await page.waitForTimeout(2500); } else if (op === 'focus') return page.evaluate(() => { const e = document.activeElement; return e ? `${e.tagName} ${e.getAttribute('aria-label') ?? e.textContent?.slice(0, 60)}` : 'nothing'; }); else return `unknown: ${op}`;
  return '';
}
