// The jobs between planting and picking: feeding, covering, tying up, and looking for the one pest that
// matters. Each has its moment in the plant's own life, so they move when the planting moves.
// Sources for every number are in docs/v9/research/extension-numbers.md.
import { dayFromParts, type DayNum } from '../domain/dates';
import type { Planted, Site } from '../garden/site';
import { flowerDays, whenAged } from './growth';
import type { Job } from './plan';
import { normalDay } from './water';
import { cap, dayWords, listWords, plural } from './words';

export type CareKind = 'hill' | 'hill2' | 'scapes' | 'pinch' | 'feed' | 'check' | 'guard' | 'uncover';
export interface Every { days: number; until: DayNum }

interface Rule {
  kind: CareKind;
  who: string[];
  /** The first good day, or null when this planting does not need it. */
  day: (p: Planted, site: Site) => DayNum | null;
  /** How many days it can wait. */
  span?: number;
  /** For jobs that come round again: how often, and when to stop. */
  every?: { days: number; until: (p: Planted, site: Site, day: DayNum) => DayNum };
  title: (names: string) => string;
  steps: (p: Planted, site: Site) => string[];
  why: string;
}

const closed = (p: Planted) => !p.bed.open;
const frost = (site: Site, k: 'p10' | 'p50') => md(site.garden.climate.firstFrost[k], site.garden.year);
function md(s: string | null, year: number): DayNum | null { return s ? dayFromParts(year, +s.slice(0, 2), +s.slice(3)) : null; }
const flowers = (p: Planted) => flowerDays(p.crop.body, p.life, p.life.in + 60)?.start ?? null;
const stop = (p: Planted, site: Site, before: number): DayNum => (p.life.out ?? frost(site, 'p50') ?? p.life.in + 150) - before;

/** These insects live in North America. Elsewhere the job would send people looking for nothing. */
export function inNorthAmerica(site: Site): boolean {
  const at = site.garden.climate.place;
  return !at || (at.lat > 15 && at.lon > -170 && at.lon < -50);
}
/** The day a normal year has added up this many degree days since January 1, in Fahrenheit. */
export function degreeDay(site: Site, base: number, total: number): DayNum | null {
  const jan1 = dayFromParts(site.garden.year, 1, 1);
  let sum = 0;
  for (let i = 0; i < 365; i++) {
    const w = normalDay(site, jan1 + i);
    sum += Math.max(0, (w.minF + w.maxF) / 2 - base);
    if (sum >= total) return jan1 + i;
  }
  return null;
}

const CABBAGES = ['cabbage', 'broccoli', 'cauliflower', 'brussels-sprouts', 'kale', 'collards', 'kohlrabi', 'bok-choy'];
const SQUASH = ['zucchini', 'winter-squash', 'pumpkin'];
const VINES = [...SQUASH, 'cucumber', 'melon', 'watermelon'];
const AS_MUCH = 'as much as the bag says for that much bed. Scratch it into the top inch and water.';

const RULES: Rule[] = [
  {
    kind: 'guard', who: CABBAGES, day: (p) => (closed(p) ? null : p.life.in), span: 3,
    title: (n) => `Cover the ${n} against caterpillars`,
    steps: () => ['Lay light row cover over them the day they go in. It is a thin white cloth that lets in sun and rain.', 'Leave it loose so they can push it up, and bury or pin the edges all the way round.', 'None of these need bees, so it can stay on until they outgrow it or it gets hot.', 'No cover? Turn the leaves over twice a week and pick off anything green that crawls.'],
    why: 'The white butterflies in your garden are looking for these to lay eggs on. A cover that is on before they come beats anything you can spray.',
  },
  {
    kind: 'guard', who: VINES, day: (p, s) => (closed(p) || !inNorthAmerica(s) ? null : p.life.in), span: 3,
    title: (n) => `Cover the young ${n} against beetles`,
    steps: (p) => ['Lay light row cover over them as soon as they are in, and bury or pin the edges.', `Take it off when the first flowers open, around ${dayWords(flowers(p) ?? p.life.in + 35)}. The bees have to get in, or there will be no fruit.`],
    why: 'Striped cucumber beetles go for young plants first, and they carry a wilt that kills a vine in days.',
  },
  {
    kind: 'guard', who: ['eggplant'], day: (p) => (closed(p) ? null : p.life.in), span: 3,
    title: () => 'Cover the eggplant against flea beetles',
    steps: (p) => ['Lay light row cover over the plants as soon as they are in, and bury or pin the edges.', `Take it off when they flower, around ${dayWords(flowers(p) ?? p.life.in + 40)}.`],
    why: 'Flea beetles are tiny, they jump, and they can turn a young eggplant to lace in a week. A big plant shrugs them off.',
  },
  {
    // Only for people who put the cover on.
    kind: 'uncover', who: [...VINES, 'eggplant'], day: (p, s) => (s.garden.done[`${p.planting.id}:guard`] ? flowers(p) : null), span: 4,
    title: (n) => `Take the cover off the ${n}`,
    steps: () => ['Lift it off when you see the first flowers, and leave it off.'],
    why: 'Bees cannot get in under it, and without bees there is no fruit.',
  },
  {
    kind: 'hill', who: ['potato'], day: (p) => whenAged(p.life, 30), span: 8,
    title: () => 'Hill up the potatoes',
    steps: (p) => (closed(p) ? ['When shoots are 8 inches tall, add potting mix until only the tips show.'] : ['When shoots are 8 to 12 inches tall, pull soil or straw up round them until only the tips show.']),
    why: 'Potatoes form along the buried stem, and any that see daylight turn green and bitter.',
  },
  {
    kind: 'hill2', who: ['potato'], day: (p) => whenAged(p.life, 30) + 18, span: 8,
    title: () => 'Hill up the potatoes again',
    steps: (p) => (closed(p) ? ['Add more mix, the same way, until the pot is full.'] : ['Pull up more soil or straw, the same way. Once more in another two or three weeks does no harm.']),
    why: 'The stems have grown past the first hill, and the potatoes come up with them.',
  },
  {
    kind: 'check', who: ['potato'], day: (p, s) => (inNorthAmerica(s) ? Math.max(p.life.in + 28, (md(s.garden.climate.lastFrost.p50, s.garden.year) ?? 0) + 14) : null), every: { days: 7, until: (p, s, d) => Math.min(d + 56, stop(p, s, 14)) },
    title: () => 'Look for potato beetles',
    steps: () => ['Start as soon as they are up. Turn the leaves over and look for clumps of bright orange eggs. Squash them.', 'Drop striped beetles and fat red grubs in a cup of soapy water.'],
    why: 'A few now are a few hundred by midsummer, and they can eat a plant to sticks.',
  },
  {
    kind: 'check', who: SQUASH, day: (p, s) => { const d = inNorthAmerica(s) ? degreeDay(s, 50, 700) : null; return d === null || p.life.in > d + 40 || (p.life.out ?? Infinity) < d ? null : Math.max(d, p.life.in + 14); }, every: { days: 7, until: (_, s, d) => Math.max(d + 14, (degreeDay(s, 50, 700) ?? d) + 42) },
    title: (n) => `Check the ${n} stems for borer eggs`,
    steps: () => ['Look over the bottom foot of each stem. The eggs are flat, brown, and smaller than a pinhead. Scrape them off with a fingernail.', 'Wet sawdust at the base of a stem means one is already inside. Slit the stem lengthwise, take out the grub, and heap damp soil over the cut.'],
    why: 'The squash vine borer is a red and black moth that starts laying about now, once the weather has warmed up enough. One grub can kill a whole plant.',
  },
  {
    kind: 'pinch', who: ['tomato'], day: (p) => p.life.in + 21, every: { days: 7, until: (p, s, d) => Math.max(d + 21, stop(p, s, 45)) },
    title: () => 'Tie up the tomatoes and pinch the suckers',
    steps: () => ['Does the tag say determinate, bush or patio? Then tie it up but leave the suckers on: they carry the tomatoes.', 'Tie the main stem loosely to its stake every foot. In a cage, tuck stray stems back inside.', 'Suckers are the little shoots in the elbow between a leaf and the main stem. Snap them off while they are small, and take off any leaves that touch the soil.', 'Look for hornworms while you are there: green caterpillars as long as your finger. Pick them off. Leave any that carry what looks like white rice, because those are wasps doing the job for you.'],
    why: 'They grow several inches a week, and air moving through the leaves is the best protection against blight.',
  },
  {
    kind: 'pinch', who: ['basil'], day: (p) => p.life.in + 21, every: { days: 14, until: (p, s, d) => Math.max(d + 14, stop(p, s, 14)) },
    title: () => 'Cut the basil back to make it bushy',
    steps: () => ['Cut each main stem just above the second or third pair of leaves.', 'Let one plant flower for the bees.'],
    why: 'Every cut makes two new stems. Basil left alone turns into one tall stick and quits.',
  },
  {
    kind: 'feed', who: ['tomato'], day: (p) => { const f = flowers(p); return closed(p) || f === null ? null : f + 14; },
    title: () => 'Feed the tomatoes',
    steps: () => ['Wait until the first tomatoes are the size of a marble.', `Sprinkle a vegetable fertilizer round each plant, ${AS_MUCH}`],
    why: 'Fed before they set fruit, they make a jungle of leaves instead of tomatoes.',
  },
  {
    kind: 'feed', who: ['sweet-corn'], day: (p) => (closed(p) ? null : whenAged(p.life, 30)),
    title: () => 'Feed the corn',
    steps: () => ['Do it when the corn is about a foot tall.', `Sprinkle a high nitrogen fertilizer along the rows, ${AS_MUCH}`],
    why: 'Corn is the hungriest thing in the garden. Pale green leaves mean it is starving.',
  },
  {
    kind: 'feed', who: SQUASH, day: (p) => (closed(p) ? null : whenAged(p.life, 32)),
    title: (n) => `Feed the ${n}`,
    steps: () => ['Do it when the plants start to spread.', `Sprinkle a vegetable fertilizer round each one, ${AS_MUCH}`],
    why: 'They are about to double in size every week, and then carry fruit for the rest of the summer.',
  },
  {
    kind: 'feed', who: ['cabbage', 'broccoli', 'cauliflower', 'brussels-sprouts'], day: (p) => (closed(p) ? null : p.life.in + (p.life.asPlant ? 17 : 38)),
    title: (n) => `Feed the ${n}`,
    steps: () => [`Sprinkle a vegetable fertilizer along the row, ${AS_MUCH}`],
    why: 'The size of the head depends on how many big leaves the plant makes before it starts one.',
  },
  {
    kind: 'feed', who: ['onion', 'leek'], day: (p) => (closed(p) || p.life.out === null ? null : p.life.in + (p.life.asPlant ? 50 : 65)),
    title: (n) => `Feed the ${n}`,
    steps: () => [`Sprinkle a high nitrogen fertilizer between the rows, ${AS_MUCH}`, 'Keep the weeds out. Onions lose to everything.'],
    why: 'Each leaf becomes one ring, so more leaves now means bigger onions later.',
  },
  {
    kind: 'feed', who: ['garlic'], day: (p, s) => { const last = md(s.garden.climate.lastFrost.p50, s.garden.year); return closed(p) || !last || p.life.in > last - 60 || !p.life.pick || p.life.pick.start < last ? null : last - 28; },
    title: () => 'Feed the garlic',
    steps: () => ['Do it when the new shoots are 4 to 6 inches tall.', `Pull back the straw, sprinkle a high nitrogen fertilizer between the rows, ${AS_MUCH}`],
    why: 'It has been asleep all winter and has about ten weeks to make the leaves that fill the bulb.',
  },
  {
    kind: 'scapes', who: ['garlic'], day: (p) => (p.life.pick && p.life.pick.start - p.life.in > 120 ? p.life.pick.start - 24 : null), span: 12,
    title: () => 'Snap off the garlic scapes',
    steps: () => ['Hardneck garlic sends up a curly flower stem. When it makes one full curl, snap it off at the top leaf.', 'Eat them: they are good in anything you would put garlic in.'],
    why: 'A plant that is not making a flower puts that strength into the bulb.',
  },
];

const nextRound = (last: DayNum, every: Every): DayNum | null => (last + every.days <= every.until ? last + every.days : null);
/** Where a job that comes round again stands, given the day it was last done. */
export function comesRound(day: DayNum, every: Every, last: DayNum | null): { day: DayNum; done: boolean } {
  if (last === null) return { day, done: false };
  const n = nextRound(Math.max(last, day), every);
  return n === null ? { day, done: true } : { day: n, done: false };
}

/** Same job within a week of each other, for neighbors or relatives, is one job. */
export function careJobs(site: Site, toDayNum: (iso: string) => DayNum): Job[] {
  const out: Job[] = [];
  const all = [...site.planted.values()].filter((p) => p.phases && p.at.length && !p.planting.actual?.failed && !p.planting.actual?.ended);
  for (const r of RULES) {
    const due = all.filter((p) => r.who.includes(p.crop.id)).map((p) => ({ p, day: r.day(p, site) })).filter((x): x is { p: Planted; day: DayNum } => x.day !== null && (x.p.life.out === null || x.day < x.p.life.out)).sort((a, b) => a.day - b.day);
    while (due.length) {
      const day = due[0]!.day;
      const set = due.splice(0, due.findIndex((x) => x.day > day + 8) < 0 ? due.length : due.findIndex((x) => x.day > day + 8));
      const first = set[0]!.p;
      const names = listWords([...new Set(set.map((x) => plural(x.p.crop.plant.name)))]);
      const beds = [...new Set(set.map((x) => x.p.bed))];
      const ticks = set.map((x) => site.garden.done[`${x.p.planting.id}:${r.kind}`]);
      const ticked = ticks.every((t) => t !== undefined);
      const every = r.every && { days: r.every.days, until: r.every.until(first, site, day) };
      const at = every ? comesRound(day, every, ticked ? Math.min(...ticks.map((t) => toDayNum(t!))) : null) : { day, done: ticked };
      out.push({
        id: `${first.crop.id}:${r.kind}:${day}`, kind: r.kind, plantId: first.crop.id, plantings: set.map((x) => x.p.planting.id), beds: beds.map((b) => b.id),
        day: at.day, until: every ? Math.max(at.day, every.until) : at.day + (r.span ?? 10), title: cap(r.title(names)), where: listWords(beds.map((b) => b.name)),
        steps: r.steps(first, site), why: r.why, done: at.done, key: false, ...(every ? { every } : {}),
      });
    }
  }
  return out;
}
