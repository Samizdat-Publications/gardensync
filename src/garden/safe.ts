// Keeping a garden readable: what may be saved, and what can be saved out of a damaged one.
import * as v from 'valibot';
import { crop } from '../science/body';
import { BedSchema, GardenSchema, PlantingSchema, PropSchema, type Garden } from './model';

/** More than any home garden, and few enough that a tablet can still draw and judge them all. */
export const MOST = { beds: 200, props: 200, plantings: 3000, spots: 20_000 } as const;

/** Places in every patch together. A file could ask for millions, which would hang the page each time it opened. */
function spots(g: Garden): number {
  let n = 0;
  for (const p of g.plantings) { const s = Math.max(0.5, p.spacing ?? crop(p.plantId)?.body.spacingIn ?? 12); n += Math.max(1, Math.floor((p.w + 0.5) / s)) * Math.max(1, Math.floor((p.l + 0.5) / s)); }
  return n;
}
export function tooBig(g: Garden): boolean {
  return g.beds.length > MOST.beds || g.props.length > MOST.props || g.plantings.length > MOST.plantings || spots(g) > MOST.spots;
}

/** A garden from outside, or null when it is not one or is too big to open. */
export function readGarden(data: unknown): Garden | null {
  const r = v.safeParse(GardenSchema, data);
  return r.success && !tooBig(r.output) ? r.output : null;
}

/** A garden with the unreadable parts left out, or null when too little is left to call it one. */
export function rescue(data: unknown): Garden | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const good = (list: unknown, schema: Parameters<typeof v.is>[0], most: number) => (Array.isArray(list) ? list.filter((x) => v.is(schema, x)).slice(0, most) : []);
  const g = readGarden({
    ...d,
    beds: good(d.beds, BedSchema, MOST.beds), props: good(d.props, PropSchema, MOST.props), plantings: good(d.plantings, PlantingSchema, MOST.plantings),
    picked: v.is(GardenSchema.entries.picked, d.picked) ? d.picked : [], done: v.is(GardenSchema.entries.done, d.done) ? d.done : {},
  });
  return g && (g.beds.length || g.props.length) ? g : null;
}
