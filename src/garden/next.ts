// Turning the page to a new year: what stays in the ground, and what the beds remember.
import { dayFromParts, toIso } from '../domain/dates';
import type { Garden } from './model';
import { siteOf } from './site';

/** The same garden a year on. Beds stay, and so does whatever is still growing on New Year's Day. */
export function turnYear(g: Garden): Garden {
  const year = g.year + 1, at = siteOf(g);
  return {
    ...g, year, done: {}, picked: [],
    // Whatever grew something has soil in it already.
    beds: g.beds.map((b) => (!b.full && at.byBed.get(b.id)?.length ? { ...b, full: true } : b)),
    plantings: g.plantings.flatMap((p) => {
      const one = at.planted.get(p.id);
      if (!one || p.actual?.failed) return [];
      // Perennials stay, and so does garlic that went in last fall.
      if (!one.life.perennial && (one.life.out ?? 0) <= dayFromParts(year, 1, 1)) return [];
      return [p.anchor.kind === 'auto' && one.life.perennial ? { ...p, anchor: { kind: 'pinned' as const, bedIn: toIso(one.life.in) } } : p];
    }),
  };
}
