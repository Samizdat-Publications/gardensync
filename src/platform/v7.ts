// Opening a GardenSync 7 garden in 9: an export file, or what 7 left in this browser.
//
// The input is untrusted, so every record is checked on its own; a bad one is skipped and reported.
// Nothing here throws, writes to storage or changes the old save.
//
// v7 drew on a canvas at 40 px to the foot, with a bed's x/y at the top-left of its box. The long side
// ran across, or down when the bed was flagged `vertical`, and its plants' places are as seen on screen
// either way. The oldest saves have no flag; there a plant past the short side gives it away. Each plant was one marker about half a foot
// wide on a half-foot grid, x/y at the marker's top-left. A marker of a big plant was that plant. A
// marker of carrots was a half-foot square of carrots, so those come across as ground sown at the usual
// spacing, and markers that touch become one patch.
import * as v from 'valibot';
import { isIsoDate } from '../domain/dates';
import { PLANTS } from '../domain/plants/library';
import { bedFromPreset, presetById } from '../garden/catalog';
import { eastCanton, newPlanting } from '../garden/home';
import { GardenSchema, SCHEMA, type Bed, type Garden, type Planting } from '../garden/model';
import { WALL } from '../garden/shapes';
import { crop } from '../science/body';
import { standAt } from '../science/fit';
import { clamp, cut, idMaker, nearestSize, plural, quarter, type Brought } from './v8';

export const V7_KEY = 'gardensync_state';
/** Inches to a canvas pixel. */
const IN = 12 / 40;
const MARK = 20 * IN;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' && x.trim() && Number.isFinite(+x) ? +x : null);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
/** v7 stored names with the HTML escapes still in them. */
const words = (x: unknown): string => (typeof x === 'string' ? x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&').trim() : '');

/** v7 container types: the v9 preset, and the size in feet 7 fell back on. */
const TYPES: Record<string, [preset: string, w: number, h: number]> = {
  'raised-bed': ['wood-bed', 10, 5], planter: ['planter-box', 4, 1], 'in-ground': ['row', 12, 6], 'window-box': ['window-box', 3, 0.5],
  'pot-round': ['clay-pot', 1.5, 0], 'grow-bag': ['grow-bag', 1.5, 0], 'potato-tower': ['big-pot', 2, 0],
};

/** v7 ids that are called something else now. Ids that did not change need no entry. */
const NOW: Record<string, string> = {
  'green-beans': 'bush-bean', corn: 'sweet-corn', peas: 'pea', cantaloupe: 'melon', chive: 'chives', 'collard-greens': 'collards', 'butternut-squash': 'winter-squash', 'sweet-peas': 'sweet-pea',
};
/** The seed packets v7 knew by name: the plant each one is, its name, and its days to harvest. */
const PACKETS: Record<string, [plant: string, variety: string, days: number]> = {
  'tomato-cherokee-purple': ['tomato', 'Cherokee Purple', 82], 'tomato-red-brandywine': ['tomato', 'Red Brandywine', 90], 'tomato-roma': ['tomato', 'Roma', 80],
  'tomato-better-boy': ['tomato', 'Better Boy', 80], 'tomato-mortgage-lifter': ['tomato', 'Mortgage Lifter', 82], 'onion-evergreen-bunching': ['scallion', 'Evergreen Bunching', 60],
  'carrot-chantenay': ['carrot', 'Chantenay', 70], 'beet-bulls-blood': ['beet', "Bull's Blood", 46], 'beet-early-wonder': ['beet', 'Early Wonder', 60], 'pumpkin-big-max': ['pumpkin', 'Big Max', 120],
  'watermelon-crimson-sweet': ['watermelon', 'Crimson Sweet', 80], 'watermelon-petite-yellow': ['watermelon', 'Petite Yellow', 72], 'watermelon-dixie-queen': ['watermelon', 'Dixie Queen', 85],
  'cantaloupe-hearts-of-gold': ['melon', 'Hearts of Gold', 90], 'cantaloupe-delicious-51': ['melon', 'Delicious 51', 80], 'squash-cocozelle': ['zucchini', 'Cocozelle', 50],
  'cucumber-national-pickling': ['cucumber', 'National Pickling', 55], 'cowpeas-california-blackeye': ['bush-bean', 'California Blackeye cowpea', 80], 'lettuce-lolla-rossa': ['lettuce', 'Lolla Rossa', 50],
  'pea-early-frosty': ['pea', 'Early Frosty', 62], 'pea-lincoln': ['pea', 'Lincoln', 62], 'arugula-roquette': ['arugula', 'Roquette', 40], 'spinach-america': ['spinach', 'America', 50],
  'dill-mammoth': ['dill', 'Mammoth', 67], 'basil-sweet': ['basil', 'Sweet', 85], 'parsley-flat-italian': ['parsley', 'Flat Italian', 75], 'marigold-crackerjack': ['marigold', 'Crackerjack', 52],
  'marigold-french-dwarf': ['marigold', 'French Double Dwarf', 52], 'zinnia-california-giants': ['zinnia', 'California Giants', 47], 'zinnia-state-fair': ['zinnia', 'State Fair', 47],
  'nasturtium-alaska': ['nasturtium', 'Alaska', 36], 'nasturtium-tall-single': ['nasturtium', 'Tall Single', 36],
};

interface Known { plantId: string; variety?: string; days?: number }

/** The library plant a gardener's own seed is named after: "Tomato - Sungold" is a tomato. */
function namedAfter(name: string): string | null {
  const low = ` ${name.toLowerCase().replace(/[^a-z]+/g, ' ')} `;
  let best: string | null = null, len = 0;
  for (const p of PLANTS) {
    const n = p.name.toLowerCase();
    if (n.length > len && (low.includes(` ${n} `) || low.includes(` ${n}s `)) && crop(p.id)) { best = p.id; len = n.length; }
  }
  return best;
}
function known(id: string, seeds: Map<string, Obj>): Known | null {
  const pack = PACKETS[id];
  if (pack) return { plantId: pack[0], variety: pack[1], days: pack[2] };
  const now = NOW[id] ?? id;
  if (crop(now)) return { plantId: now };
  const own = seeds.get(id);
  const name = words(own?.name);
  const after = name ? namedAfter(name) : null;
  if (!after) return null;
  const days = num(own!.daysToHarvest);
  return { plantId: after, variety: cut(name.split(/ [-:] /).at(-1)!, 60), ...(days !== null && days >= 10 && days <= 2000 ? { days: Math.round(days) } : {}) };
}

function bedFrom(c: Obj, id: string): Bed | null {
  const type = TYPES[String(c.type)];
  const x = num(c.canvasX), y = num(c.canvasY);
  if (!type || x === null || y === null) return null;
  const feet = (n: number) => clamp(quarter(n * 12), 4, 2400);
  const round = type[2] === 0;
  const a = round ? feet(num(c.diameter) ?? type[1]) : feet(num(c.w) ?? type[1]), b = round ? a : feet(num(c.h) ?? type[2]);
  const w = Math.max(a, b), l = Math.min(a, b), ys = list(c.plants).map((p) => (isObj(p) ? num(p.y) ?? 0 : 0));
  const upright = !round && (c.vertical === true || (c.vertical !== false && Math.max(0, ...ys) * IN >= l));
  const preset = presetById(round && type[0] === 'clay-pot' && w > 22 ? 'big-pot' : type[0]);
  const bed = bedFromPreset(preset, nearestSize(preset, w, l), { x: 0, y: 0 }, id, cut(words(c.name), 60) || preset.label);
  const note = words(c.notes);
  return {
    ...bed, w: upright ? l : w, l: upright ? w : l,
    x: clamp(quarter(x * IN + (upright ? l : w) / 2), -12_000, 12_000), y: clamp(quarter(y * IN + (upright ? w : l) / 2), -12_000, 12_000),
    ...(note ? { note: cut(note, 2000) } : {}),
  };
}

interface Patch { x: number; y: number; w: number; l: number }
/** Markers on the half-foot grid, gathered into as few rectangles as it takes to cover just them. */
function patches(marks: [number, number][]): Patch[] {
  const left = new Set(marks.map(([c, r]) => `${c},${r}`));
  const out: Patch[] = [];
  for (const [c, r] of [...marks].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    if (!left.has(`${c},${r}`)) continue;
    let w = 1, l = 1;
    while (left.has(`${c + w},${r}`)) w++;
    const row = (y: number) => Array.from({ length: w }, (_, i) => `${c + i},${y}`);
    while (row(r + l).every((k) => left.has(k))) l++;
    for (let y = r; y < r + l; y++) row(y).forEach((k) => left.delete(k));
    out.push({ x: (c + w / 2) * MARK, y: (r + l / 2) * MARK, w: w * MARK, l: l * MARK });
  }
  return out;
}

function containersOf(data: Obj): unknown[] | null {
  const state = isObj(data.state) ? data.state : data;
  if (Array.isArray(state.containers)) return state.containers;
  if (!Array.isArray(state.beds) || !state.beds.every(Array.isArray)) return null;
  // The very first saves: four beds as bare lists of plants, with names and sizes kept beside them.
  return state.beds.map((plants, i) => {
    const size = list(data.bedSizes)[i];
    return { type: 'raised-bed', name: list(data.bedNames)[i] ?? `Bed ${i + 1}`, canvasX: 50 + (i % 2) * 450, canvasY: 50 + Math.floor(i / 2) * 280, w: isObj(size) ? size.w : 5, h: isObj(size) ? size.h : 10, plants };
  });
}

function convert(data: unknown, year: number): Brought | null {
  if (!isObj(data)) return null;
  const containers = containersOf(data);
  if (!containers) return null;
  const left: string[] = [];
  const seeds = new Map<string, Obj>();
  for (const s of [...list(data.customSeeds), ...list(data.customPlants)]) if (isObj(s) && typeof s.id === 'string') seeds.set(s.id, s);
  const bedId = idMaker('b'), plantingId = idMaker('p');
  const beds: Bed[] = [], plantings: Planting[] = [];
  const strange = new Set<string>();
  let lostBeds = 0;
  for (const c of containers) {
    const bed = isObj(c) && beds.length < 200 ? bedFrom(c, bedId(typeof c.id === 'string' ? c.id : '')) : null;
    if (!bed) { lostBeds++; continue; }
    beds.push(bed);
    const wall = WALL[bed.material], round = bed.shape === 'round';
    const groups = new Map<string, { is: Known; marks: [number, number][] }>();
    for (const p of list((c as Obj).plants)) {
      if (!isObj(p) || typeof p.plantId !== 'string') continue;
      const is = known(p.plantId, seeds);
      if (!is) { strange.add(words(seeds.get(p.plantId)?.name) || p.plantId.replace(/-/g, ' ')); continue; }
      const g = groups.get(p.plantId) ?? { is, marks: [] };
      // A damaged file can say anything: the biggest bed there is measures 8,000 of its pixels.
      g.marks.push([clamp(num(p.x) ?? 0, 0, 8000), clamp(num(p.y) ?? 0, 0, 8000)]);
      groups.set(p.plantId, g);
    }
    const alone = groups.size === 1 && [...groups.values()][0]!.marks.length === 1;
    for (const { is, marks } of groups.values()) {
      const space = crop(is.plantId)!.body.spacingIn;
      const own = { plantId: is.plantId, spacing: space };
      const put = (x: number, y: number, w: number, l: number) => {
        if (plantings.length >= 3000) return;
        plantings.push(newPlanting(is.plantId, bed.id, x, y, w, l, year, { id: plantingId(''), ...is }));
      };
      // The soil inside the walls; for a round pot, the square that fits in it.
      const hw = round ? (bed.w / 2 - wall) * Math.SQRT1_2 : bed.w / 2 - wall, hl = round ? hw : bed.l / 2 - wall;
      if (space <= 6) {
        for (const q of patches(marks.map(([x, y]) => [Math.round(x / 20), Math.round(y / 20)]))) {
          const w = Math.max(1, quarter(Math.min(q.w, hw * 2))), l = Math.max(1, quarter(Math.min(q.l, hl * 2)));
          put(quarter(clamp(q.x - bed.w / 2, -hw + w / 2, hw - w / 2)), quarter(clamp(q.y - bed.l / 2, -hl + l / 2, hl - l / 2)), w, l);
        }
      } else {
        const w = Math.max(4, Math.min(space, hw * 2)), l = Math.max(4, Math.min(space, hl * 2));
        for (const [x, y] of marks) {
          const [sx, sy] = alone && round ? [0, 0] : standAt(bed, { ...own, w, l }, (x + 20) * IN - bed.w / 2, (y + 20) * IN - bed.l / 2);
          put(sx, sy, w, l);
        }
      }
    }
  }
  if (lostBeds) left.push(`${plural(lostBeds, 'bed')} could not be read and ${lostBeds === 1 ? 'was' : 'were'} left out.`);
  if (strange.size) left.push(`These plants are not in this version and were left out: ${[...strange].slice(0, 8).join(', ')}.`);

  const picked: Garden['picked'] = [];
  const pickId = idMaker('h');
  for (const h of list(data.harvests)) {
    if (!isObj(h) || picked.length >= 5000) continue;
    const is = known(String(h.plantId), seeds), on = String(h.date ?? '').slice(0, 10), lb = num(h.weight);
    if (is && isIsoDate(on)) picked.push({ id: pickId(''), plantId: is.plantId, on, ...(lb !== null && lb > 0 ? { oz: Math.round(lb * 1600) / 100 } : {}) });
  }
  // 7 measured from the corner of its canvas. Here the yard is laid out around its middle.
  const sides = beds.flatMap((b) => [[b.x - b.w / 2, b.y - b.l / 2], [b.x + b.w / 2, b.y + b.l / 2]] as const);
  const mid = (i: 0 | 1) => (sides.length ? Math.round((Math.min(...sides.map((s) => s[i])) + Math.max(...sides.map((s) => s[i]))) / 2) : 0);
  const mx = mid(0), my = mid(1);
  for (const b of beds) { b.x -= mx; b.y -= my; }

  const g = v.safeParse(GardenSchema, {
    schema: SCHEMA, id: 'g-v7', name: 'My garden', north: 0, year, climate: eastCanton(), beds, props: [], plantings, done: {}, picked, people: 2,
  });
  return g.success ? { garden: g.output, beds: beds.length, plantings: plantings.length, left } : null;
}

/** Accepts a parsed v7 export file. Never throws. */
export function fromV7(raw: unknown, year: number): Brought | null {
  try { return convert(raw, year); } catch { return null; }
}

/** The v7 garden saved in this browser. Never throws and never writes. */
export function readV7(kv: Pick<Storage, 'getItem'>, year: number): Brought | null {
  const read = (k: string): unknown => { try { return JSON.parse(kv.getItem(k) ?? 'null'); } catch { return null; } };
  const state = read(V7_KEY);
  if (!state) return null;
  const b = fromV7({ state, bedNames: read('gardensync_bed_names'), bedSizes: read('gardensync_bed_sizes'), harvests: read('gardensync_harvests'), customSeeds: read('gardenSyncCustomPlants') }, year);
  return b && b.garden.beds.length ? b : null;
}
