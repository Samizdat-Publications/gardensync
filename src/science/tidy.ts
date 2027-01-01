// Sorting out a crowded garden: as few plants moved as it takes, each to the nearest spot where it will
// do well. Nothing is ever taken out. What fits nowhere goes back to where it stood, and is reported.
import type { Garden, Planting } from '../garden/model';
import { siteOf } from '../garden/site';
import { crop } from './body';
import { nearestGood, troubles } from './fit';

export interface Tidied { garden: Garden; moved: string[]; stuck: string[] }

const size = (p: Planting) => { const b = crop(p.plantId)?.body; return b ? b.spreadIn * b.heightIn : 0; };
const without = (g: Garden, id: string): Garden => ({ ...g, plantings: g.plantings.filter((p) => p.id !== id) });
const put = (g: Garden, p: Planting): Garden => ({ ...g, plantings: [...g.plantings, p] });

export async function tidy(start: Garden, pause: () => Promise<unknown> = () => Promise.resolve()): Promise<Tidied> {
  let g = start;
  const moved = new Set<string>();
  const waiting: Planting[] = [];
  for (let n = 0; n < start.plantings.length * 2; n++) {
    const bad = troubles(siteOf(g));
    if (!bad.length) break;
    // The one in the most arguments goes first; of two equals, the small one is easier to house.
    const said = new Map<string, number>();
    const add = (id: string) => said.set(id, (said.get(id) ?? 0) + 1);
    for (const t of bad) { add(t.planting); for (const b of t.verdict.blocks) for (const w of b.who) add(w); }
    const p = bad.map((t) => g.plantings.find((x) => x.id === t.planting)!).sort((a, b) => said.get(b.id)! - said.get(a.id)! || size(a) - size(b))[0]!;
    const rest = without(g, p.id);
    const hit = moved.has(p.id) ? null : nearestGood(siteOf(rest), p, 120);
    if (hit) { g = put(rest, hit.planting); moved.add(p.id); } else { g = rest; waiting.push(p); moved.delete(p.id); }
    await pause();
  }
  // With everyone else settled there may be room after all. The hardest to place choose first.
  const stuck: Planting[] = [];
  for (const p of waiting.sort((a, b) => size(b) - size(a))) {
    const hit = nearestGood(siteOf(g), p, 400);
    if (hit) { g = put(g, hit.planting); moved.add(p.id); } else stuck.push(start.plantings.find((x) => x.id === p.id)!);
    await pause();
  }
  for (const p of stuck) g = put(g, p);
  const order = new Map(start.plantings.map((p, i) => [p.id, i]));
  return { garden: { ...g, plantings: [...g.plantings].sort((a, b) => order.get(a.id)! - order.get(b.id)!) }, moved: [...moved], stuck: stuck.map((p) => p.id) };
}
