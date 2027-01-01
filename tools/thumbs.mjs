// Pictures of every bed and yard thing for the shelf, rendered by the garden itself: node tools/thumbs.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const out = 'D:/AI/projects/gardensync/shots/thumbs';
await mkdir(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 480, height: 360 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.goto('http://localhost:5199/thumb.html');
await p.waitForTimeout(1500);
const ids = await p.evaluate('ids');
for (const id of ids) {
  await p.evaluate(`show('${id}')`);
  await p.waitForTimeout(id === 'prop-tree' ? 2500 : 500);
  await p.screenshot({ path: `${out}/${id}.png`, omitBackground: true });
}
console.log(ids.length, 'pictures');
await b.close();
