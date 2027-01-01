// How much water each bed and pot needs, from the weather and from what is growing in it that day.
//
// The method is FAO Irrigation and Drainage Paper 56 (https://www.fao.org/4/x0490e/x0490e00.htm),
// bent to fit a yard:
// - Water used = ET0 (what mown grass would use that day) x a crop coefficient x an area.
// - The area is the leaf canopy, not the planted patch. FAO's coefficients are for whole fields with
//   the leaves closed over. A backyard bed is half bare in June and a pot plant spreads far past its
//   pot, so the leaves are what actually drink. Soil the leaves do not cover still dries from the top.
// - The canopy is counted by how much light it stops (body.density), and overlapping leaves count
//   once: a sheet of carrots covers about 80% of its patch, a single tomato 75% of its circle.
// - A plant standing alone in a pot has wind and sun on every side. FAO-56 chapter 10 ("clothesline
//   and oasis effects") says such plants can use twice the grass figure, and sets 2.5 as the ceiling.
// Everything is worked in US gallons: an inch of water on a square foot is 0.623 gallons.
import { dayFromParts, dayOfYear, daysInMonth, weekday, type DayNum } from '../domain/dates';
import { eastCantonNormals, type DailyNormals } from '../domain/climate/normals';
import type { Bed, Material } from '../garden/model';
import { polyArea, soilCubicFeet, soilGallons, soilOutline, soilThick } from '../garden/shapes';
import type { Planted, Site } from '../garden/site';
import { sizeOn } from './growth';
import { cap, plural } from './words';

export interface Weather { day: DayNum; rainIn: number; et0In: number; minF: number; maxF: number }

export interface BedWater {
  bedId: string;
  name: string;
  /** To give by hand over the 7 days, after rain: depth over the soil, and US gallons. */
  inches: number;
  gallons: number;
  /** What the plants and soil use in the 7 days, and how much of that rain supplies. */
  usesGallons: number;
  rainGallons: number;
  /** "every 2 days", "twice a week", "not this week". */
  howOften: string;
  /** The days to water in these 7, and how much each time. */
  days: DayNum[];
  each: number;
  why: string;
  /** The whole thing in words: how often, how much, and why. */
  text: string;
}
export interface WaterDay { day: DayNum; gallons: number; beds: { bedId: string; name: string; gallons: number }[] }

export const GAL_PER_IN_SQFT = 0.6234;
/** Bare garden soil that gets wet now and then, as a share of ET0 (FAO-56: low values for the early season). */
const BARE = 0.3;
/** The same soil kept damp on purpose while seed comes up. */
const SEEDBED = 0.6;
const KC_CEILING = 2.5;
const SPROUT_DAYS = 14;
/** Water given to a pot that runs out of the bottom. */
const DRAINS = 1.1;

/** Extra drying through or because of the walls, for a small container. Big ones feel it less. */
const WALL_DRYING: Record<Material, number> = {
  fabric: 1.35, terracotta: 1.3, bucket: 1.2, plastic: 1.15, galvanized: 1.2, corrugated: 1.1, barrel: 1.05, glazed: 1,
  cedar: 1, weathered: 1, painted: 1, block: 1.05, brick: 1.05, stone: 1, mound: 1,
};
const WALL_WORDS: Partial<Record<Material, string>> = {
  fabric: 'Fabric bags dry out through the sides.', terracotta: 'Clay dries out through the sides.',
  bucket: 'A bucket in the sun runs hot and holds little.', galvanized: 'Metal sides run hot in the sun.', plastic: 'A pot in the sun runs hot and holds little.',
};

const sqft = (b: Bed) => polyArea(soilOutline(b)) / 144;
const closed = (b: Bed) => !b.open;

let fallback: DailyNormals | null = null;
/** The town's ordinary weather for a day. A town typed in by hand has none, so it borrows Ohio's. */
export function normalDay(site: Site, day: DayNum): Weather {
  const c = site.garden.climate;
  const d = c.daily ?? (fallback ??= eastCantonNormals().daily);
  const shift = !c.daily && c.hemisphere === 'south' ? 182 : 0;
  const i = (Math.min(365, dayOfYear(day)) - 1 + shift) % 365;
  return { day, rainIn: d.rainIn[i]!, et0In: d.et0In[i]!, minF: d.tMin[i]!, maxF: d.tMax[i]! };
}

/** The first day of the year a normal afternoon reaches 80°F, or null where it never does. */
export function hotFrom(site: Site, year: number): DayNum | null {
  const jan1 = dayFromParts(year, 1, 1);
  for (let i = 0; i < 365; i++) if (normalDay(site, jan1 + i).maxF >= 80) return jan1 + i;
  return null;
}

/** The crop coefficient at full canopy, easing to its late value over the last quarter of an annual's life. */
function kcOn(p: Planted, day: DayNum): number {
  const [, mid, end] = p.crop.body.kc;
  const { life } = p;
  if (life.perennial || life.out === null) return mid;
  const t = (day - life.in) / Math.max(1, life.out - life.in);
  return t <= 0.75 ? mid : mid + (end - mid) * Math.min(1, (t - 0.75) / 0.25);
}

/**
 * Ground shaded by one planting's leaves, square feet. `alone` (0 to 1) is how much it stands by
 * itself: light reaches a lone plant from the sides too, through more leaf than straight down.
 */
function cover(p: Planted, day: DayNum, alone: number): number {
  const { r } = sizeOn(p.crop.body, p.life, day);
  const n = p.at.length;
  if (r <= 0 || n === 0) return 0;
  const leaves = n * Math.PI * r * r;
  const span = Math.max(Math.PI * r * r, Math.max(0, p.planting.w - p.spacing + 2 * r) * Math.max(0, p.planting.l - p.spacing + 2 * r));
  const ground = Math.min(leaves, span);
  return (ground * (1 - Math.pow(1 - p.crop.body.density, (leaves / ground) * (1 + 0.5 * alone)))) / 144;
}

interface Use { gallons: number; cover: number; lead: Planted | null; sprouting: boolean }
/** What a bed uses in one day at a given ET0. */
function useOn(site: Site, bed: Bed, day: DayNum, et0In: number): Use {
  const area = sqft(bed);
  const small = closed(bed) ? 1 / (1 + area / 6) : 0;
  let covered = 0, drink = 0, most = 0, sprouting = false, growing = false;
  let lead: Planted | null = null;
  for (const p of site.byBed.get(bed.id) ?? []) {
    if (day < p.life.in || (p.life.out !== null && day >= p.life.out)) continue;
    growing = true;
    if (p.planting.method === 'direct' && day < p.life.in + SPROUT_DAYS) sprouting = true;
    // Roots short of room make a small plant: its leaves stop where the soil runs out.
    const short = closed(bed) ? Math.min(1, soilGallons(bed) / Math.max(0.1, p.crop.body.minGallons * p.at.length)) : 1;
    const c = cover(p, day, small) * short;
    const { heightIn, spreadIn } = p.crop.body;
    const exposed = 1 + 1.2 * Math.min(1.2, heightIn / spreadIn) * small;
    const use = c * Math.min(KC_CEILING, kcOn(p, day) * exposed);
    covered += c;
    drink += use;
    if (use > most || !lead) { most = use; lead = p; }
  }
  if (!growing) return { gallons: 0, cover: 0, lead: null, sprouting: false };
  // Leaves of neighbors overlap, and some light always gets through to the soil of an open bed.
  const limit = area * 0.9;
  if (!closed(bed) && covered > limit) { drink *= limit / covered; covered = limit; }
  const bare = Math.max(0, area - covered) * (sprouting ? SEEDBED : BARE);
  const gal = soilCubicFeet(bed) * 7.48;
  const walls = closed(bed) ? 1 + (WALL_DRYING[bed.material] - 1) / (1 + gal / 60) : WALL_DRYING[bed.material];
  return { gallons: et0In * (drink + bare) * GAL_PER_IN_SQFT * walls * (closed(bed) ? DRAINS : 1), cover: covered, lead, sprouting };
}

/** Rain that does some good, gallons. Leaves over a pot throw much of it off onto the patio. */
function rainOn(bed: Bed, w: Weather, covered: number, real: boolean): number {
  const area = sqft(bed);
  // A real day under a tenth of an inch only wets the leaves. A normal day is an average of wet and
  // dry ones, so part of it is lost to drizzle and part runs through, above all in a pot.
  const useful = real ? (w.rainIn < 0.1 ? 0 : 0.9) : closed(bed) ? 0.5 : 0.75;
  const shed = closed(bed) ? 1 - 0.6 * Math.min(1, covered / area) : 1;
  return w.rainIn * useful * shed * area * GAL_PER_IN_SQFT;
}

/** Gallons the soil can give up before plants feel it. */
function reserve(bed: Bed, lead: Planted | null, covered: number): number {
  const area = sqft(bed);
  const roots = lead ? lead.crop.body.rootDepthIn : 10;
  if (closed(bed)) {
    // Potting mix holds about a fifth of its volume as water roots can get at, and growers water again when
    // some 60% of that is gone: past it a pot plant wilts by afternoon. Roots only reach so far across a trough.
    const reach = Math.min(1, Math.max(0.35, (covered * 1.6) / area)) * Math.min(1, roots / soilThick(bed));
    return soilCubicFeet(bed) * 7.48 * 0.2 * 0.6 * reach;
  }
  // Loam holds about 0.17 in of water per inch of depth, and 40% of it is easy to take (FAO-56 table
  // 22: 0.3 to 0.5 for vegetables). Most roots that matter are in the top 18 inches.
  const ground = bed.h <= 2 ? 12 : 0;
  return area * Math.min(18, roots, soilThick(bed) + 12 + ground) * 0.17 * 0.4 * GAL_PER_IN_SQFT;
}

// Watering days are fixed days of the week (or every other calendar day), so the plan does not slide
// forward each time it is opened: Saturday, Tuesday and Saturday, every other day, every day.
type Times = 1 | 2 | 3.5 | 7;
const TIMES: Times[] = [1, 2, 3.5, 7];
const DUE: Record<Times, (d: DayNum) => boolean> = { 1: (d) => weekday(d) === 5, 2: (d) => weekday(d) === 1 || weekday(d) === 5, 3.5: (d) => d % 2 === 0, 7: () => true };
const OFTEN: Record<Times, string> = { 1: 'once a week', 2: 'twice a week', 3.5: 'every 2 days', 7: 'every day' };
const round = (x: number, big: boolean) => (big ? Math.round(x) : Math.round(x * 10) / 10);
const galWords = (x: number) => (x < 1.25 ? (x < 0.15 ? 'a couple of cups' : x < 0.4 ? 'a quart' : x < 0.65 ? 'half a gallon' : x < 0.9 ? 'three quarters of a gallon' : 'a gallon') : `${x < 10 ? Math.round(x * 2) / 2 : Math.round(x)} gallons`);

function shareWords(x: number, real: boolean): string {
  const verb = real ? 'Rain this week brings' : 'Rain usually brings';
  if (x < 0.08) return real ? 'No rain to speak of this week.' : 'Rain hardly helps.';
  return `${verb} ${x < 0.2 ? 'a little' : x < 0.42 ? 'about a third' : x < 0.6 ? 'about half' : x < 0.75 ? 'more than half' : 'nearly all'} of it.`;
}

/** What every bed and pot needs over the 7 days starting on `day`. */
export function waterBeds(site: Site, day: DayNum, weather?: readonly Weather[]): BedWater[] {
  const real = new Map((weather ?? []).map((w) => [w.day, w]));
  return [...site.beds.values()].map((bed) => waterBed(site, bed, day, real));
}

function waterBed(site: Site, bed: Bed, day: DayNum, real: Map<DayNum, Weather>): BedWater {
  const area = sqft(bed);
  const on = (d: DayNum) => real.get(d) ?? normalDay(site, d);
  const step = (d: DayNum) => {
    const w = on(d);
    const use = useOn(site, bed, d, w.et0In);
    return { w, use, rain: rainOn(bed, w, use.cover, real.has(d)) };
  };
  const week = Array.from({ length: 7 }, (_, i) => step(day + i));
  const none = (why: string, uses = 0, rain = 0): BedWater => ({
    bedId: bed.id, name: bed.name, inches: 0, gallons: 0, usesGallons: round(uses, area > 6), rainGallons: round(rain, area > 6), howOften: 'not this week', days: [], each: 0, why, text: why,
  });
  const last = [...week].reverse().find((s) => s.use.lead)?.use;
  const lead = last?.lead;
  if (!last || !lead) return none('Nothing is growing here this week.');
  if (week.every((s) => s.w.maxF < 42)) return none('It is too cold for anything to drink much. Leave it alone.');

  // Carry the soil day by day. A gardener who keeps up starts the week with the easy water half used;
  // rain in the past week can only make that better. Rain on wet soil runs through and is not counted.
  const holds = Math.max(0.05, reserve(bed, lead, last.cover));
  const half = holds / 2;
  let dry = half;
  for (let d = day - 7; d < day; d++) {
    if (!real.has(d)) continue;
    const s = step(d);
    dry = Math.min(half, Math.max(0, dry + s.use.gallons - s.rain));
  }
  let need = 0, uses = 0, rain = 0;
  for (const s of week) {
    dry += s.use.gallons;
    uses += s.use.gallons;
    const got = Math.min(dry, s.rain);
    rain += got;
    dry -= got;
    if (dry > holds) { need += dry - half; dry = half; }
  }
  need += Math.max(0, dry - half);

  const known = week.some((s) => real.has(s.w.day));
  const sprouting = week.some((s) => s.use.sprouting);
  if (need < Math.max(0.12 * area * GAL_PER_IN_SQFT, 0.1 * holds, 0.15)) {
    const wet = rain >= uses * 0.5;
    return none(wet ? (known ? 'Rain covers it this week.' : `Normal rain covers it at this time of year. In a week with no rain, give it ${galWords(uses)}.`) : 'The soil is still holding enough water.', uses, rain);
  }
  const wanted = Math.max(need / holds - 0.15, sprouting ? 3 : 0);
  const times = TIMES.find((c) => c >= wanted) ?? 7;
  const days: DayNum[] = [];
  for (let i = 0; i < 7; i++) {
    if (!DUE[times](day + i)) continue;
    let d = day + i;
    // Put it off while real rain is due, unless the week runs out first.
    while (times < 7 && d < day + 6 && (real.get(d)?.rainIn ?? 0) >= 0.25) d++;
    if (!days.includes(d)) days.push(d);
  }
  const gallons = round(need, need >= 20);
  const each = round(need / times, need / times >= 5);
  const howOften = times === 7 && need / 7 > holds * 1.05 ? 'twice a day' : OFTEN[times];

  const g = sizeOn(lead.crop.body, lead.life, day + 6).g;
  const inBed = (site.byBed.get(bed.id) ?? []).filter((p) => day + 6 >= p.life.in && (p.life.out === null || day < p.life.out));
  const count = inBed.reduce((s, p) => s + (p.crop.id === lead.crop.id ? p.at.length : 0), 0);
  const name = count === 1 ? lead.crop.plant.name.toLowerCase() : plural(lead.crop.plant.name);
  const age = g > 0.85 ? 'full-grown ' : g < 0.35 ? 'young ' : '';
  const others = inBed.some((p) => p.crop.id !== lead.crop.id);
  const one = count === 1 && !others;
  const daily = uses / 7;
  const why = [
    sprouting && lead.life.in + SPROUT_DAYS > day && !lead.life.asPlant
      ? 'Seeds are coming up, so keep the top inch damp.'
      : `The ${age}${name}${others ? ' and the rest' : ''} ${one ? 'uses' : 'use'} about ${daily < 1.5 && closed(bed) ? `${galWords(daily)} a day` : `${galWords(uses)} a week`}.`,
    shareWords(rain / uses, known),
    closed(bed) && area < 12 && WALL_WORDS[bed.material] ? WALL_WORDS[bed.material]! : '',
  ].filter(Boolean).join(' ');
  return { bedId: bed.id, name: bed.name, inches: Math.round((gallons / area / GAL_PER_IN_SQFT) * 100) / 100, gallons, usesGallons: round(uses, area > 6), rainGallons: round(rain, area > 6), howOften, days, each, why, text: `${cap(howOften)}, about ${galWords(each)}${times === 1 ? '' : ' each time'}. ${why}` };
}

/** Which beds to water on each of the next 7 days, and how many gallons each. */
export function weekPlan(site: Site, day: DayNum, weather?: readonly Weather[]): WaterDay[] {
  const beds = waterBeds(site, day, weather);
  return Array.from({ length: 7 }, (_, i) => {
    const today = beds.filter((b) => b.days.includes(day + i)).map((b) => ({ bedId: b.bedId, name: b.name, gallons: b.each }));
    return { day: day + i, beds: today, gallons: Math.round(today.reduce((s, b) => s + b.gallons, 0) * 10) / 10 };
  });
}

/** Gallons to give by hand in each month of the plan year, in a normal year. Dry years need more. */
export function seasonGallons(site: Site): { month: number; gallons: number }[] {
  const y = site.garden.year;
  return Array.from({ length: 12 }, (_, m) => {
    let total = 0;
    const first = dayFromParts(y, m + 1, 1);
    for (const bed of site.beds.values()) {
      let short = 0;
      for (let d = first; d < first + daysInMonth(y, m + 1); d++) {
        const w = normalDay(site, d);
        const u = useOn(site, bed, d, w.et0In);
        if (u.lead) short += u.gallons - rainOn(bed, w, u.cover, false);
      }
      total += Math.max(0, short);
    }
    return { month: m + 1, gallons: Math.round(total) };
  });
}

/** How many days a barrel of `gallons` keeps the whole garden going from `day` with no rain at all. Stops at 365. */
export function rainBarrelDays(site: Site, gallons: number, day: DayNum): number {
  let left = gallons;
  for (let i = 0; i < 365; i++) {
    const { et0In } = normalDay(site, day + i);
    for (const bed of site.beds.values()) left -= useOn(site, bed, day + i, et0In).gallons;
    if (left < 0) return i;
  }
  return 365;
}
