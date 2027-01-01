// The same family in the same soil two years running is how soil diseases and the pests that winter
// in the soil build up. Only the families where it makes a real difference are mentioned.
import type { Family } from '../domain/plants/schema';
import type { Bed, Garden, Planting } from '../garden/model';
import { crop } from './body';
import { cap, listWords, plural } from './words';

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
