// Puts the landing page together in site-dist: the page, the plants and beds painted for the app, and the
// headers Cloudflare needs.   node tools/showcase/site.mjs
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const OUT = 'site-dist', ART = 'public/art';
rmSync(OUT, { recursive: true, force: true });
cpSync('site', OUT, { recursive: true });
mkdirSync(`${OUT}/art`, { recursive: true });
const take = (dir, list) => { mkdirSync(`${OUT}/art/${dir}`, { recursive: true }); for (const f of list) cpSync(`${ART}/${dir}/${f}.webp`, `${OUT}/art/${dir}/${f}.webp`); };

const body = JSON.parse(readFileSync('src/domain/plants/body.json', 'utf8'));
const names = Object.fromEntries(readdirSync('src/domain/plants/library').map((f) => JSON.parse(readFileSync(`src/domain/plants/library/${f}`, 'utf8'))).map((p) => [p.id, p.name]));
const tall = (n) => (n < 24 ? `${n} in` : n % 12 ? `${Math.floor(n / 12)} ft ${n % 12}` : `${n / 12} ft`);
const plants = Object.entries(body).sort((a, b) => a[1].heightIn - b[1].heightIn || a[0].localeCompare(b[0]));
take('shelf', plants.map(([id]) => id));
const line = plants.map(([id, b]) => `<li style="--h:${b.heightIn}"><img src="art/shelf/${id}.webp" alt="" loading="lazy" decoding="async"><span>${names[id]}<em>${tall(b.heightIn)}</em></span></li>`).join('\n      ');

const BEDS = [['wood-bed', 'Wood raised bed'], ['stock-tank', 'Oval stock tank'], ['barrel', 'Half barrel'], ['l-bed', 'L-shaped bed'], ['bucket', 'Bucket'], ['metal-bed', 'Corrugated metal bed'], ['hex-bed', 'Six-sided bed'], ['clay-pot', 'Clay pot'], ['table-bed', 'Bed on legs'], ['grow-bag', 'Grow bag'], ['keyhole-bed', 'Keyhole bed'], ['window-box', 'Window box']];
take('beds', BEDS.map(([id]) => id));
take('things', ['watering-can', 'trug', 'harvest-basket', 'seed-packet', 'scarecrow', 'gloves']);
take('tex', ['cedar']);
cpSync('public/icons/icon-192.png', `${OUT}/art/icon.png`);
cpSync('public/icons/icon.svg', `${OUT}/art/icon.svg`);
cpSync('public/icons/crest.png', `${OUT}/art/crest.png`);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const months = MONTHS.map((m, i) => `<i aria-hidden="true" style="flex:${DAYS[i]}"${i < 4 || i > 9 ? ' class="cold"' : ''}>${m[0]}<span>${m.slice(1, 3)}</span></i>`).join('');
let html = readFileSync(`${OUT}/index.html`, 'utf8');
for (const [mark, text] of [['plants', line], ['beds', BEDS.map(([id, n]) => `<li><img src="art/beds/${id}.webp" alt="${n}" loading="lazy"></li>`).join('\n    ')], ['months', months]]) {
  if (!html.includes(`<!-- ${mark} -->`)) throw new Error(`the page has no place for ${mark}`);
  html = html.replace(`<!-- ${mark} -->`, text);
}
if (/\u2014|&mdash;/.test(html)) throw new Error('an em dash got into the page');
writeFileSync(`${OUT}/index.html`, html);
execFileSync('node', ['C:/Users/stewa/Documents/Claude/Github Hub/kit/tools/finish-site.mjs', OUT, '--root', '.'], { stdio: 'inherit' });
