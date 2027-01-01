// One crop after another in the same soil. When the only thing wrong with a spot is what is growing
// there now, the answer is not "no" but "after the peas".
import { partsFromDay, type DayNum } from '../domain/dates';
import type { Garden, Planting } from '../garden/model';
import { lifeOf, type Planted, type Site } from '../garden/site';
import { crop } from './body';
import { judge, type FitCode, type Verdict } from './fit';
import { todayIs } from './timing';

export interface Follow {
  planting: Planting;
  verdict: Verdict;
  /** What has to come out first, and the day the soil is free. */
  after: Planted;
  free: DayNum;
}

/** The same plant dated for the first good day from `free` on, if it can still make a crop from there. */
export function whenFree(p: Planting, g: Garden, free: DayNum): Planting | null {
  const c = crop(p.plantId);
  if (!c || p.anchor.kind !== 'auto' || p.actual?.bedIn || p.actual?.startedIndoors) return null;
  if (c.plant.lifecycle === 'perennial' || c.plant.perennial || p.anchor.window === 'overwinter') return null;
  const season = partsFromDay(free).year;
  if (season !== p.anchor.season) return null;
  const from = Math.max(free, todayIs() ?? free);
  for (const window of ['spring', 'fall'] as const)
    for (const method of [...new Set([p.method, 'direct', 'bought'] as const)]) {
      const q = (offsetDays: number): Planting => ({ ...p, method, anchor: { kind: 'auto', window, season, offsetDays } });
      const ph = lifeOf(q(0), c, g).phases;
      if (!ph?.window || ph.window.bedIn.end < from) continue;
      const on = q(Math.max(0, from - ph.bedIn));
      if (lifeOf(on, c, g).phases?.harvest) return on;
    }
  return null;
}

/** Things another plant causes, which end when it does. */
const PASSING: FitCode[] = ['crowd', 'volume', 'shaded', 'shades'];

/** What a refused spot would be good for later this year. */
export function followOn(site: Site, p: Planting, v: Verdict, { quick = false, plan = (q: Planting, free: DayNum) => whenFree(q, site.garden, free) } = {}): Follow | null {
  let now = v, free = 0;
  let after: Planted | null = null;
  // Each try names only the worst neighbor, so there may be another behind it.
  for (let i = 0; i < 4; i++) {
    if (!now.blocks.length || now.blocks.some((b) => !PASSING.includes(b.code) || !b.who.length)) return null;
    const was: number = free;
    for (const id of now.blocks.flatMap((b) => b.who)) {
      const o = site.planted.get(id);
      if (!o || o.life.out === null) return null;
      if (o.life.out > free) { free = o.life.out; after = o; }
    }
    if (free <= was || !after) return null;
    const q = plan(p, free);
    if (!q) return null;
    now = judge(site, q, { quick });
    if (now.ok) return { planting: q, verdict: now, after, free };
  }
  return null;
}
