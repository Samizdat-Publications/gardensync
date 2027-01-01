// Who helps whom, who hurts whom, and on which days. Three sources, strongest first: flowers that
// feed bees while a crop needs them, helper jobs from each plant's body record, and the companion pairs.
import { COMPANIONS } from '../domain/plants/library';
import type { DayNum } from '../domain/dates';
import type { Planted, Site } from '../garden/site';
import type { Body, HelpJob } from './body';
import { flowerDays } from './growth';
import { dayShort, plural } from './words';

export type LinkJob = HelpJob | 'company' | 'trouble';
export interface Link {
  /** Planting ids: the one that helps (or harms), and the one it acts on. */
  from: string;
  to: string;
  job: LinkJob;
  good: boolean;
  evidence: 'tested' | 'traditional';
  text: string;
  url?: string;
  /** Days the help is really happening; null means as long as both are in the ground. */
  days: { start: DayNum; end: DayNum } | null;
}

/** Shared pests and roots act at arm's length; insects that fly cover the whole yard. */
const NEAR_IN = 54;
const FLY_IN = 360;

const BEES = ['honey-bees', 'bumble-bees', 'native-bees'] as const;
const feedsBees = (b: Body) => !!b.flowers && b.flowers.nectar + b.flowers.pollen >= 3 && BEES.some((k) => b.flowers!.feeds.includes(k));
export const wantsBees = (b: Body) => b.flowers?.needsBees === 'yes' || b.flowers?.needsBees === 'helps';

export function gap(a: Planted, b: Planted): number {
  let best = Infinity;
  const A = a.at.length > 12 ? a.at.filter((_, i) => i % 4 === 0) : a.at;
  const B = b.at.length > 12 ? b.at.filter((_, i) => i % 4 === 0) : b.at;
  for (const [ax, ay] of A) for (const [bx, by] of B) best = Math.min(best, Math.hypot(ax - bx, ay - by));
  return best;
}

function together(a: Planted, b: Planted): { start: DayNum; end: DayNum } | null {
  const start = Math.max(a.life.in, b.life.in);
  const end = Math.min(a.life.out ?? start + 365, b.life.out ?? start + 365);
  return end - start >= 10 ? { start, end } : null;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PAIRS = new Map(COMPANIONS.map((c) => [pairKey(c.a, c.b), c]));
const targets = (t: string | string[]) => (Array.isArray(t) ? t : [t]);

/** Every link between two plantings. */
export function between(a: Planted, b: Planted): Link[] {
  if (a.crop.id === b.crop.id) return [];
  const shared = together(a, b);
  if (!shared) return [];
  const d = gap(a, b);
  const out: Link[] = [];
  const year = Math.max(a.life.in, b.life.in) + 45;

  for (const [h, c] of [[a, b], [b, a]] as const) {
    if (d <= FLY_IN && feedsBees(h.crop.body) && wantsBees(c.crop.body) && !h.crop.body.color.fruit) {
      const fh = flowerDays(h.crop.body, h.life, year), fc = flowerDays(c.crop.body, c.life, year);
      if (fh && fc) {
        const start = Math.max(fh.start, fc.start), end = Math.min(fh.end, fc.end);
        if (end - start >= 7) {
          out.push({
            from: h.planting.id, to: c.planting.id, job: 'pollination', good: true, evidence: 'tested', days: { start, end },
            text: `${h.crop.plant.name} brings bees while the ${plural(c.crop.plant.name)} are in flower, ${dayShort(start)} to ${dayShort(end)}.`,
          });
        }
      }
    }
    if (d <= NEAR_IN * 1.6) {
      for (const help of h.crop.body.helps) {
        if (help.job === 'pollination' || !targets(help.target).includes(c.crop.id)) continue;
        out.push({ from: h.planting.id, to: c.planting.id, job: help.job, good: true, evidence: help.evidence, text: help.note, ...(help.url ? { url: help.url } : {}), days: shared });
        break;
      }
    }
  }
  if (d <= NEAR_IN) {
    const pair = PAIRS.get(pairKey(a.crop.id, b.crop.id));
    if (pair?.kind === 'bad') out.push({ from: a.planting.id, to: b.planting.id, job: 'trouble', good: false, evidence: pair.evidence, text: pair.reason, ...(pair.source ? { url: pair.source.url } : {}), days: shared });
    else if (pair && !out.some((l) => l.job !== 'pollination')) out.push({ from: a.planting.id, to: b.planting.id, job: 'company', good: true, evidence: pair.evidence, text: pair.reason, ...(pair.source ? { url: pair.source.url } : {}), days: shared });
  }
  return out;
}

const linkMemo = new WeakMap<Site, Link[]>();
const pairMemo = new WeakMap<Planted, WeakMap<Planted, Link[]>>();
function betweenMemo(a: Planted, b: Planted): Link[] {
  let m = pairMemo.get(a);
  if (!m) pairMemo.set(a, (m = new WeakMap()));
  let l = m.get(b);
  if (!l) m.set(b, (l = between(a, b)));
  return l;
}

/** All links in the garden. */
export function linksOf(site: Site): Link[] {
  let out = linkMemo.get(site);
  if (out) return out;
  out = [];
  const all = [...site.planted.values()].filter((p) => p.at.length > 0);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) out.push(...betweenMemo(all[i]!, all[j]!));
  linkMemo.set(site, out);
  return out;
}

export interface Friendship extends Link { other: string }
/** Links that touch one planting, which may only be held over the garden. One per neighbor crop. */
export function friendship(site: Site, one: Planted): Friendship[] {
  const seen = new Set<string>();
  const out: Friendship[] = [];
  for (const o of site.planted.values()) {
    if (o.planting.id === one.planting.id || !o.at.length) continue;
    for (const l of between(one, o)) {
      const key = `${o.crop.id}|${l.job}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...l, other: o.planting.id });
    }
  }
  return out.sort((a, b) => Number(a.good) - Number(b.good));
}

/** Crops that want bees, and the weeks of their flowering that no helper flower covers. */
export function beeGaps(site: Site): { id: string; need: 'yes' | 'helps'; start: DayNum; end: DayNum; covered: boolean }[] {
  const links = linksOf(site).filter((l) => l.job === 'pollination');
  const out: { id: string; need: 'yes' | 'helps'; start: DayNum; end: DayNum; covered: boolean }[] = [];
  for (const one of site.planted.values()) {
    const b = one.crop.body;
    if (!wantsBees(b)) continue;
    const f = flowerDays(b, one.life, one.life.in + 45);
    if (!f || f.end <= f.start) continue;
    out.push({ id: one.planting.id, need: b.flowers!.needsBees as 'yes' | 'helps', start: f.start, end: f.end, covered: links.some((l) => l.to === one.planting.id) });
  }
  return out;
}
