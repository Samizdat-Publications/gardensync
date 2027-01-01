// May this plant go here? The verdict, in order of what would actually go wrong, with the reason in
// words and the plants to blame. Used while dragging, when suggesting, and to find trouble later.
import type { DayNum } from '../domain/dates';
import { dayFromParts } from '../domain/dates';
import type { Bed, Garden, Planting } from '../garden/model';
import { rootDepth, soilDepth, soilGallons, soilOutline, edgeDistance, toGarden } from '../garden/shapes';
import { castersOn, plantingCasters, planted, raysOn, type Planted, type Site } from '../garden/site';
import { crop } from './body';
import { friendship, type Friendship } from './friends';
import { sizeOn, type Life } from './growth';
import { shadeBlame, sunHoursAt, type Caster } from './shade';
import { justGrew, repeats } from './rotation';
import { rootsAt } from './trees';
import { offSeason } from './season';
import { tooLate } from './timing';
import { cap, dayWords, half, heightWords, hoursWords, monthWords, plural, lower, verbFor } from './words';

export type FitCode = 'outside' | 'depth' | 'volume' | 'crowd' | 'shaded' | 'shades' | 'season' | 'foe' | 'friend' | 'cool-shade' | 'sun-ok' | 'less-sun' | 'later-shade' | 'later-shades' | 'late' | 'small-pot' | 'spreads' | 'rotation' | 'off-season' | 'roots';
export interface FitReason {
  code: FitCode;
  text: string;
  /** The same in a few words, for a list. */
  short?: string;
  /** Planting ids this is about. */
  who: string[];
}
export interface Verdict {
  ok: boolean;
  /** Hours of direct sun here, averaged over the plant's main growing time. */
  sun: number;
  blocks: FitReason[];
  cautions: FitReason[];
  goods: FitReason[];
  /** The nearest plant in the same bed while both are growing, stem to stem. */
  near: { name: string; inches: number } | null;
  /** 0 to 1, for ranking spots. */
  score: number;
}

/** Days that stand for the plant's growing life: getting going, filling out, at its best. */
export function sampleDays(one: Planted, garden: Garden): DayNum[] {
  const { life } = one;
  if (life.perennial) {
    const y = Math.max(garden.year, 0);
    return [dayFromParts(y, 6, 1), dayFromParts(y, 7, 15), dayFromParts(y, 8, 25)];
  }
  const full = one.crop.body.daysToFullSize;
  const end = Math.min(life.out ?? life.in + full * 1.5, life.in + full * 1.7);
  const span = Math.max(10, end - life.in);
  return [0.4, 0.68, 0.94].map((t) => Math.round(life.in + span * t));
}

const overlap = (a: Life, b: Life): [number, number] | null => {
  const s = Math.max(a.in, b.in);
  const e = Math.min(a.out ?? Infinity, b.out ?? Infinity);
  return e > s ? [s, e] : null;
};

/**
 * Small plants stand a little closer than the packet says and do fine; square foot gardens run on it.
 * Big leafy ones pay for it with blight, so from 18 inches up they get their whole distance.
 */
const slack = (spacing: number) => 0.84 + 0.16 * Math.max(0, Math.min(1, (spacing - 12) / 6));
/** How far a stem has to stand from the wall, in inches. */
const stemRoom = (spacing: number) => Math.min(spacing * 0.3, 3);
/** In a pot the soil is the limit, and gallons for each plant are counted separately. */
const IN_POT = 0.75;
/**
 * Pumpkins and winter squash are planted a few feet apart and then run over everything in between.
 * Low plants drown under them; corn and other tall ones stand above, and two vines can share the ground.
 */
function vines(v: Planted, o: Planted, g: number): number {
  const b = v.crop.body, n = o.crop.body;
  return b.habit === 'sprawler' && b.spreadIn >= 60 && n.habit !== 'sprawler' && n.heightIn < 48 ? b.spreadIn * 0.375 * Math.pow(g, 0.8) : 0;
}
/** Distance two plants need, given how big each is while both are in the ground. */
function needed(a: Planted, b: Planted): number {
  const o = overlap(a.life, b.life);
  if (!o) return 0;
  const end = Math.min(o[1], o[0] + 400);
  let need = 0;
  for (const t of [0.3, 0.65, 0.98]) {
    const d = Math.round(o[0] + (end - o[0]) * t);
    const ga = sizeOn(a.crop.body, a.life, d).g;
    const gb = sizeOn(b.crop.body, b.life, d).g;
    need = Math.max(need, (a.spacing * Math.pow(ga, 0.8) + b.spacing * Math.pow(gb, 0.8)) / 2, vines(a, b, ga), vines(b, a, gb));
  }
  const small = Math.min(a.spacing, b.spacing);
  return Math.max(2, need * slack(small) * (!a.bed.open && small <= 12 ? IN_POT : 1));
}

interface Ctx { site: Site; casters: Map<DayNum, Caster[]>; alone: Map<string, { avg: number; worst: number }> }
const ctxMemo = new WeakMap<Site, Map<string, Ctx>>();
/** Shared work for many trial spots: casters per day, and each neighbor's sun as things stand. */
function context(site: Site, without: string): Ctx {
  let m = ctxMemo.get(site);
  if (!m) ctxMemo.set(site, (m = new Map()));
  let c = m.get(without);
  if (!c) m.set(without, (c = { site, casters: new Map(), alone: new Map() }));
  return c;
}
function castersFor(c: Ctx, day: DayNum, without: string): Caster[] {
  let k = c.casters.get(day);
  if (!k) c.casters.set(day, (k = castersOn(c.site, day, without)));
  return k;
}

const pickSpots = (one: Planted, near?: { x: number; y: number }, max = 4) => {
  if (one.at.length <= max) return one.at;
  if (near) return [...one.at].sort((a, b) => Math.hypot(a[0] - near.x, a[1] - near.y) - Math.hypot(b[0] - near.x, b[1] - near.y)).slice(0, max);
  const n = one.at.length;
  return [one.at[0]!, one.at[Math.floor(n / 3)]!, one.at[Math.floor((2 * n) / 3)]!, one.at[n - 1]!];
};

/** Average direct sun over the plant's growing life at its leaf height. */
function lifeSun(one: Planted, garden: Garden, casters: (d: DayNum) => Caster[], spots = pickSpots(one)): { avg: number; worstDay: DayNum; worst: number } {
  let sum = 0, worst = Infinity, worstDay = one.life.in;
  const days = sampleDays(one, garden);
  for (const d of days) {
    const size = sizeOn(one.crop.body, one.life, d);
    const z = soilDepth(one.bed) + Math.max(2, size.h * 0.62);
    const rays = raysOn(garden, d);
    const cs = casters(d);
    let day = 0;
    for (const [x, y] of spots) day += sunHoursAt(x, y, z, rays, cs, one.planting.id);
    day /= Math.max(1, spots.length);
    sum += day;
    if (day < worst) { worst = day; worstDay = d; }
  }
  return { avg: sum / days.length, worst, worstDay };
}

/** Leaves that catch blight or mildew when they stay damp. */
const DAMP = new Set<string>(['Solanaceae', 'Cucurbitaceae']);
/** Spreads by runners until something stops it. */
const RUNNERS = new Set(['mint']);
/** Enough light over the whole season, but well under what it needs by the end of it: worth a word, not a refusal. */
const LATE = 0.75;
const ROOT_RANK = { none: 0, near: 1, under: 2, walnut: 3 } as const;
/** The plant that takes the most light from this one on a day, if a plant is to blame at all. */
function culpritAt(site: Site, ctx: Ctx, garden: Garden, one: Planted, day: DayNum, without: string): Planted | undefined {
  const [x, y] = one.at[0]!;
  const size = sizeOn(one.crop.body, one.life, day);
  const blame = shadeBlame(x, y, soilDepth(one.bed) + Math.max(2, size.h * 0.62), raysOn(garden, day), castersFor(ctx, day, without));
  return blame[0] ? site.planted.get(blame[0].id) : undefined;
}

export interface TrialOptions {
  /** Skip the slower check of what this plant would do to its neighbors. */
  quick?: boolean;
}

/** Judge a planting, whether it is already in the garden or only being held over it. */
export function judge(site: Site, p: Planting, opts: TrialOptions = {}): Verdict {
  const garden = site.garden;
  const bed = site.beds.get(p.bedId);
  const blocks: FitReason[] = [], cautions: FitReason[] = [], goods: FitReason[] = [];
  const none: Verdict = { ok: false, sun: 0, blocks, cautions, goods, near: null, score: 0 };
  const one = bed && planted(p, bed, garden);
  if (!bed || !one) return none;
  const { body, plant } = one.crop;
  const name = lower(plant.name);
  const many = plural(plant.name);

  if (one.spots.length === 0) {
    blocks.push({ code: 'outside', who: [], text: `Too close to the edge. Keep ${many} on the soil.` });
    return none;
  }
  // 1. In time. Only for something new: what is already planned has its own list of jobs.
  const wait = site.planted.has(p.id) ? null : tooLate(p, garden);
  if (wait !== null) blocks.push({ code: 'late', who: [], text: `It is too late to start ${many} here this year. The next good day is ${dayWords(wait)}.` });

  // 2. Enough soil under it.
  const deep = rootDepth(bed);
  if (body.minSoilDepthIn > deep + 0.5) {
    blocks.push({ code: 'depth', who: [], text: `${cap(many)} ${verbFor(plant.name, 'needs', 'need')} ${Math.round(body.minSoilDepthIn)} inches of soil. This ${bed.open ? 'bed' : 'one'} has about ${Math.round(deep)}.` });
  }
  const mates = (site.byBed.get(bed.id) ?? []).filter((o) => o.planting.id !== p.id);
  if (!bed.open) {
    const gal = soilGallons(bed);
    let used = body.minGallons * one.at.length;
    const sharing: Planted[] = [];
    for (const m of mates) if (overlap(m.life, one.life)) { used += m.crop.body.minGallons * m.at.length * 0.8; sharing.push(m); }
    // Roots share better in a big trough than the single-pot numbers say.
    const room = gal * (gal > 30 ? 1.5 : 1.12);
    if (used > room) {
      blocks.push({
        code: 'volume', who: sharing.map((s) => s.planting.id),
        text: body.minGallons > room
          ? `Too small. ${cap(many)} ${verbFor(plant.name, 'needs', 'need')} at least ${Math.ceil(body.minGallons)} gallons of soil each, and this holds ${gal < 1 ? 'less than one' : Math.round(gal)}.`
          : `Not enough soil left. This holds ${Math.round(gal)} gallons and ${sharing.length ? 'what is in it uses most of that' : 'that is too many plants for it'}.`,
      });
    } else if (!sharing.length && gal / one.at.length < body.minGallons * 1.7 && body.heightIn * body.spreadIn > 600) {
      cautions.push({ code: 'small-pot', who: [], text: `It will live in this, but only just. Expect to water every day in July, and to pick less than from ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} in a bed.` });
    }
  }
  if (RUNNERS.has(one.crop.id)) {
    if (!bed.open && !mates.length) goods.push({ code: 'spreads', who: [], text: `A pot of its own is the right place. ${cap(name)} runs under the soil and takes over a bed.` });
    else cautions.push({ code: 'spreads', who: mates.map((m) => m.planting.id), text: `${cap(name)} runs under the soil and will take over in here. Give it a pot of its own.` });
  }

  // 3. Its stem clear of the wall. In a pot that is too small this is not the thing to talk about.
  const clear = stemRoom(one.spacing);
  const poly = soilOutline(bed);
  if (!blocks.length && one.spots.some(([x, y]) => edgeDistance(poly, x, y) < clear)) {
    blocks.push({ code: 'outside', who: [], text: `Too close to the edge. Keep ${many} at least ${Math.max(1, Math.round(clear))} inches from the side.` });
  }

  // 4. Elbow room at full size.
  let tight: { o: Planted; d: number; need: number } | null = null;
  let near: Verdict['near'] = null;
  for (const o of mates) {
    const need = needed(one, o);
    if (need === 0) continue;
    for (const [ax, ay] of one.spots) {
      for (const [bx, by] of o.spots) {
        const d = Math.hypot(ax - bx, ay - by);
        if (!near || d < near.inches) near = { name: lower(o.crop.plant.name), inches: d };
        if (d < need - 0.5 && (!tight || d / need < tight.d / tight.need)) tight = { o, d, need };
      }
    }
  }
  if (tight) {
    const other = tight.o.crop;
    const bigger = other.body.spreadIn >= body.spreadIn ? other : one.crop;
    const next = `${other.id === one.crop.id ? 'next ' : ''}${lower(other.plant.name)}`;
    blocks.push({
      code: 'crowd', who: [tight.o.planting.id],
      short: `Only ${Math.floor(tight.d)} inches from the ${next}. They need ${Math.ceil(tight.need)}.`,
      text: `Too close to the ${next}. Keep their stems ${Math.ceil(tight.need)} inches apart. This is ${Math.floor(tight.d)}. ${Math.min(one.spacing, tight.o.spacing) >= 18 && DAMP.has(one.crop.plant.family) && DAMP.has(other.plant.family)
        ? 'Any closer and no air moves through the leaves. They stay wet, and that is how blight and mildew start.'
        : `A full-grown ${lower(bigger.plant.name)} is ${heightWords(bigger.body.spreadIn)} across.`}`,
    });
  }

  // 5. Light, both ways.
  const ctx = context(site, p.id);
  const light = lifeSun(one, garden, (d) => castersFor(ctx, d, p.id));
  const sun = light.avg;
  if (sun < body.sunHours.min) {
    const [x, y] = one.at[0]!;
    const size = sizeOn(body, one.life, light.worstDay);
    const blame = shadeBlame(x, y, soilDepth(bed) + Math.max(2, size.h * 0.62), raysOn(garden, light.worstDay), castersFor(ctx, light.worstDay, p.id));
    const first = blame[0];
    const culprit = first ? site.planted.get(first.id) : undefined;
    const prop = first ? garden.props.find((q) => q.id === first.id) : undefined;
    const why = culprit
      ? `By ${monthWords(light.worstDay)} the ${culprit.crop.plant.name.toLowerCase()} is ${heightWords(sizeOn(culprit.crop.body, culprit.life, light.worstDay).h)} tall and leaves this spot ${hoursWords(light.worst)} of sun.`
      : prop ? `The ${prop.name.toLowerCase()} leaves this spot ${hoursWords(light.worst)} of sun.` : `This spot gets ${hoursWords(sun)} of sun.`;
    blocks.push({ code: 'shaded', who: first ? [first.id] : [], short: `Gets ${hoursWords(light.worst)} of sun${culprit ? ` behind the ${lower(culprit.crop.plant.name)}` : prop ? ` beside the ${prop.name.toLowerCase()}` : ''}. Needs ${hoursWords(body.sunHours.min)}.`, text: `${why} ${cap(name)} needs ${hoursWords(body.sunHours.min)} or more.` });
  } else if (light.worst < body.sunHours.min * LATE && culpritAt(site, ctx, garden, one, light.worstDay, p.id)) {
    const c = culpritAt(site, ctx, garden, one, light.worstDay, p.id)!;
    cautions.push({ code: 'later-shade', who: [c.planting.id], text: `Fine at first. By ${monthWords(light.worstDay)} the ${lower(c.crop.plant.name)} will stand over it at midday and leave ${hoursWords(light.worst)} of sun. The south side of the ${lower(c.crop.plant.name)} is brighter.` });
  } else if (sun < body.sunHours.good - 0.75 && !body.shadeGain) {
    cautions.push({ code: 'less-sun', who: [], text: `${hoursWords(sun)} of sun here. It will grow, but ${many} do better with ${hoursWords(body.sunHours.good)}.` });
  }

  // Under the soil, a tree is wider than it looks.
  const roots = one.at.map(([x, y]) => rootsAt(garden, bed, one.crop.id, x, y)).sort((a, b) => ROOT_RANK[b?.what ?? 'none'] - ROOT_RANK[a?.what ?? 'none'])[0];
  if (roots) {
    const tree = roots.tree.name.trim().toLowerCase() || 'tree', who = [roots.tree.id];
    if (roots.what === 'walnut') blocks.push({ code: 'roots', who, short: `Walnut roots poison ${many}.`, text: `Black walnut roots make a poison that wilts ${many}, and they reach about as far out as the tree is tall. Beans, carrots, onions, corn and squash do not mind. Or grow ${many} in a pot.` });
    else if (roots.what === 'under' && body.sunHours.min >= 6) blocks.push({ code: 'roots', who, short: `Under the ${tree}, whose roots take the water and food.`, text: `This is under the ${tree}. Its roots fill the soil here, and come up into a raised bed too. They get to the water and food before ${many} can. Move farther out, or use a pot.` });
    else cautions.push({ code: 'roots', who, text: roots.what === 'under' ? `The ${tree} drinks from this soil too. Water twice as often here, and feed it every spring.` : `Roots of the ${tree} reach this far. Expect to water and feed more than in the other beds.` });
  }

  if (!opts.quick) {
    const reach = body.heightIn * 2.2 + body.spreadIn;
    const [cx, cy] = toGarden(bed, p.x, p.y);
    for (const o of site.planted.values()) {
      if (o.planting.id === p.id || !overlap(o.life, one.life)) continue;
      const spots = pickSpots(o, { x: cx, y: cy }, 3);
      if (!spots.length || Math.hypot(spots[0]![0] - cx, spots[0]![1] - cy) > reach) continue;
      if (o.crop.body.heightIn > body.heightIn * 1.25) continue;
      const key = `${o.planting.id}|${spots.map((s) => s[0].toFixed(0) + s[1].toFixed(0)).join()}`;
      let before = ctx.alone.get(key);
      if (before === undefined) ctx.alone.set(key, (before = lifeSun(o, garden, (d) => castersFor(ctx, d, p.id), spots)));
      const after = lifeSun(o, garden, (d) => [...castersFor(ctx, d, p.id), ...plantingCasters(one, sizeOn(body, one.life, d))], spots);
      const need = o.crop.body.sunHours.min;
      const on = plural(o.crop.plant.name);
      // Only a loss someone could notice: hours are told to the half, so 6 that becomes 6 is no reason.
      if (half(after.avg) < need && half(before.avg) >= need && before.avg - after.avg >= 0.75) {
        blocks.push({ code: 'shades', who: [o.planting.id], short: `Shades the ${on} down to ${hoursWords(after.avg)} of sun. They need ${hoursWords(need)}.`, text: `Here it would put the ${on} in the dark: ${hoursWords(after.avg)} of sun instead of ${hoursWords(before.avg)}, and they need ${hoursWords(need)}.` });
      } else if (after.worst < need * LATE && before.worst >= need * LATE) {
        cautions.push({ code: 'later-shades', who: [o.planting.id], text: `By ${monthWords(after.worstDay)} it will stand over the ${on} at midday and leave ${hoursWords(after.worst)} of sun. The north side of the ${on} is kinder to both.` });
      } else if (o.crop.body.shadeGain && before.avg - after.avg > 0.8) {
        goods.push({ code: 'cool-shade', who: [o.planting.id], text: `Its shade keeps the ${on} cooler in the heat.` });
      }
    }
  }
  if (body.shadeGain && sun >= body.sunHours.min && sun < body.sunHours.good + 1.5) {
    goods.push({ code: 'cool-shade', who: [], text: `Some shade here in the hot part of summer. ${cap(many)} like that and last longer.` });
  }

  // 6. Company.
  for (const f of friendship(site, one)) {
    (f.good ? goods : cautions).push({ code: f.good ? 'friend' : 'foe', who: [f.other], text: f.text });
  }

  const again = repeats(bed, p) ?? justGrew(site, one);
  if (again) cautions.push({ code: 'rotation', who: [], text: again });

  // 7. A season to grow in.
  if (!one.phases) cautions.push({ code: 'season', who: [], text: `No good planting window for ${many} here this year. Dates are a guess.` });
  else {
    const off = offSeason(one, garden);
    if (off) cautions.push({ code: 'off-season', who: [], text: off });
  }

  const sunScore = Math.min(1, sun / Math.max(1, body.sunHours.good));
  const shadeBonus = body.shadeGain && sun < body.sunHours.good + 2 ? 0.1 : 0;
  const friends = goods.filter((g) => g.code === 'friend').length, foes = cautions.filter((g) => g.code === 'foe' || g.code === 'later-shade' || g.code === 'later-shades' || g.code === 'small-pot' || g.code === 'rotation' || g.code === 'off-season' || g.code === 'roots').length;
  const score = blocks.length ? 0 : Math.max(0.05, Math.min(1, 0.72 * sunScore + shadeBonus + 0.1 * Math.min(2, friends) - 0.2 * foes - (RUNNERS.has(one.crop.id) && (bed.open || mates.length) ? 0.5 : 0)));
  return { ok: blocks.length === 0, sun, blocks, cautions, goods, near, score };
}

export interface Trouble { planting: string; verdict: Verdict }
/** Is this planting somewhere it will not do well? Spots the gardener insisted on are theirs to judge. */
export function troubleWith(site: Site, p: Planting): Trouble | null {
  if (p.forced || p.actual?.ended || p.actual?.failed) return null;
  const verdict = judge(site, p);
  return verdict.blocks.length ? { planting: p.id, verdict } : null;
}
/** Everything in a spot where it will not do well. */
export const troubles = (site: Site): Trouble[] => site.garden.plantings.flatMap((p) => troubleWith(site, p) ?? []);

/**
 * Where something let go at a point in a bed really stands: whole inches, all of a patch inside the
 * boards, and in the middle of a small pot when it is nearly there already.
 */
export function standAt(bed: Bed, p: Pick<Planting, 'w' | 'l' | 'spacing' | 'plantId'>, x: number, y: number): [number, number] {
  const poly = soilOutline(bed);
  const small = Math.max(bed.w, bed.l) <= 32;
  const space = p.spacing ?? crop(p.plantId)?.body.spacingIn ?? 99;
  const lim = (v: number, axis: 0 | 1, size: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const q of poly) { lo = Math.min(lo, q[axis]); hi = Math.max(hi, q[axis]); }
    // Where a second one could never fit beside it, a plant stands in the middle of the pot.
    if (small && space * 0.7 > hi - lo - 3) return Math.round((lo + hi) / 2);
    // One big plant may lean over the side. A block of small ones may not.
    const half = (size < 1.5 * space ? Math.min(size, 7) : size) / 2;
    const at = hi - lo <= half * 2 ? (lo + hi) / 2 : Math.max(lo + half, Math.min(hi - half, v));
    return Math.round(small && Math.abs(at) <= 2 ? 0 : at);
  };
  let sx = lim(x, 0, p.w), sy = lim(y, 1, p.l);
  // Round pots: what the square limits let through can still be too near the side.
  const clear = stemRoom(space);
  for (let i = 0; small && i < 12 && (sx || sy) && edgeDistance(poly, sx, sy) < clear; i++) {
    if (Math.abs(sx) >= Math.abs(sy)) sx -= Math.sign(sx); else sy -= Math.sign(sy);
  }
  return [sx, sy];
}

/** Good enough to stand in, but not what anybody would choose: beside a bad neighbor, or in shade to come. */
const POOR = new Set<FitCode>(['foe', 'later-shade', 'later-shades', 'rotation', 'roots']);
export const poor = (v: Verdict): FitReason | undefined => v.cautions.find((c) => POOR.has(c.code));

/**
 * The closest spot that works, looking outward from where the plant was dropped. A spot with nothing
 * against it is worth another foot and a half. `reach`: look no further than this many inches, in the
 * same bed only.
 */
export function nearestGood(site: Site, p: Planting, budgetMs = 60, reach = Infinity): { planting: Planting; verdict: Verdict; moved: number } | null {
  const t0 = performance.now();
  const tryAt = (bed: Bed, x: number, y: number) => {
    const [sx, sy] = standAt(bed, p, x, y);
    const q = { ...p, bedId: bed.id, x: sx, y: sy };
    const quick = judge(site, q, { quick: true });
    if (!quick.ok) return null;
    const full = judge(site, q);
    return full.ok ? { planting: q, verdict: full } : null;
  };
  const home = site.beds.get(p.bedId);
  let spare: { planting: Planting; verdict: Verdict; moved: number } | null = null;
  if (home) {
    for (let r = 2; r <= Math.min(reach, Math.max(home.w, home.l)); r += r < 12 ? 2 : 4) {
      const n = Math.max(8, Math.round((Math.PI * 2 * r) / 5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const x = Math.round(p.x + r * Math.cos(a)), y = Math.round(p.y + r * Math.sin(a));
        if (Math.abs(x) > home.w / 2 || Math.abs(y) > home.l / 2) continue;
        const hit = tryAt(home, x, y);
        if (hit && !poor(hit.verdict)) return { ...hit, moved: r };
        if (hit) spare ??= { ...hit, moved: r };
      }
      if (performance.now() - t0 > budgetMs || (spare && r > spare.moved + 18)) break;
    }
    if (spare) return spare;
  }
  if (reach < Infinity) return null;
  const from = home ? toGarden(home, p.x, p.y) : ([0, 0] as const);
  const others = [...site.beds.values()].filter((b) => b.id !== p.bedId).sort((a, b) => Math.hypot(a.x - from[0], a.y - from[1]) - Math.hypot(b.x - from[0], b.y - from[1]));
  for (const bed of others) {
    // From the middle out, so a pot is tried where its one good spot is.
    const steps = (half: number) => [0, ...Array.from({ length: Math.max(0, Math.floor((half - 3) / 6)) }, (_, i) => [(i + 1) * 6, (i + 1) * -6]).flat()];
    for (const y of steps(bed.l / 2))
      for (const x of steps(bed.w / 2)) {
        const hit = tryAt(bed, x, y), moved = Math.hypot(bed.x - from[0], bed.y - from[1]);
        if (hit && !poor(hit.verdict)) return { ...hit, moved };
        if (hit) spare ??= { ...hit, moved };
      }
    if (performance.now() - t0 > budgetMs * 3) break;
  }
  return spare;
}

export { dayWords };
export type { Friendship };
