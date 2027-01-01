// Everything worked out from the garden document: when each planting lives, where each plant stands,
// what casts shade on a given day. Derived, memoised per document, never saved.
import { dayFromParts, dayOfYear, type DayNum } from '../domain/dates';
import { plantingPhases, type PlantingPhases } from '../domain/schedule/project';
import { dailyTemps, seasonRefs } from '../domain/schedule/seasons';
import { FALL_EXTRA_DAYS } from '../domain/schedule/windows';
import { afterGoodDays, goodDays } from '../domain/schedule/warmth';
import { crop, type Crop } from '../science/body';
import { sizeOn, type Life, type Size } from '../science/growth';
import type { Caster } from '../science/shade';
import { sunRays, type SunRay } from '../science/sun';
import type { Bed, Garden, Planting, Prop } from './model';
import { inside, soilDepth, soilOutline, toGarden, type Pt } from './shapes';

export interface Planted {
  planting: Planting;
  crop: Crop;
  bed: Bed;
  spacing: number;
  life: Life;
  phases: PlantingPhases | null;
  /** Bed coordinates of each plant. */
  spots: Pt[];
  /** Ground plane coordinates of each plant. */
  at: Pt[];
}

export interface Site {
  garden: Garden;
  beds: Map<string, Bed>;
  planted: Map<string, Planted>;
  byBed: Map<string, Planted[]>;
}

/** The library plant with this planting's own days to maturity applied. */
function tuned(c: Crop, p: Planting) {
  return p.days ? { ...c.plant, maturity: { ...c.plant.maturity, days: p.days } } : c.plant;
}

export function spacingOf(c: Crop, p?: Pick<Planting, 'spacing'>): number {
  return p?.spacing ?? c.body.spacingIn;
}

/** How many rows and columns of plants a patch holds. */
export function patchGrid(w: number, l: number, spacing: number): { nx: number; ny: number } {
  return { nx: Math.max(1, Math.floor((w + 0.5) / spacing)), ny: Math.max(1, Math.floor((l + 0.5) / spacing)) };
}

/** Where each plant of a patch stands, in bed coordinates, leaving out any that fall outside the soil. */
export function patchSpots(bed: Bed, p: { x: number; y: number; w: number; l: number }, spacing: number): Pt[] {
  const { nx, ny } = patchGrid(p.w, p.l, spacing);
  const poly = soilOutline(bed);
  const out: Pt[] = [];
  const sx = p.w / nx, sy = p.l / ny;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = p.x - p.w / 2 + (i + 0.5) * sx;
      const y = p.y - p.l / 2 + (j + 0.5) * sy;
      if (inside(poly, x, y)) out.push([x, y]);
    }
  return out;
}

const BURIED = new Set(['potato', 'garlic']);
/** When a planting is in the ground. Falls back to a plain summer stay when no window fits. */
export function lifeOf(p: Planting, c: Crop, garden: Garden): { life: Life; phases: PlantingPhases | null } {
  const phases = plantingPhases(p, tuned(c, p), garden.climate);
  const perennial = c.plant.lifecycle === 'perennial' || c.plant.perennial !== undefined;
  // Seed potatoes, cloves and sets go in below the soil, so nothing shows at first.
  const asPlant = p.method !== 'direct' && !(BURIED.has(c.id) || (c.id === 'onion' && p.method === 'plant'));
  if (phases) {
    const life: Life = { in: phases.bedIn, out: phases.bedOut, pick: phases.harvest, perennial, asPlant, potted: p.method === 'bought' };
    const temps = dailyTemps(garden.climate);
    // What lives through a winter is measured in calendar days, cold ones included.
    const late = !perennial && phases.kind !== 'overwinter' && phases.harvest && phases.bedIn > seasonRefs(garden.climate, phases.season).W ? phases.harvest.start - phases.bedIn : 0;
    if (late > FALL_EXTRA_DAYS * 1.5) {
      const k = late / (late - FALL_EXTRA_DAYS);
      life.age = (d) => (d - phases.bedIn) / k;
      life.when = (n) => phases.bedIn + Math.round(n * k);
    } else if (temps && !perennial && phases.kind !== 'overwinter') {
      const memo = new Map<number, DayNum>();
      life.age = (d) => goodDays(c.plant, temps, phases.bedIn, d);
      life.when = (n) => { let d = memo.get(n); if (d === undefined) memo.set(n, (d = afterGoodDays(c.plant, temps, phases.bedIn, n))); return d; };
    }
    return { phases, life };
  }
  const start = dayFromParts(garden.year, 5, 20);
  return { phases: null, life: { in: start, out: perennial ? null : start + 110, pick: null, perennial, asPlant, potted: p.method === 'bought' } };
}

const siteMemo = new WeakMap<Garden, Site>();
// Unchanged plantings keep their worked-out record between documents, so dragging one plant in a
// big garden does not redo the schedule for all of them.
const plantedMemo = new WeakMap<Planting, { bed: Bed; climate: unknown; year: number; out: Planted }>();

export function planted(p: Planting, bed: Bed, garden: Garden): Planted | null {
  const hit = plantedMemo.get(p);
  if (hit && hit.bed === bed && hit.climate === garden.climate && hit.year === garden.year) return hit.out;
  const c = crop(p.plantId);
  if (!c) return null;
  const spacing = spacingOf(c, p);
  const spots = patchSpots(bed, p, spacing);
  const { life, phases } = lifeOf(p, c, garden);
  const out: Planted = { planting: p, crop: c, bed, spacing, life, phases, spots, at: spots.map(([x, y]) => toGarden(bed, x, y)) };
  plantedMemo.set(p, { bed, climate: garden.climate, year: garden.year, out });
  return out;
}

export function siteOf(garden: Garden): Site {
  let s = siteMemo.get(garden);
  if (s) return s;
  const beds = new Map(garden.beds.map((b) => [b.id, b]));
  const all = new Map<string, Planted>();
  const byBed = new Map<string, Planted[]>(garden.beds.map((b) => [b.id, []]));
  for (const p of garden.plantings) {
    const bed = beds.get(p.bedId);
    const one = bed && planted(p, bed, garden);
    if (!one) continue;
    all.set(p.id, one);
    byBed.get(p.bedId)!.push(one);
  }
  siteMemo.set(garden, (s = { garden, beds, planted: all, byBed }));
  return s;
}

const DENSITY: Partial<Record<Prop['what'], number>> = { trellis: 0.12, aframe: 0.15, arch: 0.12, tree: 0.9, railing: 0.4 };
export function propCaster(p: Prop): Caster | null {
  if (p.h < 8) return null;
  const density = DENSITY[p.what] ?? 1;
  if (p.what === 'tree') return { id: p.id, x: p.x, y: p.y, base: 0, h: p.h, r: Math.max(p.w, p.l) / 2, density, clear: Math.min(84, p.h * 0.22) };
  if (p.what === 'barrel') return { id: p.id, x: p.x, y: p.y, base: 0, h: p.h, r: p.w / 2, density };
  return { id: p.id, x: p.x, y: p.y, base: 0, h: p.h, r: 0, density, box: { hx: p.w / 2, hy: p.l / 2, rot: p.rot } };
}

/** One planting as shade casters. Big plants stand alone; a sheet of small ones casts as a low block. */
export function plantingCasters(one: Planted, size: Size): Caster[] {
  if (size.h < 2) return [];
  const { body } = one.crop;
  const base = soilDepth(one.bed);
  const id = one.planting.id;
  if (one.at.length > 6 && size.h < 30) {
    const [x, y] = toGarden(one.bed, one.planting.x, one.planting.y);
    return [{ id, x, y, base, h: size.h, r: 0, density: body.density * 0.9, box: { hx: one.planting.w / 2, hy: one.planting.l / 2, rot: one.bed.rot } }];
  }
  const column = size.h > size.r * 3.2;
  return one.at.map(([x, y]) => ({ id, x, y, base, h: size.h, r: size.r, density: body.density, column }));
}

/** Everything that casts shade on a day. */
export function castersOn(site: Site, day: DayNum, without?: string): Caster[] {
  const out: Caster[] = [];
  for (const p of site.garden.props) {
    const c = propCaster(p);
    if (c) out.push(c);
  }
  for (const one of site.planted.values()) {
    if (one.planting.id === without) continue;
    out.push(...plantingCasters(one, sizeOn(one.crop.body, one.life, day)));
  }
  return out;
}

export const DEFAULT_LAT = 40.79;
export function latOf(g: Garden): number {
  return g.climate.place?.lat ?? DEFAULT_LAT;
}
const rayMemo = new Map<string, SunRay[]>();
export function raysOn(g: Garden, day: DayNum, step = 0.75): SunRay[] {
  // The sun barely moves in four days; sharing keeps the drag fast.
  const doy = Math.round(dayOfYear(day) / 4) * 4;
  const key = `${latOf(g).toFixed(1)}|${g.north}|${doy}|${step}`;
  let r = rayMemo.get(key);
  if (!r) {
    if (rayMemo.size > 400) rayMemo.clear();
    rayMemo.set(key, (r = sunRays(latOf(g), Math.max(1, doy), g.north, step)));
  }
  return r;
}
