// Who helps whom, who hurts whom, and on which days. Three sources, strongest first: flowers that
// feed bees while a crop needs them, helper jobs from each plant's body record, and the companion pairs.
import { COMPANIONS } from '../domain/plants/library';
import type { DayNum } from '../domain/dates';
import type { Planted, Site } from '../garden/site';
import type { Body, HelpJob } from './body';
import { flowerDays } from './growth';
import { cap, dayShort, plural } from './words';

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

/**
 * Shared pests and roots act at arm's length. Bees go further, but flowers two beds over are no reason
 * to choose a spot, so only ones within about 15 feet are mentioned (our judgement: no source gives a figure).
 */
const NEAR_IN = 54;
const FLY_IN = 180;

const BEES = ['honey-bees', 'bumble-bees', 'native-bees'] as const;
const feedsBees = (b: Body) => !!b.flowers && b.flowers.nectar + b.flowers.pollen >= 3 && BEES.some((k) => b.flowers!.feeds.includes(k));
/**
 * Crops that set nothing, or next to nothing, without insects. Tomatoes, peppers and beans shake their
 * own pollen loose, and honey bees cannot work a tomato flower at all, so bees are no reason to put
 * anything beside them unless a trial of that very pair says so.
 */
export const wantsBees = (b: Body) => b.flowers?.needsBees === 'yes';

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

const USDA_BEES = 'https://www.ars.usda.gov/ARSUserFiles/OPMP/Attractiveness%20of%20Agriculture%20Crops%20to%20Pollinating%20Bees%20Report-FINAL_Web%20Version_Jan%203_2018.pdf';
const UMN_COUNT = 'https://extension.umn.edu/garden-and-home/yard-and-garden/lawns-and-landscapes-in-minnesota/annual-flowers-for-pollinators';
/**
 * Flowers whose bee visits have been recorded or counted, and where. That supports "bees visit this",
 * not "the crop beside it gives more". A flower missing here is only said to be planted for bees.
 */
const BEES_SEEN: Record<string, string> = {
  ...Object.fromEntries(['basil', 'chives', 'mint', 'thyme', 'borage', 'calendula', 'nasturtium', 'sunflower', 'buckwheat', 'crimson-clover', 'fennel', 'hyssop', 'catnip', 'lavender'].map((id) => [id, USDA_BEES])),
  zinnia: UMN_COUNT,
  'black-eyed-susan': UMN_COUNT,
  echinacea: 'https://doi.org/10.1093/aob/mcac082',
  phacelia: 'https://plants.usda.gov/DocumentLibrary/plantguide/pdf/pg_phta.pdf',
};
/**
 * Crops aphids trouble often enough to plan for: the vegetable hosts in Wisconsin Extension's table
 * (hort.extension.wisc.edu/articles/aphids) and UC IPM's aphid page.
 */
export const APHID_PRONE = new Set(['lettuce', 'spinach', 'celery', 'pepper', 'chili-pepper', 'kale', 'collards', 'cabbage', 'broccoli', 'cauliflower', 'brussels-sprouts', 'kohlrabi', 'bok-choy', 'fava-bean']);

/** Every link between two plantings. */
export function between(a: Planted, b: Planted): Link[] {
  if (a.crop.id === b.crop.id) return [];
  const shared = together(a, b);
  if (!shared) return [];
  const d = gap(a, b);
  const out: Link[] = [];
  const year = Math.max(a.life.in, b.life.in) + 45;
  const near = d <= NEAR_IN * 1.6;
  /** One plant has already said what it does for the other by name, so the pair list need not repeat it. */
  let told = false;

  for (const [h, c] of [[a, b], [b, a]] as const) {
    const claim = h.crop.body.helps.find((x) => x.job === 'pollination' && targets(x.target).includes(c.crop.id));
    if (d <= FLY_IN && feedsBees(h.crop.body) && (wantsBees(c.crop.body) || (claim?.evidence === 'tested' && near)) && !h.crop.body.color.fruit) {
      const fh = flowerDays(h.crop.body, h.life, year), fc = flowerDays(c.crop.body, c.life, year);
      if (fh && fc) {
        const start = Math.max(fh.start, fc.start), end = Math.min(fh.end, fc.end);
        if (end - start >= 7) {
          const link = { from: h.planting.id, to: c.planting.id, job: 'pollination' as const, good: true, days: { start, end } };
          const when = `${dayShort(start)} to ${dayShort(end)}`;
          const kept = h.crop.plant.category === 'herb' && h.crop.id !== 'borage' ? ' left to flower' : '';
          const seen = BEES_SEEN[h.crop.id];
          if (claim?.evidence === 'tested' && near) {
            told = true;
            out.push({ ...link, evidence: 'tested', text: claim.note, ...(claim.url ? { url: claim.url } : {}) });
          } else if (seen) {
            out.push({ ...link, evidence: 'tested', text: `Bees visit ${plural(h.crop.plant.name)}${kept} while the ${plural(c.crop.plant.name)} are in flower, ${when}.`, url: seen });
          } else {
            out.push({ ...link, evidence: 'traditional', text: `Often planted to draw bees: the ${plural(h.crop.plant.name)} and the ${plural(c.crop.plant.name)} are both in flower ${when}.`, ...(claim?.url ? { url: claim.url } : {}) });
          }
        }
      }
    }
    if (near) {
      const helps = h.crop.body.helps.filter((x) => x.job !== 'pollination');
      const named = helps.find((x) => targets(x.target).includes(c.crop.id));
      const help = named ?? (APHID_PRONE.has(c.crop.id) ? helps.find((x) => targets(x.target).includes('aphids')) : undefined);
      let days = shared;
      if (help && !named) {
        // General aphid help comes from insects that feed at open flowers, so it lasts only as long as the bloom.
        const f = flowerDays(h.crop.body, h.life, year);
        if (f) days = { start: Math.max(shared.start, f.start), end: Math.min(shared.end, f.end) };
      }
      if (help && days.end - days.start >= 7) {
        told ||= !!named;
        out.push({ from: h.planting.id, to: c.planting.id, job: help.job, good: true, evidence: help.evidence, text: help.note, ...(help.url ? { url: help.url } : {}), days });
      }
    }
  }
  // Separate pots do not share soil, so the troubles that travel through it stay put.
  const apart = a.bed.id !== b.bed.id && (!a.bed.open || !b.bed.open);
  if (d <= NEAR_IN) {
    const pair = PAIRS.get(pairKey(a.crop.id, b.crop.id));
    if (pair?.kind === 'bad') { if (!apart) out.push({ from: a.planting.id, to: b.planting.id, job: 'trouble', good: false, evidence: pair.evidence, text: named(pair.reason, a, b), ...(pair.source ? { url: pair.source.url } : {}), days: shared }); }
    else if (pair && !told) out.push({ from: a.planting.id, to: b.planting.id, job: 'company', good: true, evidence: pair.evidence, text: pair.reason, ...(pair.source ? { url: pair.source.url } : {}), days: shared });
  }
  return out;
}

/** "Both get wilt" says nothing until it says which two. */
function named(reason: string, a: Planted, b: Planted): string {
  const two = `${cap(plural(a.crop.plant.name))} and ${plural(b.crop.plant.name)}`;
  return reason.replace(/^Both (are|get)\b/, (_, v: string) => (v === 'are' ? `${two} are both` : `${two} both get`));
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
export function beeGaps(site: Site): { id: string; start: DayNum; end: DayNum; covered: boolean }[] {
  const links = linksOf(site).filter((l) => l.job === 'pollination');
  const out: { id: string; start: DayNum; end: DayNum; covered: boolean }[] = [];
  for (const one of site.planted.values()) {
    const b = one.crop.body;
    if (!wantsBees(b)) continue;
    const f = flowerDays(b, one.life, one.life.in + 45);
    if (!f || f.end <= f.start) continue;
    out.push({ id: one.planting.id, start: f.start, end: f.end, covered: links.some((l) => l.to === one.planting.id) });
  }
  return out;
}
