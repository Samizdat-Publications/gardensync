// Photograph a page on this PC's graphics card: node tools/look.mjs OUT.png "lab.html?day=7-25" [WxH] [wait ms] [js to run first]
import { chromium } from 'playwright';
const [out, path, size = '1600x900', wait = '2500', js] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width, height } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message, e.stack?.split('\n')[1]));
await p.goto(`http://localhost:5199/${path}`);
await p.waitForTimeout(+wait);
if (js) { console.log(JSON.stringify(await p.evaluate(js))); await p.waitForTimeout(900); }
await p.screenshot({ path: out });
await b.close();
