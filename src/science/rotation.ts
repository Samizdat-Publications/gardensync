// The same family in the same soil two years running is how soil diseases and the pests that winter
// in the soil build up. Only the families where it makes a real difference are mentioned.
import type { Family } from '../domain/plants/schema';
import type { Bed, Garden, Planting } from '../garden/model';
import { crop } from './body';
import type { Planted, Site } from '../garden/site';
import { cap, dayWords, listWords, plural } from './words';

export interface RotationWarning {
  bedId: string;
  bed: string;
  family: Family;
  /** Plant ids: what grew there last year, and what is going in now. */
  last: string[];
  now: string[];
  plantings: string[];
  text: string;
}

const MATTERS: Partial<Record<Family, string>> = {
  Solanaceae: 'Early blight and wilt wait in the soil for tomatoes, peppers, potatoes and eggplants alike',
  Brassicaceae: 'Clubroot and cabbage maggots live on in the soil',
  Cucurbitaceae: 'Vine borers and cucumber beetles spend the winter right where they fed',
  Alliaceae: 'White rot and onion maggots stay in the soil',
  Fabaceae: 'Root rots of beans and peas build up a little every year',
};

/** Annual food crops only: a perennial is meant to stay, and a few flowers carry little over. */
function grows(p: Planting): Family | null {
  const c = crop(p.plantId);
  if (!c || c.plant.category === 'flower' || c.plant.lifecycle === 'perennial' || c.plant.perennial || p.actual?.failed) return null;
  return c.plant.family in MATTERS ? c.plant.family : null;
}
const names = (ids: string[]) => listWords(ids.map((id) => plural(crop(id)!.plant.name)));

/** Beds keep their id from year to year; one that was redrawn is matched by its name. */
function sameBed(last: Garden, bed: Bed): Bed | undefined {
  const name = bed.name.trim().toLowerCase();
  return last.beds.find((b) => b.id === bed.id) ?? (name ? last.beds.find((b) => b.name.trim().toLowerCase() === name) : undefined);
}

let past: Garden | null = null;
/** The garden of the year before the one being planned. Unset in tests and in a first year. */
export function setLastYear(g: Garden | null): void { past = g; }
const grewMemo = new WeakMap<Garden, Map<string, Map<Family, { ids: string[]; plantings: Set<string> }>>>();
function grewIn(last: Garden, bed: Bed): Map<Family, { ids: string[]; plantings: Set<string> }> {
  let m = grewMemo.get(last);
  if (!m) grewMemo.set(last, (m = new Map()));
  const key = `${bed.id}|${bed.name}`;
  let out = m.get(key);
  if (out) return out;
  m.set(key, (out = new Map()));
  const old = sameBed(last, bed);
  for (const p of old ? last.plantings.filter((x) => x.bedId === old.id) : []) {
    const f = grows(p);
    if (!f) continue;
    const e = out.get(f) ?? { ids: [], plantings: new Set<string>() };
    if (!e.ids.includes(p.plantId)) e.ids.push(p.plantId);
    e.plantings.add(p.id);
    out.set(f, e);
  }
  return out;
}
/** Why this plant should not follow what was in the same soil last year, if there is a reason. */
export function repeats(bed: Bed, p: Planting): string | null {
  const f = past && grows(p);
  if (!past || !f) return null;
  const e = grewIn(past, bed).get(f);
  if (!e || e.plantings.has(p.id)) return null;
  const same = e.ids.length === 1 && e.ids[0] === p.plantId;
  return `${cap(names(e.ids))} grew here in ${past.year}${same ? '' : `, and ${names([p.plantId])} are the same family`}. ${MATTERS[f]}. ${bed.open ? 'Another bed is safer, and three years is a good gap.' : 'Use fresh potting mix, or another pot.'}`;
}

/** The same family straight after itself, in the same summer and the same soil. Beans after beans is normal and does little harm. */
export function justGrew(site: Site, one: Planted): string | null {
  const f = grows(one.planting);
  if (!f || f === 'Fabaceae') return null;
  let last: Planted | null = null;
  for (const o of site.byBed.get(one.bed.id) ?? []) {
    if (o.planting.id === one.planting.id || o.life.out === null || o.life.out > one.life.in || one.life.in - o.life.out > 300 || grows(o.planting) !== f) continue;
    const reach = (o.spacing + one.spacing) / 2 + 12;
    if (one.spots.some(([x, y]) => o.spots.some(([a, b]) => Math.hypot(a - x, b - y) < reach)) && (!last || o.life.out > last.life.out!)) last = o;
  }
  if (!last) return null;
  const same = last.crop.id === one.crop.id;
  return `${cap(names([last.crop.id]))} grow here until ${dayWords(last.life.out!)}${same ? '' : `, and ${names([one.crop.id])} are the same family`}. ${MATTERS[f]}, so ${one.bed.open ? 'soil that had something else is safer' : 'empty the pot and use fresh mix'}.`;
}

export function rotationWarnings(last: Garden | null, now: Garden): RotationWarning[] {
  if (!last) return [];
  const out: RotationWarning[] = [];
  for (const bed of now.beds) {
    const old = sameBed(last, bed);
    if (!old) continue;
    const before = last.plantings.filter((p) => p.bedId === old.id);
    // Garlic planted last fall is in both plans. It is one crop, not a repeat.
    const carried = new Set(before.map((p) => p.id));
    const byFamily = new Map<Family, Planting[]>();
    for (const p of now.plantings) {
      const f = p.bedId === bed.id && !carried.has(p.id) ? grows(p) : null;
      if (f) byFamily.set(f, [...(byFamily.get(f) ?? []), p]);
    }
    for (const [family, list] of byFamily) {
      const lastIds = [...new Set(before.filter((p) => grows(p) === family).map((p) => p.plantId))];
      if (!lastIds.length) continue;
      const nowIds = [...new Set(list.map((p) => p.plantId))];
      const same = lastIds.length === nowIds.length && lastIds.every((i) => nowIds.includes(i));
      const fix = bed.open ? 'another bed would be safer' : 'swap in fresh potting mix, or use another pot';
      const first = same ? `${cap(names(nowIds))} grew in ${bed.name || 'this bed'} last year too` : `${cap(names(lastIds))} grew in ${bed.name || 'this bed'} last year, and ${names(nowIds)} are the same family`;
      out.push({ bedId: bed.id, bed: bed.name, family, last: lastIds, now: nowIds, plantings: list.map((p) => p.id), text: `${first}. ${MATTERS[family]}, so ${fix}.` });
    }
  }
  return out;
}
