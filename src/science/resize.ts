// Changing the size of a bed that already has plants in it. Everything that still fits stays exactly
// where it is. What hangs over the new edge moves to the nearest good place, and what has nowhere to
// go comes out, so nothing ends up in a heap against the boards.
import { inside, soilOutline } from '../garden/shapes';
import type { Bed, Garden, Planting } from '../garden/model';
import { siteOf } from '../garden/site';
import { crop } from './body';
import { judge, nearestGood } from './fit';
import { plural } from './words';

export function resized(g: Garden, bed: Bed): { garden: Garden; out: Planting[] } {
  const beds = g.beds.map((b) => (b.id === bed.id ? bed : b));
  const poly = soilOutline(bed);
  const hw = Math.max(...poly.map((q) => q[0])), hl = Math.max(...poly.map((q) => q[1]));
  const mine = g.plantings.filter((p) => p.bedId === bed.id);
  const stays = (p: Planting) => {
    const w = Math.min(p.w, 7) / 2, l = Math.min(p.l, 7) / 2;
    const many = (crop(p.plantId)?.body.spacingIn ?? 99) * 1.5;
    const hx = p.w > many ? p.w / 2 : w, hy = p.l > many ? p.l / 2 : l;
    return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).every(([i, j]) => inside(poly, p.x + i * hx * 0.96, p.y + j * hy * 0.96));
  };
  const loose = mine.filter((p) => !stays(p));
  if (!loose.length) return { garden: { ...g, beds }, out: [] };
  const kept = new Map(g.plantings.map((p) => [p.id, p]));
  for (const p of loose) kept.delete(p.id);
  const out: Planting[] = [];
  for (const p of loose) {
    // Patches shrink to the new width before anything else is given up.
    const w = Math.min(p.w, hw * 2), l = Math.min(p.l, hl * 2);
    const lim = (v: number, half: number, size: number) => { const r = half - Math.min(size, half * 2) / 2; return Math.max(-r, Math.min(r, v)); };
    const q: Planting = { ...p, w, l, x: Math.round(lim(p.x, hw, w)), y: Math.round(lim(p.y, hl, l)) };
    const now = siteOf({ ...g, beds, plantings: [...kept.values()] });
    const near = judge(now, q).ok ? q : nearestGood(now, q, 120)?.planting;
    if (near && near.bedId === bed.id) kept.set(p.id, near);
    else out.push(p);
  }
  // Keep the order plants were put in, so undo and the lists do not shuffle.
  return { garden: { ...g, beds, plantings: g.plantings.flatMap((p) => { const k = kept.get(p.id); return k ? [k] : []; }) }, out };
}

/** "2 tomatoes and the basil no longer fit, so they came out." */
export function outWords(out: Planting[]): string {
  const n = new Map<string, number>();
  for (const p of out) n.set(p.plantId, (n.get(p.plantId) ?? 0) + 1);
  const parts = [...n].map(([id, k]) => { const name = crop(id)?.plant.name ?? 'plant'; return k === 1 ? `the ${name.toLowerCase()}` : `${k} ${plural(name)}`; });
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!;
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} ${out.length === 1 ? 'does not fit any more, so it' : 'do not fit any more, so they'} came out.`;
}
