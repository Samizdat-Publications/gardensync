// Opening a GardenSync 8 garden in 9. Version 8 saved in this browser under V8_KEY, and 9 lives on
// the same origin, so the garden is already here: this only reads it and turns it into a v9 document.
//
// The input is untrusted and may be damaged, so each record is checked on its own: one bad record is
// reported and skipped, and the rest of the garden still comes across. Nothing here throws, writes to
// storage or changes the old save.
//
// v8 measured in cm, with a grid bed's x/y at the top-left of its footprint and plantings as squares.
// v9 measures in inches, with a bed's x/y at its centre and plantings as patches around that centre.
// Both turn a bed clockwise on screen, so a patch keeps its place in the bed's own coordinates.
import * as v from 'valibot';
import { isIsoDate } from '../domain/dates';
import { PLANTS_BY_ID } from '../domain/plants/library';
import { BED_PRESETS, bedFromPreset, presetById, type BedPreset } from '../garden/catalog';
import { eastCanton, usualMethod } from '../garden/home';
import {
  AnchorSchema, GardenSchema, METHODS, SCHEMA, TownSchema,
  type Anchor, type Bed, type Garden, type Planting, type Town,
} from '../garden/model';
import { WALL } from '../garden/shapes';
import { patchGrid } from '../garden/site';
import { crop } from '../science/body';

export const V8_KEY = 'gardensync.v8.doc';

export interface Brought {
  garden: Garden;
  beds: number;
  plantings: number;
  /** Plain sentences about anything that could not come across. */
  left: string[];
}

const CM_PER_IN = 2.54;
const G_PER_OZ = 28.349523125;

// ---- Loose shapes of what we read: only the fields we use --------------------------------------

const Num = v.pipe(v.number(), v.finite());
const Text = v.optional(v.fallback(v.string(), ''), '');
const List = v.optional(v.fallback(v.array(v.unknown()), []), []);

const DocIn = v.object({
  schemaVersion: v.literal(1),
  gardens: v.array(v.unknown()),
  settings: v.optional(v.fallback(v.object({ activeGardenId: v.optional(v.unknown()) }), {}), {}),
});
const GardenIn = v.object({
  id: Text,
  name: Text,
  createdAt: Text,
  cellCm: v.optional(v.fallback(v.picklist([30.48, 30]), 30.48), 30.48),
  climate: v.optional(v.unknown()),
  containers: List,
  plantings: List,
  series: List,
  harvests: List,
  journal: List,
  customPlants: List,
  taskState: v.optional(v.unknown()),
  legacy: v.optional(v.unknown()),
});

const Squares = v.pipe(Num, v.integer(), v.minValue(1), v.maxValue(200));
const GridIn = v.object({
  id: v.string(),
  form: v.literal('grid'),
  kind: Text,
  name: Text,
  x: Num,
  y: Num,
  cols: Squares,
  rows: Squares,
  rotation: v.optional(v.fallback(Num, 0), 0),
  notes: Text,
});
const VesselIn = v.object({
  id: v.string(),
  form: v.literal('vessel'),
  kind: Text,
  name: Text,
  x: Num,
  y: Num,
  diameterCm: v.pipe(Num, v.minValue(1)),
  litres: v.optional(v.fallback(v.pipe(Num, v.minValue(0)), 0), 0),
  notes: Text,
});
const ContainerIn = v.variant('form', [GridIn, VesselIn]);

const Square = v.pipe(Num, v.integer());
const PlantingIn = v.object({
  id: Text,
  containerId: v.string(),
  plantId: v.string(),
  cells: v.optional(v.fallback(v.nullable(v.object({ col: Square, row: Square, w: Square, h: Square })), null)),
  count: v.optional(v.fallback(v.pipe(Num, v.integer(), v.minValue(0), v.maxValue(10_000)), 0), 0),
  method: v.optional(v.unknown()),
  anchor: v.optional(v.unknown()),
  actual: v.optional(
    v.fallback(
      v.object({
        startedIndoors: v.optional(v.unknown()),
        bedIn: v.optional(v.unknown()),
        ended: v.optional(v.unknown()),
        failed: v.optional(v.unknown()),
      }),
      {},
    ),
  ),
  notes: Text,
});

const Maturity = v.object({ days: Num, from: v.picklist(['sow', 'transplant']) });
const CustomIn = v.object({
  id: v.string(),
  name: Text,
  parent: v.optional(v.unknown()),
  maturity: v.optional(v.unknown()),
});

const HarvestIn = v.object({
  id: Text,
  plantId: v.string(),
  date: v.string(),
  grams: v.optional(v.unknown()),
  count: v.optional(v.unknown()),
  note: v.optional(v.unknown()),
});

// ---- Small helpers ------------------------------------------------------------------------------

export const quarter = (n: number) => Math.round(n * 4) / 4;
const inches = (cm: number) => cm / CM_PER_IN;
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Cut to a length without splitting a character in two. */
export function cut(text: string, max: number): string {
  let out = '';
  for (const ch of text) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Keeps an old id when v9 accepts it and it is not taken, otherwise makes a new one. */
export function idMaker(prefix: string): (old: string) => string {
  const taken = new Set<string>();
  let n = 0;
  return (old) => {
    let id = old;
    while (!/^[A-Za-z0-9_-]{1,48}$/.test(id) || taken.has(id)) id = `${prefix}-v8-${++n}`;
    taken.add(id);
    return id;
  };
}

// ---- Beds ---------------------------------------------------------------------------------------

/** The preset size nearest to these sides, either way round. Only its height is borrowed. */
export function nearestSize(p: BedPreset, w: number, l: number): number {
  const off = (s: { w: number; l: number }) =>
    Math.abs(Math.max(s.w, s.l) - Math.max(w, l)) + Math.abs(Math.min(s.w, s.l) - Math.min(w, l));
  let best = 0;
  p.sizes.forEach((s, i) => {
    if (off(s) < off(p.sizes[best]!)) best = i;
  });
  return best;
}

// A v8 trough is a rectangle of squares; a stock tank's round ends would cut its corner squares off.
const GRID_PRESET: Record<string, string> = {
  'raised-bed': 'wood-bed', 'in-ground': 'row', planter: 'planter-box', 'window-box': 'window-box', trough: 'planter-box',
};

function gridBed(c: v.InferOutput<typeof GridIn>, id: string, cellCm: number): Bed {
  const turn = (((Math.round(c.rotation / 90) * 90) % 360) + 360) % 360;
  const side = turn === 90 || turn === 270;
  const w = inches(c.cols * cellCm);
  const l = inches(c.rows * cellCm);
  const cx = inches(c.x) + (side ? l : w) / 2;
  const cy = inches(c.y) + (side ? w : l) / 2;
  const preset = presetById(GRID_PRESET[c.kind] ?? BED_PRESETS[0]!.id);
  const bed = bedFromPreset(preset, nearestSize(preset, w, l), { x: 0, y: 0 }, id, cut(c.name, 60) || 'Bed');
  delete bed.arm;
  return {
    ...bed,
    x: clamp(quarter(cx), -12_000, 12_000),
    y: clamp(quarter(cy), -12_000, 12_000),
    rot: turn,
    w: clamp(quarter(w), 1, 2400),
    l: clamp(quarter(l), 1, 2400),
    ...(c.notes ? { note: cut(c.notes, 2000) } : {}),
  };
}

function vesselBed(c: v.InferOutput<typeof VesselIn>, id: string): Bed {
  const d = clamp(quarter(inches(c.diameterCm)), 1, 2400);
  const presetId =
    c.kind === 'bucket' ? 'bucket' : c.kind === 'grow-bag' ? 'grow-bag' : c.kind === 'tower' || d > 22 ? 'big-pot' : 'clay-pot';
  const preset = presetById(presetId);
  const material = c.kind === 'tower' ? 'plastic' : preset.material;
  const size = nearestSize(preset, d, d);
  const bed = bedFromPreset(preset, size, { x: 0, y: 0 }, id, cut(c.name, 60) || 'Pot', material);
  // v8 knew the soil volume but not the height, so work the height back from the volume.
  const r = Math.max(0.5, d / 2 - WALL[material]);
  const t = material === 'terracotta' ? 0.78 : material === 'glazed' ? 0.8 : material === 'bucket' ? 0.88 : material === 'plastic' ? 0.82 : 1;
  const depth = (c.litres * 61.0237 * 3) / (Math.PI * r * r * (1 + t + t * t));
  const h = c.litres > 0 ? clamp(quarter(depth + (depth > 13 ? 2 : 1)), 4, 60) : bed.h;
  return {
    ...bed,
    x: clamp(quarter(inches(c.x)), -12_000, 12_000),
    y: clamp(quarter(inches(c.y)), -12_000, 12_000),
    w: d,
    l: d,
    h,
    ...(c.notes ? { note: cut(c.notes, 2000) } : {}),
  };
}

// ---- Patches ------------------------------------------------------------------------------------

interface Patch {
  x: number;
  y: number;
  w: number;
  l: number;
}

/** One side of a patch from two edges, both pulled in to the quarter inch. */
function span(lo: number, hi: number): [centre: number, size: number] {
  const a = Math.ceil(lo * 4 - 1e-6);
  let n = Math.floor(hi * 4 + 1e-6) - a;
  n -= n % 2; // keeps the centre on a quarter inch too
  n = Math.max(4, n);
  return [(a + n / 2) / 4, n / 4];
}

/** The squares of a grid planting, trimmed to the soil inside the walls so no plant sits in a board. */
function gridPatch(bed: Bed, cells: { col: number; row: number; w: number; h: number } | null | undefined, cols: number, rows: number, cellCm: number): Patch {
  const col = cells ? clamp(cells.col, 0, cols - 1) : 0;
  const row = cells ? clamp(cells.row, 0, rows - 1) : 0;
  const cw = cells ? clamp(cells.w, 1, cols - col) : cols;
  const ch = cells ? clamp(cells.h, 1, rows - row) : rows;
  const side = (at: number, n: number, of: number, outer: number): [number, number] => {
    const cell = inches(cellCm);
    const half = (of * cell) / 2;
    const soil = Math.max(0.5, outer / 2 - WALL[bed.material]);
    return span(Math.max(at * cell - half, -soil), Math.min((at + n) * cell - half, soil));
  };
  const [x, w] = side(col, cw, cols, bed.w);
  const [y, l] = side(row, ch, rows, bed.l);
  return { x, y, w, l };
}

/** Pots had no squares: share the square that fits inside the rim between the crops in the pot. */
function potPatch(bed: Bed, i: number, n: number): Patch {
  const inner = Math.max(0.5, bed.w / 2 - WALL[bed.material]) * Math.SQRT2;
  const across = Math.ceil(Math.sqrt(n));
  const down = Math.ceil(n / across);
  const w = Math.max(1, Math.floor((inner / across) * 4) / 4);
  const l = Math.max(1, Math.floor((inner / down) * 4) / 4);
  return {
    x: quarter(-inner / 2 + ((i % across) + 0.5) * (inner / across)),
    y: quarter(-inner / 2 + (Math.floor(i / across) + 0.5) * (inner / down)),
    w,
    l,
  };
}

/**
 * Keeps the gardener's own number of plants. The library spacing is left alone when it already gives
 * that number. Otherwise a spacing of their own does it, and where no spacing can (two plants in one
 * square) the patch is narrowed inside its old edges as well.
 */
function fitCount(patch: Patch, count: number, usual: number): { patch: Patch; spacing?: number; holds: number } {
  const holds = (s: number, w = patch.w, l = patch.l) => {
    const g = patchGrid(w, l, s);
    return g.nx * g.ny;
  };
  if (count < 1 || holds(usual) === count) return { patch, holds: holds(usual) };

  // Each change in the grid happens where a side divides evenly, so only those spacings need trying.
  let best = usual;
  for (let k = 1; k <= Math.min(count, 400) + 1; k++) {
    for (const side of [patch.w, patch.l]) {
      const s = Math.floor(((side + 0.5) / k) * 1000 - 1) / 1000;
      if (s < 0.5 || s > 240) continue;
      const miss = Math.abs(holds(s) - count) - Math.abs(holds(best) - count);
      if (miss < 0 || (miss === 0 && best !== usual && s > best)) best = s;
    }
  }
  if (holds(best) === count) return { patch, spacing: best, holds: count };

  // nx by ny plants, with the most room each that the patch allows.
  let room = 0;
  let across = 0;
  for (let nx = 1; nx <= count; nx++) {
    if (count % nx) continue;
    const s = Math.floor(Math.min(patch.w / nx, patch.l / (count / nx), 240) * 1000) / 1000;
    if (s > room) [room, across] = [s, nx];
  }
  if (room >= 0.75) {
    const w = Math.max(1, Math.ceil(across * room * 4) / 4);
    const l = Math.max(1, Math.ceil((count / across) * room * 4) / 4);
    if (holds(room, w, l) === count) return { patch: { ...patch, w, l }, spacing: room, holds: count };
  }
  return best === usual ? { patch, holds: holds(usual) } : { patch, spacing: best, holds: holds(best) };
}

// ---- Plants -------------------------------------------------------------------------------------

interface Known {
  plantId: string;
  variety?: string;
  days?: number;
}

/**
 * Which v9 plant an old plant id means. A gardener's own variety of a library plant comes across as
 * that plant with the variety's name; a plant of their own with nothing to stand in for it does not.
 */
function knownPlant(id: string, customs: Map<string, v.InferOutput<typeof CustomIn>>): Known | null {
  if (crop(id)) return { plantId: id };
  const own = customs.get(id);
  let parent = own?.parent;
  for (let depth = 0; depth < 5 && typeof parent === 'string'; depth++) {
    const c = crop(parent);
    if (c) {
      const m = v.safeParse(Maturity, own!.maturity);
      // Days to maturity only mean the same thing when both are counted from the same step.
      const days = m.success && m.output.from === c.plant.maturity.from ? Math.round(m.output.days) : null;
      return {
        plantId: parent,
        ...(own!.name ? { variety: cut(own!.name, 60) } : {}),
        ...(days !== null && days >= 10 && days <= 2000 && days !== c.plant.maturity.days ? { days } : {}),
      };
    }
    parent = customs.get(parent)?.parent;
  }
  return null;
}

function actualDates(a: v.InferOutput<typeof PlantingIn>['actual']): Planting['actual'] {
  if (!a) return undefined;
  const out: NonNullable<Planting['actual']> = {};
  for (const key of ['startedIndoors', 'bedIn', 'ended'] as const) {
    const d = a[key];
    if (typeof d === 'string' && isIsoDate(d)) out[key] = d;
  }
  if (typeof a.failed === 'boolean') out.failed = a.failed;
  return Object.keys(out).length ? out : undefined;
}

// ---- Town and year ------------------------------------------------------------------------------

function town(raw: unknown, left: string[]): Town {
  const p = v.safeParse(TownSchema, raw);
  if (!p.success) {
    left.push(
      raw === null || raw === undefined
        ? 'No town was saved with your garden, so it is set to East Canton, Ohio. Change it if you garden somewhere else.'
        : 'Your town and frost dates could not be read, so the garden is set to East Canton, Ohio. Please set your town again.',
    );
    return eastCanton();
  }
  const t = p.output;
  const here = eastCanton();
  const near =
    t.place && here.place && Math.abs(t.place.lat - here.place.lat) <= 0.12 && Math.abs(t.place.lon - here.place.lon) <= 0.12;
  if (t.daily || !near) return t;
  // Near home the built-in town knows more. Dates the gardener typed or moved are theirs, so keep them.
  return t.source === 'manual' || t.adjustedDays ? { ...t, daily: here.daily } : here;
}

/** The season being planned: the latest one with spring or fall crops, else the best date we have. */
function planYear(anchors: Anchor[], createdAt: string, savedAt: string): number {
  const autos = anchors.flatMap((a) => (a.kind === 'auto' ? [a] : []));
  const main = autos.filter((a) => a.window === 'spring' || a.window === 'fall');
  const seasons = (main.length ? main : autos).map((a) => a.season);
  for (const a of anchors) if (!seasons.length && a.kind === 'pinned') seasons.push(Number(a.bedIn.slice(0, 4)));
  if (seasons.length) return clamp(Math.max(...seasons), 1900, 2200);
  const from = [createdAt, savedAt].map((s) => Number(s.slice(0, 4))).find((y) => y >= 1900 && y <= 2200);
  return from ?? new Date().getUTCFullYear();
}

// ---- The conversion -----------------------------------------------------------------------------

/** The v8 document inside a storage envelope, a downloaded copy, or on its own. */
function findDoc(raw: unknown): { doc: v.InferOutput<typeof DocIn>; savedAt: string } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const wrapped = 'doc' in o;
  // A wrapper from some other version is not ours to guess at.
  if (wrapped && o.schemaVersion !== 1) return null;
  const doc = v.safeParse(DocIn, wrapped ? o.doc : o);
  if (!doc.success) return null;
  const at = o.savedAt ?? o.exportedAt;
  return { doc: doc.output, savedAt: typeof at === 'string' ? at : '' };
}

function convert(raw: unknown): Brought | null {
  const found = findDoc(raw);
  if (!found) return null;
  const left: string[] = [];

  // v9 holds one garden: the one that was open, else the first with something in it.
  const gardens = found.doc.gardens.flatMap((g) => {
    const p = v.safeParse(GardenIn, g);
    return p.success ? [p.output] : [];
  });
  const old =
    gardens.find((g) => g.id === found.doc.settings.activeGardenId) ?? gardens.find((g) => g.containers.length > 0) ?? gardens[0];
  if (!old) return null;
  for (const g of gardens) {
    if (g !== old && g.containers.length > 0) {
      left.push(`Only one garden could be opened. "${cut(g.name, 60) || 'Another garden'}" was not brought over.`);
    }
  }

  const beds: Bed[] = [];
  const bedId = idMaker('b');
  const homes = new Map<string, { bed: Bed; grid: v.InferOutput<typeof GridIn> | null }>();
  let lostBeds = 0;
  for (const item of old.containers) {
    const p = v.safeParse(ContainerIn, item);
    if (!p.success || beds.length >= 200) {
      lostBeds++;
      continue;
    }
    const c = p.output;
    const id = bedId(c.id);
    const bed = c.form === 'grid' ? gridBed(c, id, old.cellCm) : vesselBed(c, id);
    beds.push(bed);
    if (!homes.has(c.id)) homes.set(c.id, { bed, grid: c.form === 'grid' ? c : null });
    if (c.form === 'vessel' && c.kind === 'tower') {
      left.push(`"${bed.name}" was a planting tower. It is now a round planter of the same width, without the stacked pockets.`);
    }
  }
  if (lostBeds) left.push(`${plural(lostBeds, 'bed or pot', 'beds or pots')} could not be read and ${lostBeds === 1 ? 'was' : 'were'} left out.`);

  const customs = new Map<string, v.InferOutput<typeof CustomIn>>();
  for (const item of old.customPlants) {
    const p = v.safeParse(CustomIn, item);
    if (p.success) customs.set(p.output.id, p.output);
  }
  /** A name to show the gardener for a plant v9 does not have. */
  const nameOf = (id: string) => cut(customs.get(id)?.name || PLANTS_BY_ID.get(id)?.name || id, 60);

  const readable: v.InferOutput<typeof PlantingIn>[] = [];
  let lostPlantings = 0;
  const unknown = new Map<string, number>();
  for (const item of old.plantings) {
    const p = v.safeParse(PlantingIn, item);
    if (!p.success || !homes.has(p.output.containerId) || readable.length >= 3000) lostPlantings++;
    else if (!knownPlant(p.output.plantId, customs)) unknown.set(p.output.plantId, (unknown.get(p.output.plantId) ?? 0) + 1);
    else readable.push(p.output);
  }
  for (const [id, n] of unknown) {
    left.push(`${nameOf(id)} is not in the new plant list, so ${plural(n, 'planting')} of it ${n === 1 ? 'was' : 'were'} left out.`);
  }

  const inPot = new Map<string, number>();
  for (const p of readable) inPot.set(p.containerId, (inPot.get(p.containerId) ?? 0) + 1);
  const potNext = new Map<string, number>();

  const plantingId = idMaker('p');
  const plantingIds = new Map<string, string>();
  const drafts: { planting: Omit<Planting, 'anchor'>; anchor: Anchor | null }[] = [];
  for (const p of readable) {
    const { bed, grid } = homes.get(p.containerId)!;
    const known = knownPlant(p.plantId, customs)!;
    let patch: Patch;
    if (grid) patch = gridPatch(bed, p.cells, grid.cols, grid.rows, old.cellCm);
    else {
      const i = potNext.get(p.containerId) ?? 0;
      potNext.set(p.containerId, i + 1);
      patch = potPatch(bed, i, inPot.get(p.containerId)!);
    }
    const fit = fitCount(patch, p.count, crop(known.plantId)!.body.spacingIn);
    if (p.count > 0 && fit.holds !== p.count) {
      left.push(`${nameOf(known.plantId)} in "${bed.name}" had ${plural(p.count, 'plant')} and now shows ${fit.holds}.`);
    }
    const id = plantingId(p.id);
    plantingIds.set(p.id, id);
    const anchor = v.safeParse(AnchorSchema, p.anchor);
    const actual = actualDates(p.actual);
    drafts.push({
      planting: {
        id,
        bedId: bed.id,
        ...known,
        ...fit.patch,
        ...(fit.spacing !== undefined ? { spacing: fit.spacing } : {}),
        method: METHODS.find((m) => m === p.method) ?? usualMethod(known.plantId),
        ...(actual ? { actual } : {}),
        ...(p.notes ? { note: cut(p.notes, 2000) } : {}),
      },
      anchor: anchor.success ? anchor.output : null,
    });
  }

  const year = planYear(drafts.flatMap((d) => (d.anchor ? [d.anchor] : [])), old.createdAt, found.savedAt);
  let undated = 0;
  const plantings: Planting[] = drafts.map((d) => {
    if (d.anchor) return { ...d.planting, anchor: d.anchor };
    undated++;
    return { ...d.planting, anchor: { kind: 'auto', window: 'spring', season: year, offsetDays: 0 } };
  });
  if (undated) left.push(`${plural(undated, 'planting')} had dates that could not be read and will follow the usual spring dates.`);
  if (lostPlantings) {
    left.push(`${plural(lostPlantings, 'planting')} could not be read or had no bed, and ${lostPlantings === 1 ? 'was' : 'were'} left out.`);
  }

  const picked: Garden['picked'] = [];
  const pickId = idMaker('h');
  let lostPicks = 0;
  let pickNotes = 0;
  for (const item of old.harvests) {
    const p = v.safeParse(HarvestIn, item);
    const known = p.success ? knownPlant(p.output.plantId, customs) : null;
    if (!p.success || !known || !isIsoDate(p.output.date) || picked.length >= 5000) {
      lostPicks++;
      continue;
    }
    const h = p.output;
    const grams = typeof h.grams === 'number' && Number.isFinite(h.grams) && h.grams >= 0 ? h.grams : null;
    const count = typeof h.count === 'number' && Number.isInteger(h.count) && h.count >= 0 ? h.count : null;
    if (typeof h.note === 'string' && h.note) pickNotes++;
    picked.push({
      id: pickId(h.id),
      plantId: known.plantId,
      on: h.date,
      ...(grams !== null ? { oz: Math.round((grams / G_PER_OZ) * 100) / 100 } : {}),
      ...(count !== null ? { count } : {}),
    });
  }
  if (lostPicks) left.push(`${plural(lostPicks, 'harvest record')} could not be brought over.`);
  if (pickNotes) left.push(`Notes written on ${plural(pickNotes, 'harvest record')} were not brought over.`);
  if (old.journal.length) {
    left.push(`${plural(old.journal.length, 'journal entry', 'journal entries')} could not be brought over.`);
  }
  if (old.series.length) left.push('Your repeat sowings came across as separate plantings and are no longer linked to each other.');
  if (typeof old.taskState === 'object' && old.taskState !== null && Object.keys(old.taskState).length) {
    left.push('Ticks on your to-do list were not brought over.');
  }
  if (old.legacy !== undefined && old.legacy !== null) {
    left.push('Extra records kept from an older GardenSync, such as crews and goals, were not brought over.');
  }

  const climate = town(old.climate, left);
  const garden = v.safeParse(GardenSchema, {
    schema: SCHEMA,
    id: idMaker('g')(old.id),
    name: cut(old.name, 60) || 'My garden',
    north: 0,
    year,
    climate,
    beds,
    props: [],
    plantings,
    done: {},
    picked,
    people: 2,
  });
  if (!garden.success) return null;
  return { garden: garden.output, beds: beds.length, plantings: plantings.length, left };
}

/** Accepts the parsed storage envelope, a bare v8 document or a parsed v8 download. Never throws. */
export function fromV8(raw: unknown): Brought | null {
  try {
    return convert(raw);
  } catch {
    return null;
  }
}

/** The v8 garden saved in this browser, converted. Never throws and never writes. */
export function readV8(kv: Pick<Storage, 'getItem'>): Brought | null {
  try {
    const text = kv.getItem(V8_KEY);
    return text === null ? null : fromV8(JSON.parse(text));
  } catch {
    return null;
  }
}
