// The page for the fridge: a flat plan of the garden drawn to scale, then the year's jobs to tick off
// with a pencil. Pure: garden in, one complete HTML document out. Black ink on white, thin lines and
// no fills, so a cheap printer manages it. It fits both US Letter and A4.
import { partsFromDay, type DayNum } from '../domain/dates';
import type { Bed, Prop } from '../garden/model';
import { outline, toGarden, type Pt } from '../garden/shapes';
import type { Planted, Site } from '../garden/site';
import type { Job } from '../science/plan';
import { cap, dayShort, ftIn, monthWords, plural } from '../science/words';

export interface FridgeOptions {
  /** Paper to ask the printer for. Left out, the printer's own paper is used: both fit. */
  paper?: 'letter' | 'a4';
  /** Print the first step under each job. */
  steps?: boolean;
  /** A date to print in the corner, such as "May 3, 2027". */
  printed?: string;
  /** URL of the GardenSync crest to stamp in the header. */
  crest?: string;
}

/** Everything on the page goes through this, whoever wrote it. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
// eslint-disable-next-line no-control-regex
const clean = (s: string) => esc(s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim());
const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** Drawing units are points. Letter and A4 share a box 7.2 by 9.9 inches inside half inch margins. */
const WIDE = 518;
/** Rough width of a line of Libre Franklin. */
const textWidth = (s: string, size: number) => s.length * size * 0.54;

interface Box { x0: number; y0: number; x1: number; y1: number }
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const boxOf = (pts: readonly Pt[]): Box => ({ x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) });

export function bedSize(b: Bed): string {
  const tall = b.h > 2 ? `, ${ftIn(Math.round(b.h))} tall` : '';
  if (b.shape === 'round' || b.shape === 'keyhole') return `${ftIn(b.w)} across${tall}`;
  return `${ftIn(Math.min(b.w, b.l))} by ${ftIn(Math.max(b.w, b.l))}${tall}`;
}
/** Inside the garden these are the names people use, short enough to sit in a circle. */
const SHORT: Record<string, string> = {
  pepper: 'Pepper', 'chili-pepper': 'Chili', marigold: 'Marigold', 'sweet-alyssum': 'Alyssum', cilantro: 'Cilantro', collards: 'Collards', 'brussels-sprouts': 'Sprouts', 'swiss-chard': 'Chard', 'winter-squash': 'Squash', 'sweet-potato': 'Sweet potato', 'sweet-corn': 'Corn',
};

interface Row { id: string; n: number; name: string; single: string; count: number; apart: number; /** Some patch of it holds more than one plant, so spacing means something. */ close: boolean; from: DayNum; list: Planted[] }
function cropRows(site: Site): Row[] {
  const rows = new Map<string, Row>();
  for (const p of [...site.planted.values()].sort((a, b) => a.crop.plant.name.localeCompare(b.crop.plant.name))) {
    if (!p.at.length) continue;
    const r = rows.get(p.crop.id) ?? { id: p.crop.id, n: rows.size + 1, name: plural(p.crop.plant.name), single: cap(p.crop.plant.name.toLowerCase()).replace(/^./, (c) => (/^(french|swiss|brussels)/i.test(p.crop.plant.name) ? c : c.toLowerCase())), count: 0, apart: p.spacing, close: false, from: p.life.in, list: [] };
    r.count += p.at.length;
    r.close ||= p.at.length > 1;
    r.from = Math.min(r.from, p.life.in);
    r.list.push(p);
    rows.set(p.crop.id, r);
  }
  return [...rows.values()];
}

function propOutline(p: Prop): Pt[] {
  const x = p.w / 2, y = p.l / 2;
  return ([[-x, -y], [x, -y], [x, y], [-x, y]] as Pt[]).map(([a, b]) => toGarden(p, a, b));
}
const ROUND_PROPS: Prop['what'][] = ['tree', 'barrel', 'spigot'];

interface Label { bed?: string; letter?: string; lines: { s: string; size: number; cls: string }[]; box: Box; inside: boolean }

/** The scale bar: a round number of feet, about a fifth of the page wide. */
function scaleFeet(k: number): number {
  const want = 110 / (k * 12);
  return [1, 2, 4, 5, 10, 20, 50, 100].filter((n) => n <= want * 1.25).pop() ?? 1;
}

function planSvg(site: Site, rows: Row[], tall: number): { svg: string; /** Beds with no room for their size on the plan. */ unsized: string[] } {
  const g = site.garden;
  const number = new Map(rows.map((r) => [r.id, r.n]));
  const beds = g.beds.map((b) => ({ b, pts: outline(b).map(([x, y]) => toGarden(b, x, y)) }));
  const circles = [...site.planted.values()].flatMap((p) => p.at.map(([x, y]) => ({ x, y, r: p.crop.body.spreadIn / 2 })));
  const props = g.props.map((p) => {
    const edge = ROUND_PROPS.includes(p.what) ? null : propOutline(p);
    return { p, edge, box: edge ? boxOf(edge) : { x0: p.x - p.w / 2, x1: p.x + p.w / 2, y0: p.y - p.w / 2, y1: p.y + p.w / 2 } };
  });
  const ends: Pt[] = [
    ...beds.flatMap((b) => b.pts),
    ...props.flatMap(({ box }) => [[box.x0, box.y0], [box.x1, box.y1]] as Pt[]),
    ...circles.flatMap((c) => [[c.x - c.r, c.y - c.r], [c.x + c.r, c.y + c.r]] as Pt[]),
  ];
  if (!ends.length) return { svg: '<p class="empty">No beds yet. Add one, and the plan prints here.</p>', unsized: [] };
  const all = boxOf(ends);
  // Room round the edge for names, and a strip at the bottom for the scale and the north arrow.
  const pad = 26, side = 8, strip = 44;
  const k = Math.min((WIDE - 2 * side) / (all.x1 - all.x0), (tall - 2 * pad - strip) / (all.y1 - all.y0), 3.2);
  const left = (WIDE - (all.x1 - all.x0) * k) / 2;
  const X = (x: number) => left + (x - all.x0) * k;
  const Y = (y: number) => pad + (y - all.y0) * k;
  const page = (b: Box): Box => ({ x0: X(b.x0), x1: X(b.x1), y0: Y(b.y0), y1: Y(b.y1) });
  const floor = pad * 2 + (all.y1 - all.y0) * k;
  const path = (pts: readonly Pt[]) => `${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(X(x))} ${f(Y(y))}`).join('')}Z`;
  const text = (x: number, y: number, size: number, s: string, cls: string, anchor = 'middle') => `<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" text-anchor="${anchor}" class="${cls}">${clean(s)}</text>`;

  const out: string[] = [];
  const labels: Label[] = [];
  for (const { p, edge, box } of props) {
    out.push(edge ? `<path class="prop" d="${path(edge)}"/>` : `<circle class="prop" cx="${f(X(p.x))}" cy="${f(Y(p.y))}" r="${f((p.w / 2) * k)}"/>`);
    const s = p.name || cap(p.what), b = page(box);
    labels.push({ lines: [{ s, size: 8, cls: 'small' }], box: b, inside: textWidth(s, 8) < b.x1 - b.x0 - 4 && b.y1 - b.y0 > 11 });
  }
  for (const { b, pts } of beds) {
    out.push(`<path class="bed" d="${path(pts)}"/>`);
    labels.push({ bed: `${b.name || 'Bed'}: ${bedSize(b)}`, lines: [{ s: b.name || 'Bed', size: 10, cls: 'name' }, { s: bedSize(b), size: 8, cls: 'small' }], box: page(boxOf(pts)), inside: false });
  }

  const words: string[] = [];
  const set: Box[] = [];
  const bedBox = new Map(beds.map(({ b, pts }) => [b.id, page(boxOf(pts))]));
  for (const p of site.planted.values()) {
    if (!p.at.length) continue;
    const r = (p.crop.body.spreadIn / 2) * k;
    for (const [x, y] of p.at) out.push(`<circle class="${p.at.length > 6 ? 'many' : 'plant'}" cx="${f(X(x))}" cy="${f(Y(y))}" r="${f(r)}"/>`);
    const across = boxOf(p.at);
    const name = SHORT[p.crop.id] ?? p.crop.plant.name;
    const own = bedBox.get(p.bed.id)!;
    // The name has to sit inside the plants and inside the bed, or its white edge rubs out the lines.
    const room = Math.min((across.x1 - across.x0) * k + r * 2, own.x1 - own.x0) - 8;
    const cx = X((across.x0 + across.x1) / 2), mid = Y((across.y0 + across.y1) / 2);
    const at = (s: string, z: number, y: number): Box => ({ x0: cx - textWidth(s, z) / 2 - 1, x1: cx + textWidth(s, z) / 2 + 1, y0: y - z * 0.45, y1: y + z * 0.55 });
    const free = (b: Box) => !set.some((o) => overlap(b, o) > 0);
    const num = String(number.get(p.crop.id));
    const tries: [string, number, number][] = [];
    for (const z of [10, 9, 8]) if (textWidth(name, z) <= room) tries.push([name, z, mid]);
    tries.push([num, Math.min(10, Math.max(7, r * 1.3)), mid]);
    // Two crops that take turns in one spot get theirs one under the other.
    for (const d of [11, -11, 22, -22]) tries.push([num, 10, mid + d]);
    const [s, z, y] = tries.find(([a, b, c]) => free(at(a, b, c))) ?? tries[0]!;
    set.push(at(s, z, y));
    words.push(text(cx, y + z * 0.35, z, s, 'in'));
  }

  // Names of beds and props go outside them, on whichever side has the least in the way.
  const solid = [...bedBox.values(), ...props.map(({ box }) => page(box))];
  const leaves = (s: Box) => circles.some((c) => Math.hypot(X(c.x) - Math.max(s.x0, Math.min(X(c.x), s.x1)), Y(c.y) - Math.max(s.y0, Math.min(Y(c.y), s.y1))) < c.r * k + 1);
  const unsized: string[] = [];
  let letters = 0;
  const placed: Box[] = [...set];
  // Least room to move goes first: the small pots, then the beds, then the props.
  labels.sort((a, b) => Number(!a.bed) - Number(!b.bed) || (a.box.x1 - a.box.x0) - (b.box.x1 - b.box.x0));
  for (const l of labels) {
    for (;;) {
      const w = Math.max(...l.lines.map((n) => textWidth(n.s, n.size) * (n.cls === 'name' ? 1.06 : 1)));
      const h = l.lines.reduce((s, n) => s + n.size * 1.2, 0);
      const b = l.box, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
      const box = (cx: number, y0: number): Box => ({ x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + h });
      const spots = l.inside ? [box(mx, my - h / 2)] : [box(mx, b.y0 - h - 3), box(mx, b.y1 + 3), box(b.x1 + w / 2 + 4, my - h / 2), box(b.x0 - w / 2 - 4, my - h / 2), ...[b.x0 + w / 2, b.x1 - w / 2].flatMap((x) => [box(x, b.y0 - h - 3), box(x, b.y1 + 3)])];
      // A name must never run off the paper, so slide it in from the edge.
      for (const s of spots) {
        const dx = s.x0 < 0 ? -s.x0 : s.x1 > WIDE ? WIDE - s.x1 : 0;
        s.x0 += dx; s.x1 += dx;
      }
      const cost = (s: Box, i: number) => i + (l.inside ? 0 : solid.reduce((n, o) => n + overlap(s, o), 0) * 2 + (leaves(s) ? 30 : 0)) + placed.reduce((n, o) => n + overlap(s, o), 0) * 4 + (s.y0 < 0 || s.y1 > floor ? 400 : 0);
      const best = spots.reduce((a, s, i) => (cost(s, i) < cost(a, spots.indexOf(a)) ? s : a), spots[0]!);
      // No clear spot: print the name alone, then just a letter, and give the rest under the plan.
      if (l.bed && cost(best, 0) > 60 && l.lines[0]!.s !== l.letter) {
        if (l.lines.length > 1) l.lines.pop();
        else {
          l.letter = String.fromCharCode(65 + (letters++ % 26));
          l.lines = [{ s: l.letter, size: 10, cls: 'name' }];
        }
        continue;
      }
      if (l.bed && l.lines.length === 1) unsized.push(l.letter ? `${l.letter} is ${l.bed}` : l.bed);
      placed.push(best);
      let y = best.y0;
      for (const n of l.lines) {
        words.push(text((best.x0 + best.x1) / 2, y + n.size * 0.92, n.size, n.s, n.cls));
        y += n.size * 1.2;
      }
      break;
    }
  }

  const feet = scaleFeet(k), bar = feet * 12 * k, by = floor + 24;
  const foot = `<g class="ink"><path d="M${side} ${by - 5}V${by}H${f(side + bar)}V${by - 5}M${f(side + bar / 2)} ${by - 3}V${by}"/></g>${text(side, by + 12, 8.5, `${feet} ${feet === 1 ? 'foot' : 'feet'}`, 'small', 'start')}`;
  // `north` is the bearing of the top of the plan, so the arrow leans the other way.
  const nx = WIDE - 24, ny = floor + 20;
  const north = `<g class="ink" transform="rotate(${f(-g.north)} ${nx} ${ny})"><path d="M${nx} ${ny + 14}V${ny - 12}M${nx - 4.5} ${ny - 5}L${nx} ${ny - 13}L${nx + 4.5} ${ny - 5}"/></g>${text(nx - 12, ny + 4, 9, 'North', 'small', 'end')}`;
  return { unsized, svg: `<svg viewBox="0 0 ${WIDE} ${f(floor + strip)}" role="img" aria-label="Plan of the garden, to scale">${out.join('')}${words.join('')}${foot}${north}</svg>` };
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;color:#000;background:#fff;font:10.5pt/1.35 'Libre Franklin',system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{width:7.2in;margin:0 auto}
h1,h2,h3{font-family:'Besley',Georgia,serif;font-weight:600;margin:0;line-height:1.2}
h1{font-size:21pt}
h2{font-size:17pt}
h3{font-size:13pt;margin:14pt 0 3pt;padding-bottom:2pt;border-bottom:1.2pt solid #000;break-after:avoid}
header{display:flex;justify-content:space-between;align-items:center;gap:12pt;margin-bottom:4pt}
.head-title{min-width:0}
.crest{display:block;height:54pt;width:auto;flex:none}
p{margin:2pt 0}
.plan{break-after:page}
svg{display:block;width:100%;height:auto}
svg text{fill:#000;font-family:'Libre Franklin',system-ui,sans-serif}
svg .name{font-family:'Besley',Georgia,serif;font-weight:600}
svg .in,svg .name,svg .small{paint-order:stroke;stroke:#fff;stroke-width:3pt;stroke-linejoin:round}
svg .in{font-weight:600}
.bed{fill:none;stroke:#000;stroke-width:1.6}
.plant{fill:none;stroke:#333;stroke-width:.7}
.many{fill:none;stroke:#999;stroke-width:.4}
.prop{fill:none;stroke:#333;stroke-width:.9;stroke-dasharray:4 2.5}
.ink path{fill:none;stroke:#000;stroke-width:1.1}
.key{columns:2;column-gap:22pt;margin-top:4pt}
.key div{display:grid;grid-template-columns:16pt 1fr auto;gap:4pt;padding:2.5pt 0;border-bottom:.5pt solid #aaa;font-size:9pt;break-inside:avoid}
.key b{text-align:right;padding-right:3pt}
.job{display:grid;grid-template-columns:13pt 92pt 1fr 128pt;gap:8pt;padding:4.5pt 0;border-bottom:.5pt solid #aaa;break-inside:avoid}
.job i{display:block;width:11pt;height:11pt;border:1.1pt solid #000;border-radius:1.5pt;margin-top:1.5pt;font:700 11pt/8.5pt sans-serif;text-align:center}
.job small{display:block;font-size:9pt}
.empty{padding:40pt 0}
.sizes{font-size:9pt}
@media screen{body{background:#e9ecec}main{background:#fff;width:8.2in;padding:.5in;margin:16px auto}}
`;

/** Things to look forward to, not to tick off. */
const NOT_A_JOB: string[] = ['bloom'];

function when(j: Job): string {
  if (j.every) return `${dayShort(j.day)}, then every ${j.every.days === 7 ? 'week' : '2 weeks'} to ${dayShort(j.every.until)}`;
  return j.until > j.day ? `${dayShort(j.day)} to ${dayShort(j.until)}` : dayShort(j.day);
}

/** The whole page, ready to open in a window and print. */
export function fridgePage(site: Site, jobs: readonly Job[], opts: FridgeOptions = {}): string {
  const g = site.garden;
  const rows = cropRows(site);
  const keyTall = Math.ceil(rows.length / 2) * 18;
  const plan = planSvg(site, rows, Math.max(300, Math.min(520, 712 - (opts.crest ? 100 : 84) - keyTall)));
  const key = rows.map((r) => {
    const s = Math.round(r.apart * 2) / 2;
    return `<div><b>${r.n}</b><span>${r.count} ${clean(r.count === 1 ? r.single : r.name)}${r.count > 1 && r.close ? `, ${s} in apart` : ''}</span><span>goes in ${dayShort(r.from)}</span></div>`;
  }).join('');

  const months = new Map<string, { title: string; jobs: Job[] }>();
  for (const j of [...jobs].sort((a, b) => a.day - b.day)) {
    const d = partsFromDay(j.day);
    const id = `${d.year}-${d.month}`;
    const m = months.get(id) ?? { title: d.year === g.year ? monthWords(j.day) : `${monthWords(j.day)} ${d.year}`, jobs: [] };
    m.jobs.push(j);
    months.set(id, m);
  }
  const list = [...months.values()].map((m) => `<section><h3>${m.title}</h3>${m.jobs.map((j) =>
    `<div class="job">${NOT_A_JOB.includes(j.kind) ? '<b></b>' : `<i>${j.done ? 'x' : ''}</i>`}<span>${when(j)}</span><span>${clean(j.title)}${opts.steps && j.steps[0] ? `<small>${clean(j.steps[0])}</small>` : ''}</span><span>${clean(j.where)}</span></div>`).join('')}</section>`).join('');

  const title = g.name.trim() || 'My garden';
  const size = opts.paper === 'a4' ? 'size:A4;' : opts.paper === 'letter' ? 'size:letter;' : '';
  const stamp = opts.crest ? `<img class="crest" src="${esc(opts.crest)}" alt="GardenSync">` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${clean(title)}, ${g.year}</title>
<style>@page{${size}margin:.5in}${CSS}</style></head>
<body><main>
<section class="plan"><header><div class="head-title"><h1>${clean(title)}</h1><p>${g.year}${opts.printed ? `, printed ${clean(opts.printed)}` : ''}</p></div>${stamp}</header>
${plan.svg}
${plan.unsized.length ? `<p class="sizes">${plan.unsized.map(clean).join('. ')}.</p>` : ''}
${rows.length ? `<h3>What is growing</h3><div class="key">${key}</div>` : ''}</section>
<section><header><h2>What to do in ${g.year}</h2></header>
<p>${jobs.length ? 'Each job shows the first good day and the last day it still works. Tick it off when it is done.' : 'Nothing to do yet. Put some plants in the plan and the jobs show up here.'}</p>
${list}</section>
</main></body></html>`;
}
