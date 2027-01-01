// Planting from today on. The calendar knows the best day for everything, but somebody who starts in
// May cannot plant mint in April. A new planting moves to today while its window is open, to fall
// when spring is over, and otherwise says plainly that it is too late.
import { dayFromParts, partsFromDay, toDay, toIso, type DayNum } from '../domain/dates';
import { lifeOf } from '../garden/site';
import type { Garden, Planting } from '../garden/model';
import { crop, type Crop } from './body';
import { dayWords, plural } from './words';

let now: DayNum | null = null;
/** Tests and imported gardens leave it unset, and then nothing moves. */
export function setToday(d: DayNum | null): void { now = d; }
export const todayIs = (): DayNum | null => now;

const live = (p: Planting, g: Garden) => now !== null && p.anchor.kind === 'auto' && !p.actual?.bedIn && !p.actual?.startedIndoors && g.year >= partsFromDay(now).year;

/** The same planting, moved so that nothing it asks for is already in the past. `keep` holds on to the way it is started. */
export function timed(p: Planting, g: Garden, keep = false): Planting {
  return live(p, g) ? settle(p, g, keep) ?? p : p;
}

function settle(p: Planting, g: Garden, keep: boolean): Planting | null {
  const c = crop(p.plantId);
  if (!c || p.anchor.kind !== 'auto') return null;
  const t = now!;
  const ph = lifeOf(p, c, g).phases;
  if (!ph?.window) return null;
  if (ph.indoor ? ph.indoor.end >= t : ph.bedIn >= t) return p;
  const end = ph.window.bedIn.end;
  if (ph.indoor) {
    const weeks = Math.round((ph.bedIn - ph.indoor.end) / 7);
    const go = t + weeks * 7;
    // A week or two behind is no reason to give up on the packet.
    if (go <= end && go - ph.bedIn <= 14) return shift(p, go - ph.bedIn);
    // Too late to raise seedlings on time: the store has already done it.
    if (!keep && c.plant.methods.transplant) return settle({ ...p, method: 'bought' }, g, keep);
    return go <= end + 7 ? shift(p, go - ph.bedIn) : later(p, c, g, keep);
  }
  if (end >= t) return shift(p, t - ph.bedIn);
  return later(p, c, g, keep);
}
function shift(p: Planting, days: number): Planting {
  return p.anchor.kind === 'auto' ? { ...p, anchor: { ...p.anchor, offsetDays: p.anchor.offsetDays + days } } : p;
}
/** Spring is over for this one: fall, or for things that live for years, any time the ground is open. */
function later(p: Planting, c: Crop, g: Garden, keep: boolean): Planting | null {
  if (p.anchor.kind !== 'auto') return null;
  const t = now!;
  if (p.anchor.window === 'spring') {
    for (const method of [p.method, 'direct', 'bought'] as const) {
      if (keep && method !== p.method) continue;
      const q: Planting = { ...p, method, anchor: { kind: 'auto', window: 'fall', season: p.anchor.season, offsetDays: 0 } };
      const ph = lifeOf(q, c, g).phases;
      if (!ph?.window || ph.window.bedIn.end < t || !ph.harvest) continue;
      return ph.bedIn >= t ? q : shift(q, t - ph.bedIn);
    }
  }
  const perennial = c.plant.lifecycle === 'perennial' || c.plant.perennial !== undefined;
  if (perennial) {
    const f = g.climate.firstFrost.p50;
    const year = partsFromDay(t).year;
    const close = (f ? dayFromParts(year, +f.slice(0, 2), +f.slice(3)) : dayFromParts(year, 10, 20)) - 35;
    if (t <= close && p.method !== 'indoor') return { ...p, anchor: { kind: 'pinned', bedIn: toIso(t) } };
  }
  if (p.anchor.window === 'overwinter') return { ...p, anchor: { ...p.anchor, season: p.anchor.season + 1, offsetDays: 0 } };
  return lastChance(p, c, g, keep);
}
/** Weeks of picking that make a late start worth the trouble. */
const WORTH = 21;
/** Days of picking before the next frost, for something put in on a day between the frosts. */
function picking(p: Planting, c: Crop, g: Garden, from: DayNum): { start: DayNum; days: number } | null {
  const next = (md: string | null | undefined) => {
    if (!md) return null;
    const year = partsFromDay(from).year, [m, d] = [+md.slice(0, 2), +md.slice(3)], one = dayFromParts(year, m, d);
    return one > from ? one : dayFromParts(year + 1, m, d);
  };
  const frost = next(g.climate.firstFrost.p50), thaw = next(g.climate.lastFrost.p50);
  const h = lifeOf(p, c, g).phases?.harvest;
  if (!h || frost === null || (thaw !== null && thaw < frost)) return null;
  return { start: h.start, days: Math.min(h.end, frost) - h.start + 1 };
}
/** Past the best weeks is not the end: a summer plant that can still be picked for three weeks before frost goes in today. */
function lastChance(p: Planting, c: Crop, g: Garden, keep: boolean): Planting | null {
  if (c.plant.frost !== 'tender') return null;
  for (const method of ['bought', 'direct'] as const) {
    if (keep && method !== p.method) continue;
    if (!(method === 'bought' ? c.plant.methods.transplant : c.plant.methods.direct)) continue;
    const q: Planting = { ...p, method, anchor: { kind: 'pinned', bedIn: toIso(now!) } };
    if ((picking(q, c, g, now!)?.days ?? 0) >= WORTH) return q;
  }
  return null;
}
/** For something put in after its best weeks: what there is still time for. */
export function lateStart(p: Planting, g: Garden): string | null {
  const c = crop(p.plantId);
  if (!c || p.anchor.kind !== 'pinned' || p.actual?.bedIn || c.plant.frost !== 'tender') return null;
  const auto: Planting = { ...p, anchor: { kind: 'auto', window: 'spring', season: partsFromDay(toDay(p.anchor.bedIn)).year, offsetDays: 0 } };
  const best = lifeOf(auto, c, g).phases?.window, set = toDay(p.anchor.bedIn), own = picking(p, c, g, set);
  if (!best || !own || own.days < WORTH || set <= best.bedIn.end) return null;
  const what = c.plant.category === 'flower' ? 'It would bloom' : 'You would pick';
  return `Later than is best, but there is still time. ${what} from about ${dayWords(own.start)}, for some ${Math.round(own.days / 7)} weeks.`;
}

/** When this year's chance has gone: the next day worth waiting for. Null while there is still time. */
export function tooLate(p: Planting, g: Garden): DayNum | null {
  if (!live(p, g)) return null;
  const c = crop(p.plantId);
  if (!c || p.anchor.kind !== 'auto' || settle(p, g, false)) return null;
  const ph = lifeOf({ ...p, anchor: { ...p.anchor, season: p.anchor.season + 1, offsetDays: 0 } }, c, g).phases;
  return ph ? ph.indoor?.start ?? ph.bedIn : null;
}

/** Why this waits for fall when somebody wants it now: spring's chance has gone. Null when it has not. */
export function waitsForFall(p: Planting, g: Garden): string | null {
  if (!live(p, g) || p.anchor.kind !== 'auto' || p.anchor.window !== 'fall') return null;
  const c = crop(p.plantId);
  const spring = c && lifeOf({ ...p, anchor: { ...p.anchor, window: 'spring', offsetDays: 0 } }, c, g).phases;
  const fall = c && lifeOf(p, c, g).phases;
  if (!c || !spring?.window || !fall || spring.window.bedIn.end >= now! || (fall.indoor?.start ?? fall.bedIn) < now! + 14) return null;
  const many = plural(c.plant.name);
  return c.plant.frost === 'tender' ? `It is too late for a spring crop of ${many}, so these wait for the next good start.` : `It is getting too hot for ${many} now. These wait for the cool of fall, when they grow best.`;
}
