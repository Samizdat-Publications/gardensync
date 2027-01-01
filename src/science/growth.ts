// How big a plant is on a given day. One S-curve per plant, from its size on planting day to full size.
import type { DayNum } from '../domain/dates';
import { dayOfYear } from '../domain/dates';
import type { Body } from './body';

export interface Life {
  /** First day in the bed. */
  in: DayNum;
  /** Day the space is free again, or null when it stays. */
  out: DayNum | null;
  /** First and last picking day. */
  pick: { start: DayNum; end: DayNum } | null;
  perennial: boolean;
  /** Went in as a plant, not a seed. */
  asPlant: boolean;
  /** Came in a pot from the store, already a year or two old. */
  potted?: boolean;
  /** Good growing days it has had by a date, and the date it has had so many. Calendar days when absent. */
  age?: (day: DayNum) => number;
  when?: (days: number) => DayNum;
}
export const ageOn = (life: Life, day: DayNum): number => (day < life.in ? day - life.in : life.age ? life.age(day) : day - life.in);
/** The date this plant is as far along as `days` of good growing weather would bring it. */
export const whenAged = (life: Life, days: number): DayNum => (life.when ? life.when(days) : life.in + Math.round(days));

const MID = { 'fast-early': 0.42, steady: 0.5, late: 0.6 } as const;

/** 0 to 1 share of full size after `days` of growing. */
export function grown(body: Body, days: number, asPlant: boolean): number {
  if (days < 0) return 0;
  const t = days / Math.max(1, body.daysToFullSize);
  const k = 8.5;
  const mid = MID[body.growth];
  const s = (x: number) => 1 / (1 + Math.exp(-k * (x - mid)));
  const raw = (s(t) - s(0)) / (s(1) - s(0));
  const start = asPlant ? 0.13 : 0.015;
  return Math.min(1, start + (1 - start) * Math.max(0, raw));
}

/**
 * The same for plants that take years. They put on size every summer rather than in one rush, and one
 * from a pot has its first year behind it: a lavender goes in at 8 inches or so, not at one.
 */
function grownOverYears(body: Body, days: number, life: Life): number {
  const t = Math.min(1, Math.max(0, days / body.daysToFullSize));
  const start = life.potted ? 0.26 : life.asPlant ? 0.13 : 0.015;
  return start + (1 - start) * (life.potted ? 1 - Math.pow(1 - t, 1.5) : Math.pow(t, 1.25));
}

/** For plants that live through winter: how leafed out they are on this day of the year (zone 6 rhythm). */
export function yearlyLeaf(doy: number): number {
  const up = Math.min(1, Math.max(0, (doy - 85) / 60));
  const down = Math.min(1, Math.max(0, (325 - doy) / 45));
  return Math.max(0.12, Math.min(up, down));
}

export interface Size {
  /** Inches. */
  h: number;
  /** Canopy radius, inches. */
  r: number;
  /** 0 to 1 share of full size. */
  g: number;
  /** Art stage: 0 seedling, 1 young, 2 full size, 3 flowering or fruiting, 4 finished. */
  stage: number;
}
const GONE: Size = { h: 0, r: 0, g: 0, stage: 0 };

export function sizeOn(body: Body, life: Life, day: DayNum): Size {
  if (day < life.in || (life.out !== null && day >= life.out)) return GONE;
  let g = life.perennial && body.daysToFullSize >= 200 ? grownOverYears(body, ageOn(life, day), life) : grown(body, ageOn(life, day), life.asPlant);
  if (life.perennial && day - life.in > 200) g = Math.max(g * yearlyLeaf(dayOfYear(day)), 0.08);
  const h = body.heightIn * Math.pow(g, 0.92);
  const r = (body.spreadIn / 2) * Math.pow(g, 0.8);
  let stage: number;
  if (g < 0.35) stage = g / 0.35;
  else if (g < 0.85) stage = 1 + (g - 0.35) / 0.5;
  else stage = 2;
  const peak = peakShare(body, life, day);
  if (peak > 0 && g > 0.5) stage = Math.max(stage, 2) + peak;
  return { h, r, g, stage: Math.min(4, stage) };
}

/** Rises to 1 as the plant reaches its best (fruit colored up, in full flower), past 1 as it finishes. */
function peakShare(body: Body, life: Life, day: DayNum): number {
  const f = flowerDays(body, life, day);
  const start = life.pick ? life.pick.start - (body.color.fruit ? 21 : 7) : f?.start ?? null;
  const first = f && body.color.flower && !body.color.fruit ? Math.min(f.start, start ?? f.start) : start;
  if (first === null || day < first) return 0;
  const up = Math.min(1, (day - first) / 14);
  const end = life.pick?.end ?? f?.end;
  if (end !== undefined && !life.perennial && day > end) return Math.min(2, 1 + (day - end) / 14);
  if (life.perennial && f && (day < f.start - 7 || day > f.end + 7) && !(life.pick && day >= life.pick.start && day <= life.pick.end)) return 0;
  return up;
}

/** The days this plant is in flower, for the year `day` falls in. */
export function flowerDays(body: Body, life: Life, day: DayNum): { start: DayNum; end: DayNum } | null {
  const f = body.flowers;
  if (!f) return null;
  if (typeof f.startDay === 'number' && typeof f.endDay === 'number') {
    const end = whenAged(life, f.endDay);
    return { start: whenAged(life, f.startDay), end: life.out === null ? end : Math.min(end, life.out) };
  }
  const jan1 = day - dayOfYear(day) + 1;
  const at = (md: string) => {
    const [m, d] = md.split('-').map(Number) as [number, number];
    return jan1 + [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][m - 1]! + d - 1;
  };
  const start = at(String(f.startDay));
  // Perennials planted this spring mostly flower from their second year on; the plan still shows them.
  return { start: Math.max(start, life.in), end: at(String(f.endDay)) };
}
