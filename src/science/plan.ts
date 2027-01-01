// The year as a list of jobs: what to do, when, how, and why then. Jobs for the same plant that fall
// on the same day are one job, because that is how a person does them.
import { dayFromParts, partsFromDay, toDay, type DayNum } from '../domain/dates';
import { plantSchedule } from '../domain/schedule/windows';
import { renderNoteTokens, type Units } from '../domain/units';
import type { Bed, Garden, Planting } from '../garden/model';
import { soilCubicFeet } from '../garden/shapes';
import type { Planted, Site } from '../garden/site';
import { crop, type Crop, type StartWay } from './body';
import { careJobs, comesRound, type CareKind, type Every } from './care';
import { whenAged } from './growth';
import { compostFor } from './soil';
import { todayIs } from './timing';
import { hotFrom } from './water';
import { cap, dayShort, dayWords, listWords, plural, lower, verbFor } from './words';

export type JobKind = 'order' | 'fill' | 'indoor' | 'potup' | 'harden' | 'sow' | 'buyplant' | 'setout' | 'plantset' | 'thin' | 'mulch' | 'bloom' | 'pick' | 'cover' | 'clear' | 'rest' | CareKind;

export interface Job {
  id: string;
  kind: JobKind;
  plantId: string | null;
  plantings: string[];
  beds: string[];
  /** First good day, and the last day it still works. */
  day: DayNum;
  until: DayNum;
  /** What to do, as an instruction. */
  title: string;
  /** Short place words: "Salsa bed". */
  where: string;
  steps: string[];
  why: string;
  done: boolean;
  /** Everyone forgets it and regrets it. */
  key: boolean;
  /** Only a thought, not part of the plan: never nagged about, printed or put in a calendar. */
  idea?: true;
  /** Comes round again. Each tick moves `day` to the next time; `until` is then the end of it all. */
  every?: Every;
}

export const doneKey = (plantingId: string, kind: JobKind) => `${plantingId}:${kind}`;

const WEEK = 7;
const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
function countOf(c: Crop, k: number, what = ''): string {
  const name = lower(c.plant.name);
  return what ? `${k} ${name} ${k === 1 ? what : `${what}s`}` : `${k} ${k === 1 ? name : plural(c.plant.name)}`;
}
/** "Basil dies", "tomatoes die". */
const verb = (c: Crop, one: string, more: string) => verbFor(c.plant.name, one, more);
function firstSentences(text: string, max: number): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, max);
}

/** Seeds to start for the plants wanted: some never come up. */
export function seedsToStart(want: number): number {
  return want <= 2 ? want + 1 : Math.ceil(want * 1.25);
}

/** The sentence about planting this kind of thing, past any about raising it from seed. */
function plantingLine(text: string, what: string): string {
  const all = firstSentences(text, 9);
  const key = what.split(' ').at(-1)!;
  return all.find((t) => t.startsWith('Plant') && t.includes(key)) ?? all.find((t) => t.startsWith('Plant')) ?? all[0] ?? '';
}

/** Two or three weeks just to come up, so thinning waits longer. */
const SLOW_UP = new Set(['carrot', 'parsnip', 'parsley', 'onion', 'leek']);
interface Draft { kind: JobKind; p: Planted; day: DayNum; until: DayNum }

export function planJobs(site: Site, units: Units = 'imperial'): Job[] {
  const g = site.garden;
  const drafts: Draft[] = [];
  const put = (kind: JobKind, p: Planted, day: DayNum, until = day) => drafts.push({ kind, p, day, until: Math.max(day, until) });

  for (const p of site.planted.values()) {
    const ph = p.phases;
    if (!ph || p.planting.actual?.failed || p.planting.actual?.ended) continue;
    const m = p.planting.method;
    // Plants that were already there when the plan year starts need picking, not planting.
    const old = p.life.perennial && p.planting.anchor.kind === 'pinned' && ph.bedIn < dayFromParts(g.year, 1, 1);
    if (!old) {
      if (ph.indoor) {
        put('indoor', p, ph.indoor.start, ph.indoor.end);
        const weeks = (ph.bedIn - ph.indoor.start) / 7;
        if (weeks >= 6.5 && !['onion', 'leek', 'celery'].includes(p.crop.id)) put('potup', p, ph.indoor.start + 4 * WEEK, ph.indoor.start + 5 * WEEK);
        put('harden', p, ph.bedIn - 8, ph.bedIn - 5);
      }
      const last = Math.max(ph.bedIn, Math.min(ph.window?.bedIn.end ?? ph.bedIn + 14, ph.bedIn + 21));
      put(m === 'direct' ? 'sow' : m === 'plant' ? 'plantset' : m === 'bought' ? 'buyplant' : 'setout', p, ph.bedIn, last);
      if (m === 'direct' && p.spacing <= 9 && !['pea', 'bush-bean', 'pole-bean', 'radish', 'cilantro', 'sweet-alyssum', 'crimson-clover', 'buckwheat', 'phacelia', 'arugula'].includes(p.crop.id)) put('thin', p, Math.max(ph.bedIn + 21, whenAged(p.life, SLOW_UP.has(p.crop.id) ? 32 : 24)), Math.max(ph.bedIn + 30, whenAged(p.life, SLOW_UP.has(p.crop.id) ? 42 : 34)));
    }
    if (ph.harvest) {
      put(p.crop.plant.category === 'flower' ? 'bloom' : 'pick', p, ph.harvest.start, ph.harvest.end);
      if (!p.life.perennial && ph.bedOut && p.crop.plant.harvest.type !== 'once') put('clear', p, ph.bedOut, ph.bedOut + 14);
    }
  }

  const jobs = [...oneClearing(merge(site, drafts, units)), ...careJobs(site, toDay)];
  jobs.push(...gardenJobs(site, jobs));
  return jobs.sort((a, b) => a.day - b.day || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.id < b.id ? -1 : 1));
}
/** Everything frost ends on the same day comes out in one afternoon. */
function oneClearing(jobs: Job[]): Job[] {
  const out: Job[] = [];
  const byDay = new Map<number, Job[]>();
  for (const j of jobs) {
    if (j.kind !== 'clear') { out.push(j); continue; }
    const l = byDay.get(j.day);
    if (l) l.push(j); else byDay.set(j.day, [j]);
  }
  for (const list of byDay.values()) {
    if (list.length === 1) { out.push(list[0]!); continue; }
    const stops = list.some((j) => / when (it stops|they stop)$/.test(j.title));
    const names = list.map((j) => j.title.replace(/^Pull the /, '').replace(/ when (it stops|they stop)$/, ''));
    out.push({
      ...list[0]!, id: `clear:${list[0]!.day}`, plantId: null, plantings: list.flatMap((j) => j.plantings), beds: [...new Set(list.flatMap((j) => j.beds))],
      title: stops ? `Pull the ${listWords(names)} when they stop` : list.length > 3 ? 'Clear out the summer plants' : `Pull the ${listWords(names)}`,
      where: listWords([...new Set(list.flatMap((j) => j.where.split(/, | and /)))].filter(Boolean)),
      steps: stops ? ['Leave them as long as they keep giving. Yellow leaves and nothing new to pick means they are done.', ...list[0]!.steps.slice(1)] : [...(list.length > 3 ? [`That is the ${listWords(names)}.`] : []), ...list[0]!.steps],
      done: list.every((j) => j.done),
    });
  }
  return out;
}
const ORDER: JobKind[] = ['cover', 'order', 'fill', 'indoor', 'potup', 'harden', 'buyplant', 'setout', 'plantset', 'sow', 'guard', 'uncover', 'thin', 'feed', 'mulch', 'hill', 'hill2', 'pinch', 'check', 'scapes', 'bloom', 'pick', 'clear', 'rest'];

function merge(site: Site, drafts: Draft[], units: Units): Job[] {
  const groups = new Map<string, Draft[]>();
  for (const d of drafts) {
    const key = `${d.p.crop.id}:${d.kind}:${d.day}`;
    const list = groups.get(key);
    if (list) list.push(d);
    else groups.set(key, [d]);
  }
  const out: Job[] = [];
  for (const [key, list] of groups) {
    const c = list[0]!.p.crop;
    const kind = list[0]!.kind;
    const beds = [...new Set(list.map((d) => d.p.bed.id))];
    const count = list.reduce((s, d) => s + d.p.at.length, 0);
    const day = list[0]!.day;
    const until = Math.min(...list.map((d) => d.until));
    const plantings = list.map((d) => d.p.planting.id);
    const w = words(kind, c, count, day, until, list[0]!.p, site, units);
    out.push({
      id: key, kind, plantId: c.id, plantings, beds, day, until,
      where: kind === 'indoor' || kind === 'potup' || kind === 'harden' ? '' : listWords(beds.map((b) => site.beds.get(b)?.name ?? '')),
      done: plantings.every((p) => site.garden.done[doneKey(p, kind)] !== undefined || already(site, p, kind)),
      key: kind === 'indoor' || kind === 'sow' || kind === 'setout' || kind === 'buyplant' || kind === 'plantset',
      ...w,
    });
  }
  return out;
}

/** Writing down what really happened also ticks the job. */
function already(site: Site, id: string, kind: JobKind): boolean {
  const a = site.planted.get(id)?.planting.actual;
  if (!a) return false;
  if (kind === 'indoor') return a.startedIndoors !== undefined;
  if (kind === 'sow' || kind === 'setout' || kind === 'buyplant' || kind === 'plantset') return a.bedIn !== undefined;
  return false;
}

function spacingWords(p: Planted): string {
  const s = Math.round(p.spacing * 2) / 2;
  return `${s} inches apart`;
}

function words(kind: JobKind, c: Crop, count: number, day: DayNum, until: DayNum, p: Planted, site: Site, units: Units): Pick<Job, 'title' | 'steps' | 'why'> {
  const name = lower(c.plant.name);
  const many = plural(c.plant.name);
  const note = (t: string) => renderNoteTokens(t, units);
  const ph = p.phases!;
  const lastFrost = site.garden.climate.lastFrost.p50;
  const tender = c.plant.frost === 'tender';
  const f50 = site.garden.climate.firstFrost.p50;
  const frostDay = f50 ? dayFromParts(site.garden.year, +f50.slice(0, 2), +f50.slice(3)) : null;
  switch (kind) {
    case 'indoor': {
      const seeds = seedsToStart(count);
      const deep = /\{cm:[\d.]+\} deep/.exec(c.plant.notes.sowing)?.[0];
      return {
        title: `Start ${countOf(c, seeds, 'seed')} indoors`,
        steps: [
          `Fill ${n(seeds, 'cell')} with damp seed-starting mix. Sow one seed in each${deep ? `, ${note(deep)}` : ''}.`,
          c.id === 'lettuce' || c.id === 'celery' ? 'Keep the tray bright from day one: these seeds need light to sprout.' : 'Keep the tray warm, on top of the fridge or on a heat mat, until they come up.',
          'The day they sprout, put them under a light 3 inches above the leaves, 15 hours a day. A windowsill makes them tall and weak.',
        ],
        why: `They need ${Math.round((ph.bedIn - day) / 7)} weeks inside before they go out around ${dayWords(ph.bedIn)}. You need ${count}; the extra ${seeds - count === 1 ? 'one is' : 'ones are'} insurance.`,
      };
    }
    case 'potup':
      return { title: `Move the ${name} seedlings to bigger pots`, steps: ['When they have two sets of true leaves, lift each one by a leaf, never by the stem.', c.id === 'tomato' ? 'Set them deep, right up to the first leaves, in a 4 inch pot.' : 'Set them at the same depth they were, in a 3 or 4 inch pot.', 'Water, and start feeding at half strength once a week.'], why: 'Roots that run out of room make a plant that sulks for weeks after you plant it out.' };
    case 'harden':
      return { title: `Get the ${name} seedlings used to outside`, steps: ['Day 1: one hour outside in the shade.', 'Add an hour or two and a little more sun each day.', `By the end of the week they can stay out all night, unless it will be below ${tender ? 50 : 35}°F.`], why: 'Straight from a shelf to full sun, the leaves burn white in an afternoon.' };
    case 'setout':
    case 'buyplant': {
      const steps = [
        ...(kind === 'buyplant' ? [`Buy ${countOf(c, count, 'plant')}. Short, stocky and not yet flowering is better than tall.`] : []),
        `Plant ${count === 1 ? 'it' : `them ${spacingWords(p)}`}${c.id === 'tomato' ? ', buried up to the first set of leaves' : ', at the depth they were in the pot'}.`,
        ...(c.plant.support ? [`Put the ${c.plant.support} in now. Later you would be pushing it through the roots.`] : []),
        'Water each one well, even if rain is coming.',
      ];
      return {
        title: kind === 'buyplant' ? `Buy and plant ${countOf(c, count)}` : `Plant out ${countOf(c, count)}`,
        steps,
        why: tender && lastFrost ? `Nine years in ten the last frost is over by ${mdWords(site.garden.climate.lastFrost.p90 ?? lastFrost)}. ${cap(many)} ${verb(c, 'dies', 'die')} at 32°F and ${verb(c, 'sulks', 'sulk')} below 50, so this waits until nights are safe.` : ph.kind === 'fall' ? `Set out now, ${verb(c, 'it comes', 'they come')} ready in the cool of fall, and a light frost does ${verb(c, 'it', 'them')} no harm. Water every day for the first week: it is still hot.` : `${cap(many)} can take a light frost, and ${verb(c, 'does its', 'do their')} best growing before it gets hot.`,
      };
    }
    case 'sow': {
      const s = firstSentences(c.plant.notes.sowing, 1).map(note);
      const deep = /\{cm:[\d.]+\}(?: to \{cm:[\d.]+\})? deep/.exec(c.plant.notes.sowing)?.[0];
      return {
        title: `Sow ${many}`,
        steps: [...(c.plant.support ? [`Put the ${c.plant.support} up first, so you never have to push it through roots.`] : []), deep ? `Sow ${note(deep)}, a little thicker than you want them. They should end up ${spacingWords(p)}.` : s[0] ?? 'Sow where they will grow.', 'Keep the top inch damp until they come up. A board or a piece of burlap over the row helps; lift it the day you see green.'],
        why: tender ? `The seed rots in cold soil. By ${dayWords(day)} the ground here has usually warmed up enough.` : coolWhy(p, ph, until, site),
      };
    }
    case 'plantset': {
      const what = c.plant.methods.plant?.what ?? 'plants';
      const over = ph.kind === 'overwinter';
      return {
        title: `Plant ${lower(c.plant.name) === what ? what : `${name} ${what.replace(new RegExp(`^(seed )?${name}e?s?$`), '')}`.trim()}`,
        steps: [note(plantingLine(c.plant.notes.sowing, what))].concat(`Space them ${spacingWords(p)} and water them in.`),
        why: over ? `${cap(many)} ${/s$/.test(many) ? 'root' : 'roots'} before the ground freezes, sleep through winter, and are ready in early summer.` : 'In early, they get settled before summer.',
      };
    }
    case 'thin':
      return { title: `Thin out the extra ${many}`, steps: [`Snip the extras with scissors so the ones that stay are ${spacingWords(p)}.`, 'Pulling disturbs the keepers. Thinnings of most greens are good in a salad.'], why: 'It feels wrong, and it is the difference between a crop and a tangle.' };
    case 'bloom':
      return { title: `${cap(many)} in flower`, steps: ['Nothing to do but look. Cut a few for the table; most will make more.'], why: until - day > 10 ? `Should go on until about ${dayWords(until)}.` : '' };
    case 'pick': {
      const how = firstSentences(c.plant.notes.harvest, 2).map(note);
      const once = c.plant.harvest.type === 'once';
      const dug = c.body.habit === 'root-top' || ['onion', 'garlic', 'leek', 'potato', 'sweet-potato'].includes(c.id);
      return {
        title: once ? `${dug ? (c.id === 'potato' || c.id === 'sweet-potato' ? 'Dig' : 'Pull') : 'Cut'} the ${many}` : `Start picking ${many}`,
        steps: how,
        why: until - day > 10 ? `Should keep going until about ${dayWords(until)}.` : `Best between ${dayShort(day)} and ${dayShort(until)}.`,
      };
    }
    case 'clear':
      // Long before frost, it is the plant that decides when it is finished, not the calendar.
      if (frostDay !== null && day < frostDay - 21) return {
        title: `Pull the ${many} when ${verb(c, 'it stops', 'they stop')}`,
        steps: [`Leave ${verb(c, 'it', 'them')} as long as ${verb(c, 'it keeps', 'they keep')} giving. Yellow leaves and nothing new to pick means ${verb(c, 'it is', 'they are')} done.`, 'Then cut the plants off at the soil. The roots can stay and feed the worms.', 'Healthy plants go on the compost. Anything spotted or mildewed goes in the trash.'],
        why: partsFromDay(day).month < 8 ? 'The soil is free for something else, and there is still a lot of summer left.' : 'The soil is free. Sow something quick like radishes or spinach, or cover it with leaves for the winter.',
      };
      return { title: `Pull the ${many}`, steps: ['Cut them off at the soil and leave the roots: they feed the worms.', 'Healthy plants go on the compost. Anything spotted or mildewed goes in the trash.'], why: 'Pests and disease spend the winter in what gets left behind.' };
    default:
      return { title: cap(name), steps: [], why: '' };
  }
}
function mdWords(md: string): string {
  const [m, d] = md.split('-').map(Number) as [number, number];
  return dayWords(dayFromParts(2001, m, d));
}

/** Jobs for the garden as a whole: seeds to order, beds to fill, mulch, frost night, winter. */
function gardenJobs(site: Site, jobs: Job[]): Job[] {
  const g = site.garden;
  const out: Job[] = [];
  const all = [...site.planted.values()];
  if (all.length === 0) return out;
  const jan1 = dayFromParts(g.year, 1, 1);
  const base = { plantId: null, plantings: [] as string[], where: '', key: false };
  const isDone = (id: string) => g.done[id] !== undefined;
  const add = (j: Omit<Job, 'done' | 'plantId' | 'plantings' | 'where' | 'key'> & Partial<Job>) => out.push({ ...base, done: isDone(j.id), ...j });

  const first = jobs.filter((j) => (j.kind === 'indoor' || j.kind === 'sow') && j.day >= jan1).sort((a, b) => a.day - b.day)[0];
  const seedIds = new Set(all.filter((p) => ['indoor', 'transplant', 'direct'].includes(p.planting.method)).map((p) => p.crop.id));
  if (first && seedIds.size) {
    const names = [...seedIds].map((id) => lower(all.find((p) => p.crop.id === id)!.crop.plant.name));
    // Some of it is sown in January, so the order goes in before Christmas.
    // By mid February in the north, before the good ones are gone; ten weeks ahead where spring comes in the second half of the year.
    const day = Math.max(jan1 - 31, Math.min(first.day - 21, Math.max(jan1 + 45, first.day - 70)));
    add({ id: `garden:order:${g.year}`, kind: 'order', day, until: Math.max(day, first.day - 1), beds: [], title: `Order your seeds`, steps: [`You need ${listWords(names.slice(0, 6))}${names.length > 6 ? `, and ${names.length - 6} more` : ''}. The whole list is under Shopping.`, 'Check the packets you already have. Most seed is good for three years; onions and parsnips only one.'], why: `The first ones go in on ${dayWords(first.day)}, and the best varieties sell out first.` });
  }
  const firstIn = new Map<string, DayNum>();
  for (const p of all) if (p.life.in >= jan1) firstIn.set(p.bed.id, Math.min(firstIn.get(p.bed.id) ?? Infinity, p.life.in));
  if (firstIn.size) {
    const soon = Math.min(...firstIn.values());
    const beds = [...firstIn.keys()].map((id) => site.beds.get(id)!).filter((b): b is Bed => !!b);
    const feet = beds.reduce((s, b) => s + soilCubicFeet(b), 0);
    const t = todayIs();
    const day = t !== null && soon >= t ? Math.max(t, soon - 14) : soon - 14;
    const empty = beds.filter((b) => !b.full && !(b.open && b.material === 'mound'));
    const until = Math.max(day, soon - 1);
    if (empty.length === beds.length) {
      const pots = empty.every((b) => !b.open);
      const bags = Math.ceil((feet * 1.1) / 1.5);
      add({ id: `garden:fill:${g.year}`, kind: 'fill', day, until, beds: beds.map((b) => b.id), title: pots ? 'Fill your pots with soil' : 'Fill your beds with soil', steps: [pots ? `Buy potting mix, not garden soil. You need about ${n(bags, 'bag')} of 1.5 cubic feet.` : `You need about ${Math.round(feet * 1.1)} cubic feet in all. Shopping has the cheapest way to buy it.`, ...(pots ? ['Make sure every pot has a hole in the bottom.'] : ['Lay plain cardboard over the grass first. It smothers the grass and rots away.']), 'Fill to an inch below the rim, water it well, and top it up when it sinks.', 'Already full? Say so under Shopping, where the rest of what you need is listed too.'], why: 'New soil settles for a week or two, and plants want it damp all the way down.' });
    } else add({ id: `garden:fill:${g.year}`, kind: 'fill', day, until, beds: beds.map((b) => b.id), title: beds.every((b) => !b.open) ? 'Freshen up your pots' : 'Get the beds ready', steps: beds.every((b) => !b.open) ? ['Loosen the soil with your fingers, and pull out old roots and weeds.', 'Top each pot up with fresh potting mix, to an inch below the rim. What sank last year has lost most of its food.', ...(empty.length ? ['Brand new pots: the amount of mix to buy is under Shopping.'] : [])] : ['Pull the weeds and anything dead, and rake the soil loose. Do not dig it over.', `Spread an inch of compost on top of each bed. For all of yours that is about ${n(Math.max(1, compostFor(site).bags), 'bag')} of 1 cubic foot.`, ...(empty.length ? ['Brand new beds: the amount of soil to buy is under Shopping.'] : [])], why: beds.every((b) => !b.open) ? 'Fresh mix holds water better and feeds the plant for its first weeks.' : 'Two weeks lets it settle, and the worms take the compost down for you.' });
  }
  const md = (s: string | null, year = g.year) => (s ? dayFromParts(year, +s.slice(0, 2), +s.slice(3)) : null);
  const lastFrost = md(g.climate.lastFrost.p50);
  const summer = all.filter((p) => p.life.in >= jan1 && p.life.in < jan1 + 190 && (p.life.out === null || p.life.out > jan1 + 180));
  if (lastFrost && summer.length) add({ id: `garden:mulch:${g.year}`, kind: 'mulch', day: lastFrost + 42, until: lastFrost + 60, beds: [...new Set(summer.map((p) => p.bed.id))], title: 'Cover the soil with straw', steps: ['Spread 2 inches of straw or shredded leaves between the plants, not against the stems.'], why: 'The soil is warm by now. A cover (gardeners call it mulch) keeps it damp and roughly halves the watering and weeding.' });
  const f10 = md(g.climate.firstFrost.p10);
  const f50 = md(g.climate.firstFrost.p50);
  const soft = all.filter((p) => p.crop.plant.frost === 'tender' && f10 && p.life.in < f10 && (p.life.out === null || p.life.out >= f10));
  if (f10 && soft.length) {
    const names = [...new Set(soft.map((p) => plural(p.crop.plant.name)))];
    add({ id: `garden:cover:${g.year}`, kind: 'cover', day: f10 - 10, until: f50 ?? f10 + 15, beds: [...new Set(soft.map((p) => p.bed.id))], title: 'Watch for the first frost', steps: [`When the forecast says 36°F or less, there can be frost on the leaves. Throw an old sheet over the ${listWords(names.slice(0, 3))} before dark, and take it off in the morning.`, 'Pick everything nearly ripe. Green tomatoes ripen in a paper bag.'], why: `One year in ten it gets down to 32°F by ${dayWords(f10)}${f50 ? `, and half the time by ${dayWords(f50)}` : ''}. A light frost can come a week or two before that, on a clear, still night. After one cold night there are often two or three more good weeks.`, key: true });
  }
  const potted = all.filter((p) => !p.bed.open && p.life.in >= jan1 && p.life.in < jan1 + 200 && (p.life.out === null || p.life.out > p.life.in + 60));
  if (potted.length) {
    const id = `garden:feedpots:${g.year}`, start = Math.min(...potted.map((p) => p.life.in)) + 28;
    const every = { days: 14, until: Math.max(start + 14, (f50 ?? jan1 + 290) - 45) };
    const at = comesRound(start, every, g.done[id] ? toDay(g.done[id]!) : null);
    const beds = [...new Set(potted.map((p) => p.bed))];
    add({ id, kind: 'feed', day: at.day, until: Math.max(at.day, every.until), every, done: at.done, beds: beds.map((b) => b.id), where: beds.length > 3 ? `${beds.length} pots` : listWords(beds.map((b) => b.name)), title: 'Feed everything in pots', steps: ['Mix a vegetable fertilizer that dissolves in water, as strong as the label says.', 'Give each pot a good drink of it in place of one watering.', 'If your potting mix came with fertilizer in it, start when the plants stop looking deep green.'], why: 'Every watering washes some of the food out of a pot. A bed holds on to it.' });
  }
  const garlic = crop('garlic');
  const fallIn = garlic && f50 ? plantSchedule(garlic.plant, g.climate, g.year + 1).windows.find((w) => w.kind === 'overwinter')?.bedIn : undefined;
  if (garlic && fallIn && !all.some((p) => p.crop.id === 'garlic' && p.life.in > jan1 + 200)) {
    // Anywhere in the ground that had no onions or garlic this year.
    const clear = (b: Bed) => Math.max(fallIn.start, ...(site.byBed.get(b.id) ?? []).filter((p) => p.life.in < fallIn.end).map((p) => p.life.out ?? Infinity));
    const bed = [...site.beds.values()].filter((b) => b.open && clear(b) <= fallIn.end && !(site.byBed.get(b.id) ?? []).some((p) => p.crop.plant.family === garlic.plant.family)).sort((a, b) => soilCubicFeet(b) - soilCubicFeet(a))[0];
    if (bed) add({ id: `garden:garlic:${g.year}`, kind: 'plantset', idea: true, plantId: 'garlic', day: clear(bed), until: fallIn.end, beds: [bed.id], where: bed.name, title: `Room for garlic in ${bed.name}`, steps: [renderNoteTokens(plantingLine(garlic.plant.notes.sowing, 'cloves'), 'imperial'), 'Cover the bed with 4 inches of straw once the ground is cold.'], why: `It roots before the ground freezes, sleeps through winter, and is ready next summer. No onions or garlic grew in ${bed.name} this year, so there is no old disease waiting for it.` });
  }
  if (f50) add({ id: `garden:rest:${g.year}`, kind: 'rest', day: f50 + 14, until: f50 + 35, beds: [], title: 'Put the garden to bed', steps: ['Cover bare soil with shredded leaves. Run the mower over them first.', 'Drain the hose, and turn clay pots upside down so they do not crack.'], why: 'Bare soil washes away over the winter. Covered soil is ready to plant in March.' });
  return out;
}

/** Real heat ends these, whatever else it does to the rest. */
const SPOILS = new Set(['lettuce', 'spinach', 'pea', 'radish', 'cilantro', 'arugula', 'bok-choy', 'broccoli', 'cauliflower']);
/** Why a crop that likes it cool goes in when it does. */
function coolWhy(p: Planted, ph: NonNullable<Planted['phases']>, until: DayNum, site: Site): string {
  if (ph.kind === 'fall') return 'Sown now, they come ready in the cool of fall, when they taste best.';
  const hot = hotFrom(site, ph.season), ready = ph.harvest?.start;
  if (hot === null || ready === undefined || !SPOILS.has(p.crop.id)) return hot !== null && ph.bedIn > hot - 14 ? 'These sprout in warm soil as long as it stays damp, and there is time for them to fill out before the freeze.' : 'Cool soil does not bother these, and an early start means an early crop.';
  // The last sowing takes as long as this one, give or take the warmer soil.
  const last = hot - (ready - ph.bedIn) + 7;
  return last >= until ? `These like it cool. Sown by ${dayWords(until)} they finish before the real heat.`
    : last > ph.bedIn ? `These like it cool. Sow by ${dayWords(last)} if you can: from about ${dayWords(hot)} most days pass 80°F, and the heat spoils them.`
      : `These like it cool, and from about ${dayWords(hot)} most days pass 80°F. Sow as early as you can, where something taller gives a little afternoon shade.`;
}

/** Seed or store plant? One clear answer, with the sums. */
export interface StartAdvice {
  pick: StartWay;
  method: Planting['method'];
  title: string;
  because: string;
  seedCost: number | null;
  plantCost: number | null;
}
export function startAdvice(c: Crop, count: number, hasLights: boolean): StartAdvice {
  const s = c.body.startFrom;
  const m = c.plant.methods;
  const packets = Math.max(1, Math.ceil(seedsToStart(count) / Math.max(1, s.seedsPerPacket)));
  const seedCost = m.indoor || m.direct ? packets * s.seedPacketUsd : null;
  const plantCost = m.transplant || m.plant ? count * s.storePlantUsd : null;
  let pick: StartWay = hasLights ? s.best : s.beginner;
  // Many plants of something easy inside: seed is worth it even for a beginner with a light.
  if (pick === 'store-plant' && hasLights && m.indoor && seedCost !== null && plantCost !== null && plantCost > seedCost * 4) pick = 'seed-indoors';
  const method: Planting['method'] = pick === 'seed-outdoors' && m.direct ? 'direct' : pick === 'seed-indoors' && m.indoor && m.transplant ? 'indoor' : pick === 'division-or-set' && m.plant ? 'plant' : m.transplant ? 'bought' : m.direct ? 'direct' : 'plant';
  const title = method === 'direct' ? 'Sow seed right in the bed' : method === 'indoor' ? 'Start from seed indoors' : method === 'plant' ? `Buy ${m.plant?.what ?? 'sets'}` : 'Buy young plants';
  return { pick, method, title, because: s.why, seedCost, plantCost };
}

/** The job that matters most right now: late ones first, then whatever is next. */
export function nextJob(jobs: Job[], today: DayNum): Job | null {
  // One that comes round every week is due this week, not at the end of summer.
  const due = (j: Job) => (j.every ? Math.min(j.until, Math.max(j.day, today) + j.every.days - 1) : j.until);
  const open = jobs.filter((j) => !j.done && !j.idea && j.until >= today - 10);
  const now = open.filter((j) => j.day <= today && j.until >= today && j.kind !== 'pick' && j.kind !== 'bloom');
  if (now.length) return now.sort((a, b) => due(a) - due(b))[0]!;
  return open.filter((j) => j.day >= today && j.kind !== 'bloom').sort((a, b) => a.day - b.day)[0] ?? null;
}

/** Jobs that wait for weather: a cold or soaking spell in the coming days. */
export interface Outlook { day: DayNum; minF: number; maxF: number; rainIn: number }
export function holdFor(job: Job, crop: Crop | undefined, outlook: readonly Outlook[]): string | null {
  if (!['setout', 'buyplant', 'harden', 'sow'].includes(job.kind) || !crop) return null;
  const limit = crop.plant.frost === 'tender' ? 42 : crop.plant.frost === 'half-hardy' ? 30 : 25;
  // A forecast for this week says nothing about a job next month.
  if (!outlook.length || job.day > outlook[0]!.day + 7 || job.until < outlook[0]!.day - 10) return null;
  const cold = outlook.slice(0, 7).find((o) => o.minF < limit);
  if (cold && job.kind !== 'sow') return `Wait a few days: ${Math.round(cold.minF)}°F is forecast for the night of ${dayWords(cold.day)}.`;
  const soak = outlook.slice(0, 3).reduce((s, o) => s + o.rainIn, 0);
  if (job.kind === 'sow' && soak > 1.2) return `Wait for it to dry: ${soak.toFixed(1)} inches of rain are on the way, which washes seed out.`;
  return null;
}

export function actualFor(job: Job, on: string): Partial<NonNullable<Planting['actual']>> | null {
  if (job.kind === 'indoor') return { startedIndoors: on };
  if (['sow', 'setout', 'buyplant', 'plantset'].includes(job.kind)) return { bedIn: on };
  return null;
}
export type { Garden };
