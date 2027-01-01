// Answers to "what should go here?": spots ranked for a plant, plants ranked for a spot, flowers that
// would help what is already planted, and a whole bed filled by the same rules a drag obeys.
import { newPlanting } from '../garden/home';
import type { Bed, Garden, Planting } from '../garden/model';
import { soilOutline, inside, rootDepth, soilGallons, WALL } from '../garden/shapes';
import { planted, siteOf, type Site } from '../garden/site';
import { allCrops, crop, type Crop } from './body';
import { dayFromParts, type DayNum } from '../domain/dates';
import { judge, poor, standAt, type Verdict } from './fit';
import { afterThese, followOn, whenFree } from './follow';
import { beeGaps, wantsBees, APHID_PRONE } from './friends';
import { flowerDays } from './growth';
import { timed } from './timing';
import { cap, dayShort, hoursWords, lower, plural, verbFor } from './words';

/** How big a patch to start with: one big plant, or a hand's-width block of small ones. */
export function startPatch(c: Crop, bed: Bed | null): { w: number; l: number } {
  const s = c.body.spacingIn;
  if (bed) {
    const t = WALL[bed.material];
    const round = bed.shape === 'round' || bed.shape === 'hex' || bed.shape === 'octagon';
    const iw = (bed.w - 2 * t) * (round ? 0.7 : 1), il = (bed.l - 2 * t) * (round ? 0.7 : 1);
    if (s < 9) {
      const fit = (want: number, have: number) => Math.max(s, Math.min(want, Math.floor(Math.max(s, have - 2) / s) * s));
      return { w: fit(12, iw), l: fit(12, il) };
    }
    return { w: Math.max(4, Math.min(s, iw)), l: Math.max(4, Math.min(s, il)) };
  }
  return s < 9 ? { w: 12, l: 12 } : { w: s, l: s };
}

export function trial(c: Crop, bed: Bed, x: number, y: number, g: Garden, more: Partial<Planting> = {}): Planting {
  const { w, l } = startPatch(c, bed);
  return timed(newPlanting(c.id, bed.id, x, y, w, l, g.year, more), g);
}

/** One bed's answer, cell by cell, to "where would this plant do well?". Worked out in small slices. */
export class FitMap {
  readonly nx: number;
  readonly ny: number;
  /** Per cell: -1 off the soil, 0 refused, else score 0 to 1. */
  readonly cells: Float32Array;
  /** Per cell: 1 where it is refused now but would do well once what grows there has come out. */
  readonly later: Uint8Array;
  private i = 0;
  best: { x: number; y: number; score: number } | null = null;
  constructor(readonly site: Site, readonly bed: Bed, private base: Planting, readonly step = 4) {
    this.nx = Math.max(1, Math.round(bed.w / step));
    this.ny = Math.max(1, Math.round(bed.l / step));
    this.cells = new Float32Array(this.nx * this.ny).fill(-1);
    this.later = new Uint8Array(this.nx * this.ny);
  }
  get done(): boolean { return this.i >= this.cells.length; }
  at(i: number): [number, number] {
    const cx = i % this.nx, cy = Math.floor(i / this.nx);
    return [((cx + 0.5) / this.nx - 0.5) * this.bed.w, ((cy + 0.5) / this.ny - 0.5) * this.bed.l];
  }
  /** Where a plant dropped on this cell would stand, just as the hand puts it. */
  stand(i: number): [number, number] { return standAt(this.bed, this.base, ...this.at(i)); }
  private plans = new Map<DayNum, Planting | null>();
  /** The plant's own dates once the soil is free, worked out once for each such day. */
  private plan = (p: Planting, free: DayNum): Planting | null => {
    if (!this.plans.has(free)) this.plans.set(free, whenFree(p, this.site.garden, free));
    const q = this.plans.get(free);
    return q ? { ...q, bedId: p.bedId, x: p.x, y: p.y, w: p.w, l: p.l } : null;
  };
  run(ms: number): boolean {
    const t0 = performance.now();
    const poly = soilOutline(this.bed);
    while (this.i < this.cells.length) {
      const [x, y] = this.at(this.i);
      if (inside(poly, x, y)) {
        const [sx, sy] = this.stand(this.i);
        const p = { ...this.base, bedId: this.bed.id, x: sx, y: sy };
        const v = judge(this.site, p, { quick: true });
        this.cells[this.i] = v.ok ? v.score : 0;
        if (!v.ok && followOn(this.site, p, v, { quick: true, plan: this.plan })) this.later[this.i] = 1;
        if (v.ok && (!this.best || v.score > this.best.score + 1e-4)) this.best = { x, y, score: v.score };
      }
      this.i++;
      if (performance.now() - t0 > ms) break;
    }
    return this.done;
  }
}

/** The best place in the whole garden for a plant. */
/** How much of a bed's soil is taken while this would be in it, 0 to 1. An empty pot beats the corner of a full one. */
function busy(site: Site, bed: Bed, p: Planting): number {
  const one = planted(p, bed, site.garden);
  if (!one) return 0;
  let took = 0;
  for (const o of site.byBed.get(bed.id) ?? []) {
    if ((o.life.out !== null && o.life.out <= one.life.in) || (one.life.out !== null && one.life.out <= o.life.in)) continue;
    took += o.at.length * Math.PI * (Math.min(o.crop.body.spreadIn, o.spacing * 1.2) / 2) ** 2;
  }
  return Math.min(1, took / (bed.w * bed.l));
}
export function bestSpot(site: Site, c: Crop, base?: Partial<Planting>): { planting: Planting; verdict: Verdict } | null {
  let best: { planting: Planting; verdict: Verdict } | null = null, top = 0;
  for (const bed of site.beds.values()) {
    const p = trial(c, bed, 0, 0, site.garden, base);
    const map = new FitMap(site, bed, p, Math.max(3, Math.min(6, c.body.spacingIn / 3)));
    map.run(1000);
    const full = busy(site, bed, p) * (bed.open ? 0.12 : 0.34);
    const ranked = [...map.cells.keys()].filter((i) => map.cells[i]! > 0).sort((a, b) => map.cells[b]! - map.cells[a]!);
    // The quick pass does not know what this plant does to its neighbors, so check the best few fully.
    let tried = 0;
    for (const i of ranked) {
      if (best && map.cells[i]! + 0.1 - full < top) break;
      const [x, y] = map.stand(i);
      const q = { ...p, x: Math.round(x), y: Math.round(y) };
      const v = judge(site, q);
      if (v.ok && (!best || v.score - full > top + 0.01)) { best = { planting: q, verdict: v }; top = v.score - full; }
      if (++tried >= 8) break;
    }
  }
  return best;
}

/** When nothing is left for a plant, the reason that rules out the most ground, in a sentence. */
export function whyNowhere(site: Site, c: Crop): string {
  const many = lower(plural(c.plant.name)), beds = [...site.beds.values()];
  if (!beds.length) return 'There is no soil to plant in yet. Set down a bed or a pot first.';
  const count = new Map<string, number>();
  let late = '';
  for (const bed of beds) {
    const nx = Math.max(1, Math.min(6, Math.round(bed.w / 12))), ny = Math.max(1, Math.min(6, Math.round(bed.l / 12)));
    for (let i = 0; i < nx * ny; i++) {
      const [x, y] = [((i % nx) + 0.5) / nx - 0.5, (Math.floor(i / nx) + 0.5) / ny - 0.5];
      for (const b of judge(site, trial(c, bed, x * bed.w, y * bed.l, site.garden)).blocks) {
        // Ground counts by its size, so six small pots do not outvote the big bed.
        count.set(b.code, (count.get(b.code) ?? 0) + (bed.w * bed.l) / (nx * ny));
        if (b.code === 'late') late = b.text;
      }
    }
  }
  if (late) return late;
  const top = [...count].filter(([k]) => k !== 'outside').sort((a, b) => b[1] - a[1])[0]?.[0];
  const needs = verbFor(c.plant.name, 'needs', 'need');
  switch (top) {
    case 'depth': return `Nothing here is deep enough for ${many}. ${cap(many)} ${needs} ${Math.round(c.body.minSoilDepthIn)} inches of soil.`;
    case 'volume': return `Nothing here has enough soil left for ${many}. Add a bigger pot, or a bed.`;
    case 'crowd': return `Every good spot is taken while ${many} would be growing. Add a bed, or take something out.`;
    case 'shaded': return `The soil that is left is too shady. ${cap(many)} ${needs} ${hoursWords(c.body.sunHours.min)} of sun.`;
    case 'shades': return `Anywhere that is left, ${many} would put something else in the dark. Add a bed a little way off.`;
    case 'roots': return `Tree roots reach all the soil that is left. Grow ${many} in a pot, or in a bed farther out.`;
    default: return `There is no good spot left for ${many}. Add a bed, or make room.`;
  }
}

/** What most people want to grow, so the first answers are not obscure. */
const LIKED: Record<string, number> = {
  tomato: 1, pepper: 0.9, lettuce: 0.9, 'bush-bean': 0.85, cucumber: 0.85, basil: 0.9, zucchini: 0.75, carrot: 0.8, 'hot-pepper': 0.7, kale: 0.65, spinach: 0.7, pea: 0.75, onion: 0.7, garlic: 0.65, radish: 0.6, beet: 0.6, potato: 0.6, strawberry: 0.7, marigold: 0.7, zinnia: 0.7, 'sweet-alyssum': 0.6, nasturtium: 0.6, borage: 0.5, parsley: 0.6, cilantro: 0.65, chives: 0.55, 'swiss-chard': 0.55, 'pole-bean': 0.65, broccoli: 0.55, dill: 0.5, thyme: 0.5, sunflower: 0.5,
};
export interface Idea { crop: Crop; planting: Planting; verdict: Verdict; rank: number }

/** Plants for one spot, best first. A generator so the page can show answers as they come. */
export function* plantsFor(site: Site, bedId: string, x: number, y: number): Generator<Idea | null> {
  const bed = site.beds.get(bedId);
  if (!bed) return;
  const deep = rootDepth(bed), gal = bed.open ? Infinity : soilGallons(bed);
  const rough: { c: Crop; p: Planting; s: number }[] = [];
  const here = new Set((site.byBed.get(bedId) ?? []).map((p) => p.crop.id));
  const have = new Set([...site.planted.values()].map((p) => p.crop.id));
  for (const c of allCrops()) {
    if (c.body.minSoilDepthIn > deep || c.body.minGallons > gal) continue;
    const p = trial(c, bed, x, y, site.garden);
    const v = judge(site, p, { quick: true });
    if (v.ok) rough.push({ c, p, s: v.score + 0.3 * (LIKED[c.id] ?? 0.2) - (here.has(c.id) ? 0.12 : have.has(c.id) ? 0.05 : 0) });
    yield null;
  }
  rough.sort((a, b) => b.s - a.s);
  for (const r of rough.slice(0, 26)) {
    const v = judge(site, r.p);
    yield v.ok ? { crop: r.c, planting: r.p, verdict: v, rank: r.s + 0.18 * Math.min(2, v.goods.filter((g) => g.code === 'friend').length) } : null;
  }
}

// ---- Helper flowers ----
export interface HelperIdea {
  key: string;
  plantId: string;
  planting: Planting;
  verdict: Verdict;
  /** Crops it is for, as planting ids. */
  helps: string[];
  title: string;
  why: string;
  evidence: 'tested' | 'traditional';
  url?: string;
  score: number;
}

/** Ones with recorded bee visits beside food crops; the rest are good nectar by reputation. */
const BEES_SEEN = new Set(['borage', 'phacelia', 'buckwheat', 'sunflower']);
const BEE_FLOWERS = ['borage', 'sweet-alyssum', 'zinnia', 'cosmos', 'nasturtium', 'calendula', 'sunflower', 'phacelia', 'buckwheat'];

function nearSpot(site: Site, c: Crop, near: Site['planted'] extends Map<string, infer P> ? P : never): { planting: Planting; verdict: Verdict } | null {
  const beds = [...site.beds.values()].sort((a, b) => Math.hypot(a.x - near.bed.x, a.y - near.bed.y) - Math.hypot(b.x - near.bed.x, b.y - near.bed.y)).slice(0, 5);
  const [nx, ny] = near.at[0] ?? [near.bed.x, near.bed.y];
  for (const bed of beds) {
    const p = trial(c, bed, 0, 0, site.garden);
    const map = new FitMap(site, bed, p, 4);
    map.run(400);
    const a = (-bed.rot * Math.PI) / 180;
    const lx = (nx - bed.x) * Math.cos(a) - (ny - bed.y) * Math.sin(a), ly = (nx - bed.x) * Math.sin(a) + (ny - bed.y) * Math.cos(a);
    const ranked = [...map.cells.keys()].filter((i) => map.cells[i]! > 0).sort((i, j) => {
      const A = map.at(i), B = map.at(j);
      // Close to the crop, and out of the prime middle of the bed.
      const cost = (q: [number, number], s: number) => Math.hypot(q[0] - lx, q[1] - ly) / 40 - s - 0.35 * Math.max(Math.abs(q[0]) / bed.w, Math.abs(q[1]) / bed.l);
      return cost(A, map.cells[i]!) - cost(B, map.cells[j]!);
    });
    for (const i of ranked.slice(0, 6)) {
      const [x, y] = map.stand(i);
      const q = { ...p, x: Math.round(x), y: Math.round(y) };
      const verdict = judge(site, q);
      // Nobody should be told to plant something and then told off for it.
      if (verdict.ok && !poor(verdict) && !verdict.cautions.some((c) => c.code === 'less-sun')) return { planting: q, verdict };
    }
  }
  return null;
}

/** What would help this garden most, worked out from what is in it. */
export function helperIdeas(site: Site, max = 5): HelperIdea[] {
  const out: HelperIdea[] = [];
  const all = [...site.planted.values()].filter((p) => p.at.length);
  const have = new Set(all.map((p) => p.crop.id));
  const taken = new Set<string>();

  // Crops in flower with nobody to bring the bees.
  const gaps = beeGaps(site).filter((g) => !g.covered);
  for (const g of gaps) {
    const one = site.planted.get(g.id)!;
    if (taken.has(one.crop.id)) continue;
    for (const f of BEE_FLOWERS) {
      const c = crop(f);
      if (!c) continue;
      const spot = nearSpot(site, c, one);
      if (!spot) continue;
      const trialOne = planted(spot.planting, site.beds.get(spot.planting.bedId)!, site.garden);
      const days = trialOne && flowerDays(c.body, trialOne.life, trialOne.life.in + 45);
      if (!days || days.start > g.start + 21 || days.end < g.start + 14) continue;
      taken.add(one.crop.id);
      const many = plural(one.crop.plant.name);
      out.push({
        key: `bees-${one.crop.id}`, plantId: f, ...spot, helps: all.filter((p) => p.crop.id === one.crop.id).map((p) => p.planting.id),
        title: `${c.plant.name} for the ${many}`,
        why: `${many.charAt(0).toUpperCase() + many.slice(1)} make no fruit without bees. They flower from ${dayShort(g.start)}, and nothing nearby is calling bees in by then.`,
        evidence: BEES_SEEN.has(f) ? 'tested' : 'traditional', score: 3,
      });
      break;
    }
  }

  // Flowers and herbs with a job to do for something already planted.
  for (const c of allCrops()) {
    if (have.has(c.id)) continue;
    if (c.plant.category !== 'flower' && c.plant.category !== 'herb') continue;
    const jobs = c.body.helps.filter((h) => h.job !== 'pollination' && h.job !== 'ground-cover');
    let best: { h: (typeof jobs)[number]; who: typeof all } | null = null;
    for (const h of jobs) {
      const t = Array.isArray(h.target) ? h.target : [h.target];
      const named = all.filter((p) => t.includes(p.crop.id));
      // Flowers that feed aphid hunters help whatever aphids go for.
      const who = named.length || !t.includes('aphids') ? named : all.filter((p) => APHID_PRONE.has(p.crop.id));
      if (who.length && (!best || (h.evidence === 'tested' && best.h.evidence !== 'tested') || (h.evidence === best.h.evidence && who.length > best.who.length))) best = { h, who };
    }
    if (!best) continue;
    const spot = nearSpot(site, c, best.who[0]!);
    if (!spot) continue;
    const names = [...new Set(best.who.map((p) => plural(p.crop.plant.name)))].slice(0, 2).join(' and the ');
    out.push({
      key: `help-${c.id}`, plantId: c.id, ...spot, helps: best.who.map((p) => p.planting.id), title: `${c.plant.name} for the ${names}`,
      why: best.h.note, evidence: best.h.evidence, ...(best.h.url ? { url: best.h.url } : {}),
      score: (best.h.evidence === 'tested' ? 2 : 0.9) + Math.min(0.5, best.who.length * 0.1) + (c.plant.category === 'flower' ? 0.3 : 0),
    });
  }
  const seen = new Set<string>();
  return out.sort((a, b) => b.score - a.score).filter((i) => !seen.has(i.plantId) && seen.add(i.plantId)).slice(0, max);
}
export { wantsBees };

// ---- Fill a bed ----
export interface Recipe { id: string; name: string; plain: string; wants: [string, number][] }
/** Wish lists people really have. Order matters: what goes in first gets the best place. */
export const RECIPES: Recipe[] = [
  { id: 'first', name: 'An easy first garden', plain: 'Hard to kill, quick to please', wants: [['tomato', 2], ['bush-bean', 2], ['basil', 2], ['zucchini', 1], ['lettuce', 2], ['radish', 1], ['marigold', 2], ['carrot', 1]] },
  { id: 'salsa', name: 'Salsa', plain: 'Tomatoes, peppers, onions, cilantro', wants: [['tomato', 4], ['hot-pepper', 2], ['pepper', 2], ['onion', 2], ['cilantro', 2], ['marigold', 2], ['garlic', 1]] },
  { id: 'salad', name: 'Salad all summer', plain: 'Greens, roots and something crunchy', wants: [['cucumber', 2], ['tomato', 1], ['lettuce', 4], ['carrot', 2], ['radish', 2], ['spinach', 2], ['kale', 1], ['sweet-alyssum', 2], ['chives', 1]] },
  { id: 'soup', name: 'Soup and stew', plain: 'Keeps into winter', wants: [['potato', 3], ['carrot', 3], ['onion', 3], ['kale', 2], ['garlic', 2], ['parsley', 1], ['thyme', 1], ['leek', 1], ['celery', 1]] },
  { id: 'kids', name: 'For the kids', plain: 'Things you can eat standing in the yard', wants: [['cherry-tomato', 2], ['tomato', 1], ['pea', 2], ['strawberry', 4], ['carrot', 2], ['sunflower', 2], ['bush-bean', 1], ['nasturtium', 2]] },
  { id: 'bees', name: 'Bees and butterflies', plain: 'Something open from May to frost', wants: [['borage', 2], ['zinnia', 3], ['cosmos', 2], ['echinacea', 1], ['bee-balm', 1], ['sweet-alyssum', 2], ['phacelia', 1], ['calendula', 2], ['lavender', 1]] },
];

/** What can take over from a spring crop, for when the wish list has nothing of its own. */
const SECOND = ['bush-bean', 'beet', 'kale', 'carrot', 'spinach', 'lettuce'];
/**
 * Fill the empty soil of a bed from a wish list. Tall plants go where their shade does least harm. The
 * list goes in first, then more of it until the soil is used, and when a spring crop comes out something
 * else takes its place. `turns` collects those pairs: what came out, and what follows it.
 */
export function fillBed(garden: Garden, bedId: string, wants: [string, number][], limit = 30, turns: [string, string][] = []): Planting[] {
  let g = garden;
  const added: Planting[] = [];
  const north = (-garden.north * Math.PI) / 180;
  const put = (c: Crop, step = 4): boolean => {
    const site = siteOf(g);
    const bed = site.beds.get(bedId)!;
    const p = trial(c, bed, 0, 0, g);
    const map = new FitMap(site, bed, p, step);
    map.run(500);
    const tall = c.body.heightIn > 36, turned = north - (bed.rot * Math.PI) / 180;
    const same = (site.byBed.get(bedId) ?? []).filter((o) => o.crop.id === c.id);
    const cost = (i: number) => {
      const [x, y] = map.at(i);
      // North is up the plan when the bearing is 0. Tall things go to the north edge.
      const toNorth = (x * Math.sin(turned) - y * Math.cos(turned)) / Math.max(1, Math.max(bed.w, bed.l) / 2);
      const edge = Math.max(Math.abs(x) / (bed.w / 2), Math.abs(y) / (bed.l / 2));
      const kin = same.length ? Math.min(...same.map((o) => Math.hypot(o.planting.x - x, o.planting.y - y))) / 60 : 0;
      return -map.cells[i]! * 0.6 + (tall ? -toNorth * 0.9 : c.body.heightIn < 14 ? toNorth * 0.35 : 0) - edge * 0.25 + kin * 0.5;
    };
    const ranked = [...map.cells.keys()].filter((i) => map.cells[i]! > 0).sort((a, b) => cost(a) - cost(b));
    for (const i of ranked.slice(0, 10)) {
      const [x, y] = map.stand(i);
      const q = { ...p, x: Math.round(x), y: Math.round(y) };
      if (!judge(site, q).ok) continue;
      added.push(q);
      g = { ...g, plantings: [...g.plantings, q] };
      return true;
    }
    return false;
  };
  const queue: Crop[] = [];
  const rounds = Math.max(...wants.map((w) => w[1]));
  for (let r = 0; r < rounds; r++) for (const [id, k] of wants) { const c = crop(id); if (c && r < k) queue.push(c); }
  // Big ones first within the wish order, or small plants take the only places big ones fit.
  queue.sort((a, b) => Number(b.body.spacingIn >= 15) - Number(a.body.spacingIn >= 15));
  for (const c of queue) if (added.length < limit) put(c);

  // More of the same, a round at a time, while there is soil to put it in. A few herbs go a long way.
  const flowers = wants.every(([id]) => crop(id)?.plant.category !== 'vegetable');
  let more = wants.flatMap(([id, k]) => { const c = crop(id); return c && (flowers || c.plant.category === 'vegetable') && c.body.spacingIn < 20 ? [{ c, left: c.body.spacingIn < 5 ? 1 : c.body.spacingIn < 9 ? k : k * 2 }] : []; });
  while (more.length && added.length < limit) more = more.filter((m) => added.length < limit && m.left-- > 0 && put(m.c, 6));

  // A second crop where the first one finishes early.
  const again = new Map<string, number>();
  for (const first of [...added]) {
    if (added.length >= limit + 10) break;
    const site = siteOf(g), one = site.planted.get(first.id);
    if (!one || one.life.out === null || one.life.out > dayFromParts(g.year, 8, 12)) continue;
    const wish = wants.map(([id]) => id).filter((id) => SECOND.includes(id));
    for (const id of new Set([...wish, ...SECOND])) {
      const c = crop(id);
      if (!c || c.plant.family === one.crop.plant.family || (again.get(id) ?? 0) >= 2) continue;
      const next = afterThese(site, trial(c, one.bed, first.x, first.y, g), [one]);
      if (!next || poor(next.verdict) || !next.verdict.ok) continue;
      added.push(next.planting);
      g = { ...g, plantings: [...g.plantings, next.planting] };
      turns.push([one.crop.id, id]);
      again.set(id, (again.get(id) ?? 0) + 1);
      break;
    }
  }
  // Each one was fine when it went in. Look once more now that they are all here.
  for (let i = added.length - 1; i >= 0; i--) {
    const site = siteOf(g), p = added[i]!;
    if (judge(site, p).ok) continue;
    added.splice(i, 1);
    g = { ...g, plantings: g.plantings.filter((x) => x.id !== p.id) };
  }
  return added;
}
