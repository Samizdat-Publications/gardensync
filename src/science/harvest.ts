// What the plan should give: pounds or counts per planting, spread over its picking weeks, whether
// that is enough for the people eating it, and where soil stands empty long enough to grow more.
import { todayIs } from './timing';
import { dayFromParts, dayInYear, partsFromDay, startOfWeek, toIso, yearOf, type DayNum } from '../domain/dates';
import { plantingPhases, plantSchedule } from '../domain/schedule';
import type { Bed, Garden, Planting } from '../garden/model';
import { newPlanting } from '../garden/home';
import { inside, rootDepth, soilGallons, soilOutline, type Pt } from '../garden/shapes';
import type { Planted, Site } from '../garden/site';
import { allCrops, crop, type Crop } from './body';
import { judge } from './fit';
import { cap, dayWords, plural } from './words';

const G_PER_LB = 453.592;
export type HarvestUnit = 'lb' | 'count';

export interface PlantingHarvest {
  plantingId: string;
  plantId: string;
  bedId: string;
  amount: number;
  unit: HarvestUnit;
  /** 0 to 1: how much the light here cuts the crop. 1 is a good sunny spot. */
  light: number;
  start: DayNum;
  end: DayNum;
  /** Amount per week, by the Monday it starts on. */
  weeks: { week: DayNum; amount: number }[];
}
export interface CropHarvest { plantId: string; name: string; amount: number; unit: HarvestUnit; start: DayNum; end: DayNum; food: boolean }
export interface HarvestWeek { week: DayNum; pounds: number; crops: { plantId: string; amount: number; unit: HarvestUnit }[] }
export interface Harvest {
  plantings: PlantingHarvest[];
  /** Food first, biggest first. */
  crops: CropHarvest[];
  weeks: HarvestWeek[];
  /** Everything weighed. Ears, heads and melons are counted, not weighed. */
  pounds: number;
}

/** Squares (1 ft by 1 ft) of soil a patch really covers. */
function squares(p: Planted): number {
  const { w, l } = p.planting;
  const cells = Math.max(1, Math.floor((w + 0.5) / p.spacing)) * Math.max(1, Math.floor((l + 0.5) / p.spacing));
  return ((w * l) / 144) * Math.min(1, p.at.length / cells);
}

/** The picking days that fall in the plan year, or null when this year gives nothing. */
function pickDays(p: Planted, year: number): { start: DayNum; end: DayNum } | null {
  const h = p.life.pick;
  if (!h || p.planting.actual?.failed) return null;
  const y = yearOf(h.start);
  if (y === year) return { ...h };
  // An established perennial was worked out for its first picking year. It comes round every year.
  if (p.life.perennial && y < year) {
    const a = partsFromDay(h.start);
    const start = dayFromParts(year, a.month, Math.min(a.day, 28));
    return { start, end: start + (h.end - h.start) };
  }
  return null;
}

/** How the picking is spread: one-time crops and leaves evenly, fruit building up and tailing off. */
function curve(c: Crop, t: number): number {
  return c.plant.harvest.type === 'continuous' ? Math.min(1, 0.25 + t * 3, 0.25 + (1 - t) * 2.5) : 1;
}

const memo = new WeakMap<Site, Harvest>();
export function harvestOf(site: Site): Harvest {
  const hit = memo.get(site);
  if (hit) return hit;
  const out: PlantingHarvest[] = [];
  for (const p of site.planted.values()) {
    const days = pickDays(p, site.garden.year);
    const y = p.crop.plant.yield;
    if (!days || !p.at.length || y.amount <= 0) continue;
    const v = judge(site, p.planting, { quick: true });
    // A plant hard against the edge is judged before its light is looked at; do not punish it twice.
    const light = v.blocks.some((b) => b.code === 'outside') ? 1 : Math.min(1, v.sun / Math.max(1, p.crop.body.sunHours.good));
    const full = y.amount * (y.per === 'plant' ? p.at.length : squares(p));
    const amount = (full * light) / (y.unit === 'g' ? G_PER_LB : 1);
    const n = days.end - days.start + 1;
    const share = Array.from({ length: n }, (_, i) => curve(p.crop, n === 1 ? 0.5 : i / (n - 1)));
    const sum = share.reduce((a, b) => a + b, 0);
    const weeks = new Map<DayNum, number>();
    share.forEach((s, i) => {
      const w = startOfWeek(days.start + i);
      weeks.set(w, (weeks.get(w) ?? 0) + (amount * s) / sum);
    });
    out.push({ plantingId: p.planting.id, plantId: p.crop.id, bedId: p.bed.id, amount, unit: y.unit === 'g' ? 'lb' : 'count', light, ...days, weeks: [...weeks].map(([week, a]) => ({ week, amount: a })) });
  }
  const crops = new Map<string, CropHarvest>();
  const weeks = new Map<DayNum, HarvestWeek>();
  for (const h of out) {
    const { plant } = crop(h.plantId)!;
    const c = crops.get(h.plantId) ?? { plantId: h.plantId, name: plant.name, amount: 0, unit: h.unit, start: h.start, end: h.end, food: isFood(plant.id, plant.category) };
    c.amount += h.amount;
    c.start = Math.min(c.start, h.start);
    c.end = Math.max(c.end, h.end);
    crops.set(h.plantId, c);
    for (const w of h.weeks) {
      const k = weeks.get(w.week) ?? { week: w.week, pounds: 0, crops: [] };
      if (h.unit === 'lb') k.pounds += w.amount;
      const row = k.crops.find((x) => x.plantId === h.plantId);
      if (row) row.amount += w.amount;
      else k.crops.push({ plantId: h.plantId, amount: w.amount, unit: h.unit });
      weeks.set(w.week, k);
    }
  }
  const result: Harvest = {
    plantings: out,
    crops: [...crops.values()].sort((a, b) => Number(b.food) - Number(a.food) || (a.unit === b.unit ? b.amount - a.amount : a.unit === 'lb' ? -1 : 1)),
    weeks: [...weeks.values()].sort((a, b) => a.week - b.week),
    pounds: out.reduce((s, h) => s + (h.unit === 'lb' ? h.amount : 0), 0),
  };
  memo.set(site, result);
  return result;
}
const isFood = (id: string, category: string) => category !== 'flower' && !['borage', 'catnip', 'hyssop', 'chamomile'].includes(id);

/**
 * What one person eats fresh from the garden in a season, in the unit the crop is counted in.
 * [N] "Estimated need per person, fresh", USDA NRCS Rose Lake Plant Materials Center, Community
 *     Garden Guide: Vegetable Garden Planning and Development, table 1. The middle of its range.
 * [V] Plants per person from Virginia Cooperative Extension 426-331 (2025), table 5, times this
 *     app's yield per plant, where [N] has no line.
 * [E] Our own estimate; neither table covers it in a usable way.
 */
const PER_PERSON: Record<string, number> = {
  tomato: 20, // [N]
  'bush-bean': 8, // [N]
  'pole-bean': 8, // [N]
  pepper: 3, // [N]
  'chili-pepper': 1, // [E]
  cucumber: 7.5, // [N] 5 to 10
  zucchini: 6, // [N] 5 to 7
  'winter-squash': 4, // [N] 10 to 20 lb, at about 3 or 4 lb each
  pumpkin: 1, // [V]
  lettuce: 7.5, // [N] 5 to 10
  spinach: 3.5, // [N] 2 to 5
  kale: 2.2, // [V] 3 to 7 plants
  collards: 3.3, // [V] 3 to 7 plants
  'swiss-chard': 4, // [N] 3 to 5
  arugula: 1.5, // [E]
  carrot: 7.5, // [N] 5 to 10
  beet: 7.5, // [N] 5 to 10
  radish: 1, // [E]
  turnip: 7.5, // [N] 5 to 10
  onion: 7.5, // [N] 5 to 10
  garlic: 1.5, // [E] about a bulb every two weeks
  leek: 5, // [V] 10 to 12 plants
  scallion: 1, // [E]
  pea: 4, // [N] 3 to 5, in the pod
  broccoli: 8, // [N]
  cauliflower: 8, // [N]
  cabbage: 10, // [N]
  'brussels-sprouts': 3.5, // [V] 2 to 5 plants
  kohlrabi: 1.4, // [V] 3 to 6 plants
  'bok-choy': 6, // [V] heads
  eggplant: 5, // [V] 1 to 3 plants
  okra: 3.5, // [V] 3 to 5 plants
  potato: 22, // [V] 10 plants. [N] says 50 to 100, a whole year's supply from a field.
  'sweet-potato': 9, // [V] 5 plants
  'sweet-corn': 18, // [N] 12 to 24 ears
  melon: 7, // [V] 2 to 3 plants
  watermelon: 1, // [N] 10 to 15 lb, one melon
  asparagus: 75, // [V] 5 to 10 plants, in spears
  strawberry: 8, // [E]
  blueberry: 6, // [E]
  raspberry: 5, // [E]
  basil: 0.75, // [E]
};

export type Enough = 'much' | 'enough' | 'little';
export interface PeopleLine { plantId: string; amount: number; unit: HarvestUnit; want: number; enough: Enough; text: string }

const COUNTED: Record<string, [string, string]> = { 'sweet-corn': ['ear', 'ears'], 'bok-choy': ['head', 'heads'], asparagus: ['spear', 'spears'] };
/** "18 lb", "12 ears", "3 melons". */
export function amountWords(plantId: string, amount: number, unit: HarvestUnit): string {
  if (unit === 'lb') return amount < 1 ? `${Math.max(1, Math.round(amount * 16))} oz` : `${amount < 10 ? Math.round(amount * 2) / 2 : Math.round(amount)} lb`;
  const n = Math.round(amount);
  const c = crop(plantId);
  const word = COUNTED[plantId] ?? (c && c.plant.category !== 'flower' ? [c.plant.name.toLowerCase(), plural(c.plant.name)] : ['bloom', 'blooms']);
  return `${n} ${n === 1 ? word[0] : word[1]}`;
}

/** Is it too little, enough, or more than these people will eat fresh? Crops with no sensible figure are left out. */
export function peopleMeals(site: Site, people = site.garden.people): PeopleLine[] {
  const who = people === 1 ? 'one person' : `${people} people`;
  const out: PeopleLine[] = [];
  const beans = new Set(['bush-bean', 'pole-bean']);
  const all = harvestOf(site).crops;
  const beanTotal = all.filter((c) => beans.has(c.plantId)).reduce((s, c) => s + c.amount, 0);
  for (const c of all) {
    const each = PER_PERSON[c.plantId];
    if (each === undefined) continue;
    const want = each * people;
    // Bush and pole beans are the same supper.
    const ratio = (beans.has(c.plantId) ? beanTotal : c.amount) / want;
    const enough: Enough = ratio > 1.75 ? 'much' : ratio >= 0.7 ? 'enough' : 'little';
    const many = cap(plural(c.name));
    const mixed = beans.has(c.plantId) && beanTotal > c.amount + 0.01;
    const got = amountWords(c.plantId, mixed ? beanTotal : c.amount, c.unit) + (mixed ? ' with your other beans' : '');
    const usual = amountWords(c.plantId, want, c.unit);
    const text = enough === 'much' ? `${many}: about ${got}, more than ${who} will eat fresh. Plan to give some away or put some up.`
      : enough === 'enough' ? `${many}: about ${got}, ${ratio >= 1 ? 'plenty' : 'about right'} for ${who}.`
        : `${many}: about ${got}. ${cap(who)} would eat around ${usual}, so ${ratio < 0.35 ? 'this is a taste' : 'it will run short'}. Plant more if you love them.`;
    out.push({ plantId: c.plantId, amount: c.amount, unit: c.unit, want, enough, text });
  }
  return out;
}

export interface GapIdea { plantId: string; method: Planting['method']; plantOn: DayNum; pickFrom: DayNum; pickTo: DayNum; /** Where to try it, bed coordinates. */ x: number; y: number; w: number; l: number; text: string }
export interface Gap {
  bedId: string;
  bed: string;
  /** Square feet. */
  area: number;
  /** First and last day it is empty. */
  from: DayNum;
  to: DayNum;
  /** What comes after, if anything: the space must be free again by then. */
  nextIn: boolean;
  ideas: GapIdea[];
  text: string;
}
const CELL = 4;
const MIN_DAYS = 30;
const MIN_SQFT = 1;
/** The strips between rows are elbow room, not empty soil: a gap is at least this wide both ways. */
const MIN_WIDE = 10;

/** The days worth growing in: five weeks before the last frost (peas and lettuce go in) to the first frost. */
function growingSeason(g: Garden): { start: DayNum; end: DayNum } {
  const last = g.climate.lastFrost.p50, first = g.climate.firstFrost.p50;
  const start = last ? dayInYear(g.year, last) - 35 : dayFromParts(g.year, 1, 1);
  const end = first ? dayInYear(g.year, first) : dayFromParts(g.year, 12, 31);
  // South of the equator the season runs over new year; keep to the calendar year's own part of it.
  return end > start ? { start, end } : { start: dayFromParts(g.year, 1, 1), end: dayFromParts(g.year, 12, 31) };
}

/** Soil that stands empty for a month or more in the growing season, and what could still finish there. */
export function gaps(site: Site): Gap[] {
  const season = growingSeason(site.garden);
  const now = todayIs();
  if (now !== null && now > season.start) season.start = now;
  const out: Gap[] = [];
  for (const bed of site.beds.values()) {
    const plants = (site.byBed.get(bed.id) ?? []).filter((p) => p.at.length && !p.planting.actual?.failed);
    const poly = soilOutline(bed);
    const step = Math.max(CELL, Math.sqrt((bed.w * bed.l) / 1500));
    const spans = new Map<string, { from: DayNum; to: DayNum; cells: Pt[] }>();
    for (let y = -bed.l / 2 + step / 2; y < bed.l / 2; y += step)
      for (let x = -bed.w / 2 + step / 2; x < bed.w / 2; x += step) {
        if (!inside(poly, x, y)) continue;
        const busy = plants.filter((p) => holds(p, x, y)).map((p) => [p.life.in, p.life.out ?? Infinity] as const).sort((a, b) => a[0] - b[0]);
        let free = season.start;
        const close = (until: DayNum) => {
          if (until - free >= MIN_DAYS) {
            const key = `${free}|${until}`;
            const s = spans.get(key) ?? { from: free, to: until - 1, cells: [] };
            s.cells.push([x, y]);
            spans.set(key, s);
          }
        };
        for (const [a, b] of busy) {
          if (a > free) close(Math.min(a, season.end + 1));
          free = Math.max(free, b);
        }
        if (free <= season.end) close(season.end + 1);
      }
    for (const s of spans.values()) {
      s.cells = wideEnough(s.cells, step);
      const area = (s.cells.length * step * step) / 144;
      if (area < MIN_SQFT) continue;
      const nextIn = s.to < season.end;
      const room = biggestPatch(s.cells, step);
      const ideas = room ? ideasFor(site, bed, room, s.from, nextIn ? s.to : null, plants) : [];
      // A rim of soil between big plants is not really empty: nothing fits there.
      if (!ideas.length) continue;
      const feet = Math.round(area);
      out.push({
        bedId: bed.id, bed: bed.name, area: Math.round(area * 10) / 10, from: s.from, to: s.to, nextIn, ideas,
        text: `${feet} square ${feet === 1 ? 'foot' : 'feet'} of ${bed.name || 'this bed'} ${feet === 1 ? 'is' : 'are'} empty from ${dayWords(s.from)} to ${dayWords(s.to)}.`,
      });
    }
  }
  return out.sort((a, b) => b.area * (b.to - b.from) - a.area * (a.to - a.from));
}

/** Does this planting use the soil here? Its patch, or a circle of half its spacing round each plant. */
function holds(p: Planted, x: number, y: number): boolean {
  const { planting: q, spacing } = p;
  if (Math.abs(x - q.x) <= q.w / 2 && Math.abs(y - q.y) <= q.l / 2) return true;
  return p.spots.some(([a, b]) => Math.hypot(a - x, b - y) <= spacing / 2);
}

/** Only the cells that belong to some square block of free soil MIN_WIDE across. */
function wideEnough(cells: Pt[], step: number): Pt[] {
  const k = Math.max(1, Math.ceil(MIN_WIDE / step - 0.01));
  const has = new Set(cells.map(([x, y]) => cellKey(x, y, step)));
  const keep = new Set<string>();
  for (const [x, y] of cells) {
    const block: string[] = [];
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) block.push(cellKey(x + i * step, y + j * step, step));
    if (block.every((b) => has.has(b))) for (const b of block) keep.add(b);
  }
  return cells.filter(([x, y]) => keep.has(cellKey(x, y, step)));
}
const cellKey = (x: number, y: number, step: number) => `${Math.round((x / step) * 2)}|${Math.round((y / step) * 2)}`;

/** The largest full rectangle of free cells. */
function biggestPatch(cells: Pt[], step: number): { x: number; y: number; w: number; l: number } | null {
  const key = (x: number, y: number) => cellKey(x, y, step);
  const has = new Set(cells.map(([x, y]) => key(x, y)));
  let best: { x: number; y: number; w: number; l: number } | null = null;
  for (const [x, y] of cells) {
    let width = Infinity;
    for (let j = 0; has.has(key(x, y + j * step)); j++) {
      let i = 0;
      while (i < width && has.has(key(x + i * step, y + j * step))) i++;
      width = i;
      const w = width * step, l = (j + 1) * step;
      if (!best || w * l > best.w * best.l + 0.01) best = { x: x - step / 2 + w / 2, y: y - step / 2 + l / 2, w, l };
    }
  }
  return best;
}

function ideasFor(site: Site, bed: Bed, room: { x: number; y: number; w: number; l: number }, from: DayNum, until: DayNum | null, plants: Planted[]): GapIdea[] {
  const g = site.garden;
  const found: { idea: GapIdea; c: Crop; score: number }[] = [];
  const before = new Set(plants.filter((p) => p.life.out !== null && p.life.out <= from && p.life.out > from - 60).map((p) => p.crop.plant.family));
  for (const c of allCrops()) {
    const { plant, body } = c;
    if (plant.lifecycle === 'perennial' || plant.perennial || !isFood(c.id, plant.category)) continue;
    const s = body.spacingIn;
    if (Math.min(room.w, room.l) < s * 0.8 || body.minSoilDepthIn > rootDepth(bed) || (!bed.open && body.minGallons > soilGallons(bed))) continue;
    let best: { on: DayNum; method: Planting['method'] } | null = null;
    for (const w of plantSchedule(plant, g.climate, g.year).windows) {
      if (w.kind === 'overwinter' || w.kind === 'perennial') continue;
      const on = Math.max(from, w.bedIn.start);
      if (on > w.bedIn.end || (until !== null && on > until)) continue;
      const method: Planting['method'] = w.method === 'direct' ? 'direct' : w.method === 'plant' ? 'plant' : body.startFrom.beginner === 'store-plant' || !plant.methods.indoor ? 'bought' : 'indoor';
      if (!best || on < best.on || (on === best.on && method === 'direct')) best = { on, method };
    }
    if (!best) continue;
    // A patch no bigger than most people would sow at once, and never less than one plant.
    const w = Math.min(room.w, Math.max(s, 36)), l = Math.min(room.l, Math.max(s, 24));
    const p = newPlanting(c.id, bed.id, room.x, room.y, w, l, g.year, { id: 'gap-trial', method: best.method, anchor: { kind: 'pinned', bedIn: toIso(best.on), ...(until !== null ? { bedOut: toIso(until + 1) } : {}) } });
    const v = judge(site, p, { quick: true });
    if (!v.ok) continue;
    const pick = pickOf(p, c, g);
    if (!pick) continue;
    // Time for a real harvest, not just the first ripe one, before the space is wanted.
    const needs = pick.start + Math.min(14, pick.end - pick.start);
    if (until !== null && needs > until) continue;
    const pickTo = until === null ? pick.end : Math.min(pick.end, until);
    const y = plant.yield;
    const perSqft = y.unit === 'g' ? y.amount * (y.per === 'square' ? 1 : 144 / (s * s)) : 300;
    const score = v.score + Math.min(1, perSqft / 700) * 0.5 + (PER_PERSON[c.id] !== undefined ? 0.3 : 0) + (best.method === 'direct' ? 0.15 : 0) - (before.has(plant.family) ? 0.3 : 0) - Math.max(0, best.on - from - 21) * 0.006 - (pick.start - best.on) * 0.002;
    const many = plural(plant.name);
    const verb = best.method === 'direct' ? 'Sow' : 'Plant';
    found.push({ c, score, idea: { plantId: c.id, method: best.method, plantOn: best.on, pickFrom: pick.start, pickTo, x: room.x, y: room.y, w, l, text: `${verb} ${many} ${dayWords(best.on)}, pick from ${dayWords(pick.start)}.` } });
  }
  found.sort((a, b) => b.score - a.score);
  // Three different kinds of thing, not three lettuces.
  const out: typeof found = [];
  for (const f of found) if (out.length < 3 && !out.some((o) => o.c.plant.family === f.c.plant.family)) out.push(f);
  for (const f of found) if (out.length < 3 && !out.includes(f)) out.push(f);
  return out.map((f) => f.idea);
}

function pickOf(p: Planting, c: Crop, g: Garden): { start: DayNum; end: DayNum } | null {
  return plantingPhases(p, c.plant, g.climate)?.harvest ?? null;
}
