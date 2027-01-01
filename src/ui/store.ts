// What the gardener is working on, and what they are looking at. The garden is one document that is
// only ever replaced, never changed in place, so undo is a list of earlier documents.
import { batch, computed, effect, signal } from '@preact/signals';
import * as v from 'valibot';
import { dayFromParts, daysInMonth, isIsoDate, isoFromLocal, partsFromDay, toDay, toIso, type DayNum } from '../domain/dates';
import { emptyGarden, exampleGarden, setYearNow } from '../garden/home';
import { turnYear } from '../garden/next';
import { GardenSchema, type Bed, type Garden, type Planting, type Prop } from '../garden/model';
import { readGarden, rescue, tooBig } from '../garden/safe';
import { siteOf } from '../garden/site';
import { judge, troubleWith, type Trouble, type Verdict } from '../science/fit';
import { setLastYear } from '../science/rotation';
import type { Follow } from '../science/follow';
import { setToday } from '../science/timing';
import { nextJob, planJobs, type Job } from '../science/plan';

const KEY = 'gardensync.9';
const LAST = 'gardensync.9.last';

// ---- Today ----
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('today');
export const today = signal<DayNum>(toDay(asked && isIsoDate(asked) ? asked : isoFromLocal(new Date())));
setYearNow(partsFromDay(today.value).year);
setToday(today.value);
/** From October on, people are planning next year. */
export function planYear(): number {
  const p = partsFromDay(today.value);
  return p.month >= 10 ? p.year + 1 : p.year;
}

// ---- The document ----
export const saveFailed = signal(false);
/** The browser's own storage, or null where it is switched off. Only asking for it can throw. */
const disk: Storage | null = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })();
function load(key: string): Garden | null {
  try {
    const raw = disk?.getItem(key);
    return raw ? readGarden(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
/** A save that could not be read, word for word. It is set aside, never written over. */
const UNREAD = 'gardensync.9.unread';
export const unread = signal<{ raw: string; part: boolean } | null>(null);
function loadMine(): Garden | null {
  const raw = (() => { try { return disk?.getItem(KEY) ?? null; } catch { return null; } })();
  const g = load(KEY);
  if (g || !raw) return g;
  let some: Garden | null = null;
  try { some = rescue(JSON.parse(raw)); } catch { /* not even JSON */ }
  try { disk?.setItem(UNREAD, raw); } catch { /* it is still in hand below */ }
  unread.value = { raw, part: some !== null };
  return some;
}
const mine = loadMine();
export const fresh = signal(mine === null);
export const garden = signal<Garden>(mine ?? emptyGarden(planYear()));
/** What could not come along from an older version, in plain sentences; null when nothing was brought. */
export let brought: string[] | null = null;
/** A garden made with version 7 or 8 in this same browser opens by itself. The old save is left where it was. */
export async function bringOld(): Promise<void> {
  try {
    if (mine || !disk || !['gardensync.v8.doc', 'gardensync_state'].some((k) => disk.getItem(k))) return;
    const old = (await import('../platform/old')).readOld(disk, planYear());
    if (!old || tooBig(old.garden)) return;
    brought = old.left;
    garden.value = old.garden;
    fresh.value = intro.value = false;
  } catch { /* no old garden, or no storage */ }
}
/** Every year that has been closed, newest first. Each is kept whole, to look back at and to plan around. */
const YEARS = 'gardensync.9.year.';
function loadYears(): Garden[] {
  if (!disk) return [];
  const out = new Map<string, Garden>();
  const add = (g: Garden | null) => { if (g) out.set(`${g.id}.${g.year}`, g); };
  add(load(LAST));
  try { for (let i = 0; i < disk.length; i++) { const k = disk.key(i); if (k?.startsWith(YEARS)) add(load(k)); } } catch { /* private window */ }
  return [...out.values()].sort((a, b) => b.year - a.year);
}
const closed = signal<Garden[]>(loadYears());
export const years = computed(() => closed.value.filter((g) => g.id === garden.value.id && g.year < garden.value.year));
export const lastYear = computed<Garden | null>(() => years.value.find((g) => g.year === garden.value.year - 1) ?? null);
/** Keep a finished year for good. False when the browser had no room for it. */
export function keepYear(g: Garden): boolean {
  try {
    if (!disk) return false;
    disk.setItem(`${YEARS}${g.id}.${g.year}`, JSON.stringify(g));
  } catch { return false; }
  closed.value = [g, ...closed.value.filter((x) => x.id !== g.id || x.year !== g.year)].sort((a, b) => b.year - a.year);
  return true;
}
/** Earlier years that came with a file. A year this browser already holds is left as it is. Returns how many did not fit. */
export function bringYears(list: Garden[]): number {
  const g = garden.value;
  const wanted = list.filter((x) => x.id === g.id && x.year < g.year && !tooBig(x) && !closed.value.some((c) => c.id === x.id && c.year === x.year));
  return wanted.filter((x) => !keepYear(x)).length;
}
/** An earlier year on screen, to look at and not to touch. */
export const looking = signal<Garden | null>(null);
/** The garden as it looks mid-drag. Never saved. */
export const draft = signal<Garden | null>(null);
/** The first thing a newcomer sees: somebody's garden in full summer, before any of the tools. */
export const intro = signal(mine === null);
const shownOff = mine === null ? ((g: Garden): Garden => ({ ...g, props: g.props.filter((p) => p.what !== 'tree') }))(exampleGarden(planYear())) : null;
export const doc = computed(() => looking.value ?? draft.value ?? (intro.value && shownOff ? shownOff : garden.value));
export const site = computed(() => { setLastYear(looking.value ? null : lastYear.value); return siteOf(doc.value); });
/** The settled garden, for anything slow enough to skip while dragging. */
export const settled = computed(() => { setLastYear(lastYear.value); return siteOf(garden.value); });
export const jobs = computed<Job[]>(() => planJobs(settled.value));
export const upNext = computed(() => nextJob(jobs.value, today.value));

interface Step { before: Garden; label: string }
const past = signal<Step[]>([]);
const ahead = signal<Step[]>([]);
export const canUndo = computed(() => past.value.at(-1)?.label ?? null);
export const canRedo = computed(() => ahead.value.at(-1)?.label ?? null);

let joined = { key: '', at: 0 };
/**
 * Change the garden. The label finishes the sentence "Undo ...". Changes that share a `join` key and
 * come quickly after each other, like holding down a plus button, count as one.
 */
export function change(label: string, next: Garden | ((g: Garden) => Garden), join = ''): void {
  const g = garden.value;
  const n = typeof next === 'function' ? next(g) : next;
  batch(() => {
    draft.value = null;
    looking.value = null;
    if (n === g) return;
    // Nothing is taken in that could not be read back tomorrow.
    if (tooBig(n) && !tooBig(g)) { setTimeout(() => say('That is more than one garden can hold, so it was left out.', 'no')); return; }
    const t = Date.now();
    if (!(join && joined.key === join && t - joined.at < 1400 && past.value.length)) past.value = [...past.value.slice(-79), { before: g, label }];
    joined = { key: join, at: t };
    ahead.value = [];
    garden.value = n;
    fresh.value = false;
  });
}
export function undo(): void {
  const s = past.value.at(-1);
  if (!s) return;
  joined = { key: '', at: 0 };
  batch(() => {
    past.value = past.value.slice(0, -1);
    ahead.value = [...ahead.value, { before: garden.value, label: s.label }];
    draft.value = null;
    looking.value = null;
    garden.value = s.before;
    toast.value = null;
    tidySelection();
  });
}
export function redo(): void {
  const s = ahead.value.at(-1);
  if (!s) return;
  batch(() => {
    ahead.value = ahead.value.slice(0, -1);
    past.value = [...past.value, { before: garden.value, label: s.label }];
    looking.value = null;
    garden.value = s.before;
    tidySelection();
  });
}
function tidySelection(): void {
  const s = picked.value;
  const g = garden.value;
  if (!s) return;
  const ok = s.kind === 'plant' ? g.plantings.some((p) => p.id === s.id) : s.kind === 'prop' ? g.props.some((p) => p.id === s.id) : g.beds.some((b) => b.id === s.id);
  if (!ok) picked.value = null;
}

let timer = 0;
/** The garden another window just saved. It is on disk already. */
let heard: Garden | null = null;
effect(() => {
  const g = garden.value;
  if (!disk) { if (!fresh.peek()) saveFailed.value = true; return; }
  if (fresh.peek() || g === heard) return;
  clearTimeout(timer);
  timer = setTimeout(save, 400, g) as unknown as number;
});
function save(g: Garden): void {
  try {
    if (!disk || !v.is(GardenSchema, g)) throw new Error('this would not open again');
    disk.setItem(KEY, JSON.stringify(g));
    saveFailed.value = false;
  } catch {
    saveFailed.value = true;
  }
}
// The same garden open in two windows: whichever is worked in last, the other follows, so neither saves over the other.
if (typeof addEventListener === 'function') addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  const g = load(KEY);
  if (!g) return;
  clearTimeout(timer);
  const label = 'what you did in the other window';
  batch(() => {
    if (!fresh.value && past.value.at(-1)?.label !== label) past.value = [...past.value.slice(-79), { before: garden.value, label }];
    ahead.value = [];
    draft.value = null;
    looking.value = null;
    heard = garden.value = g;
    fresh.value = intro.value = false;
    tidySelection();
  });
});
export function saveNow(): void {
  clearTimeout(timer);
  if (!fresh.value) save(garden.value);
}
const BEFORE = 'gardensync.9.before';
/** The last garden that was cleared away, kept so that a wrong tap is never the end of it. */
export const before = signal<Garden | null>(load(BEFORE));
export const EXAMPLE = 'Example backyard';
/** True while the garden on screen is the one we made, not theirs. */
export const isExample = computed(() => garden.value.name === EXAMPLE);
function setAside(): void {
  const g = garden.value;
  if (!g.beds.length || g.name === EXAMPLE) return;
  before.value = g;
  try { disk?.setItem(BEFORE, JSON.stringify(g)); } catch { /* the undo button still has it */ }
}
/** Put a whole garden in place: opened from a file, the example, or a clean slate. */
export function open(g: Garden, label = 'opening a garden'): void {
  setAside();
  batch(() => {
    picked.value = null;
    held.value = null;
    intro.value = false;
    change(label, g);
  });
}
/** Turn to the next year, once this one is safely kept. */
export function nextYear(): boolean {
  const g = garden.value;
  if (!keepYear(g)) { say(`This browser has no room left to keep ${g.year}, so nothing was changed. Save a copy under Settings first.`, 'no'); return false; }
  change('starting a new year', turnYear(g));
  return true;
}

// ---- What is on screen ----
export type StepName = 'beds' | 'plants' | 'year';
export const step = signal<StepName>('beds');
/** The page that is open under My year. */
export type Part = 'jobs' | 'water' | 'shopping' | 'harvest';
export const part = signal<Part>('jobs');
/** An empty yard starts in June, green and ready; a planned one starts today. */
const within = (d: DayNum, y: number) => Math.max(dayFromParts(y, 1, 1), Math.min(dayFromParts(y, 12, 31), d));
/** Today, or the nearest day of the year being planned. */
export const home = computed(() => within(today.value, garden.value.year));
export const day = signal<DayNum>(garden.value.beds.length ? home.value : dayFromParts(garden.value.year, 6, 12));
let planned = garden.value.year;
// The calendar follows the garden into another year, or the beds would be drawn on a day before anything was planted.
effect(() => {
  const y = garden.value.year;
  if (y === planned) return;
  planned = y;
  const p = partsFromDay(day.peek());
  day.value = dayFromParts(y, p.month, Math.min(p.day, daysInMonth(y, p.month)));
});
let cameFrom: DayNum | null = null;
/** Open an earlier year, or null to come back to this one. */
export function lookAt(g: Garden | null): void {
  stopGlide();
  batch(() => {
    picked.value = null;
    held.value = null;
    hint.value = null;
    draft.value = null;
    toast.value = null;
    if (g && !looking.value) cameFrom = day.value;
    looking.value = g;
    day.value = g ? dayFromParts(g.year, 7, 24) : cameFrom ?? home.value;
  });
}
export type Pick = { kind: 'bed' | 'prop' | 'plant'; id: string } | { kind: 'spot'; id: string; x: number; y: number };
export const picked = signal<Pick | null>(null);

export type Held =
  | { what: 'plant'; plantId: string; planting: Planting; over: string | null; verdict: Verdict | null; moving: boolean; later?: Follow | null }
  | { what: 'bed'; preset: string; size: number; bed: Bed; moving: boolean }
  | { what: 'prop'; prop: Prop; moving: boolean };
/** In the gardener's hand: following the pointer until it is put down. */
export const held = signal<Held | null>(null);
/** True while a press is carrying it, rather than waiting for a tap. */
export const dragging = signal(false);

/** On a phone: how much of the screen the shelf takes. */
export const sheet = signal<'low' | 'mid' | 'tall'>('mid');

export interface Act { label: string; run: () => void }
export interface Toast { id: number; at: number; text: string; tone: 'plain' | 'no' | 'good'; acts: Act[] }
export const toast = signal<Toast | null>(null);
let toastN = 0;
/** Refusals, and anything with a button, stay until the next tap. The rest leave by themselves once read. */
export const stays = (t: Toast) => t.tone === 'no' || t.acts.length > 0;
export function say(text: string, tone: Toast['tone'] = 'plain', act?: Act | Act[], ms?: number): void {
  const id = ++toastN;
  const t: Toast = { id, at: Date.now(), text, tone, acts: act ? [act].flat() : [] };
  toast.value = t;
  // About as long as it takes to read twice.
  setTimeout(() => { if (toast.value?.id === id) toast.value = null; }, ms ?? (stays(t) ? 45000 : Math.max(5000, 2500 + text.length * 75)));
}

export type Sheet = null | 'settings' | 'print' | 'fill';
export const dialog = signal<Sheet>(null);
/** Show the hours of sun on the soil. */
export const sunMap = signal(false);
export const hour = signal(8.9);
/** Extra things to draw: where a suggested plant would go. */
export const hint = signal<Planting | null>(null);
export const wantsLights = signal((() => { try { return disk?.getItem('gardensync.9.lights') === '1'; } catch { return false; } })());
effect(() => { try { disk?.setItem('gardensync.9.lights', wantsLights.value ? '1' : '0'); } catch { /* private window */ } });

const calmQuery = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)');
export const calm = signal(calmQuery?.matches ?? false);
calmQuery?.addEventListener('change', (e) => { calm.value = e.matches; });

let glide = 0;
/** Run the calendar to a day so the change can be watched. */
export function showDay(to: DayNum, ms = 900): void {
  cancelAnimationFrame(glide);
  const from = day.value;
  if (calm.value || Math.abs(to - from) < 2 || typeof requestAnimationFrame === 'undefined') { day.value = to; return; }
  const t0 = performance.now();
  const run = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    day.value = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) glide = requestAnimationFrame(run);
  };
  glide = requestAnimationFrame(run);
}
export function stopGlide(): void { cancelAnimationFrame(glide); }
/** The height of summer: most things are at full size. */
export const highSummer = computed(() => dayFromParts(doc.value.year, 7, 24));

// ---- Reading ----
export const selectedPlanted = computed(() => {
  const s = picked.value;
  return s?.kind === 'plant' ? site.value.planted.get(s.id) ?? null : null;
});
export const selectedBed = computed(() => {
  const s = picked.value;
  return s && (s.kind === 'bed' || s.kind === 'spot') ? site.value.beds.get(s.id) ?? null : null;
});
export const selectedProp = computed(() => {
  const s = picked.value;
  return s?.kind === 'prop' ? doc.value.props.find((p) => p.id === s.id) ?? null : null;
});
export const selectedVerdict = computed(() => {
  const p = selectedPlanted.value;
  return p ? judge(site.value, p.planting) : null;
});

/** Plants standing where they will not do well. Worked out in slices once the garden has been still a moment. */
export const sore = signal<Trouble[]>([]);
effect(() => {
  const s = settled.value, todo = [...s.garden.plantings], out: Trouble[] = [];
  const work = () => {
    const t0 = performance.now();
    while (todo.length && performance.now() - t0 < 8) { const t = troubleWith(s, todo.shift()!); if (t) out.push(t); }
    if (todo.length) timer = setTimeout(work, 12); else if (out.length || sore.peek().length) sore.value = out;
  };
  let timer = setTimeout(work, 260);
  return () => clearTimeout(timer);
});

// ---- Changing ----
export const withBed = (g: Garden, b: Bed): Garden => ({ ...g, beds: g.beds.some((x) => x.id === b.id) ? g.beds.map((x) => (x.id === b.id ? b : x)) : [...g.beds, b] });
export const withProp = (g: Garden, b: Prop): Garden => ({ ...g, props: g.props.some((x) => x.id === b.id) ? g.props.map((x) => (x.id === b.id ? b : x)) : [...g.props, b] });
export const withPlanting = (g: Garden, p: Planting): Garden => ({ ...g, plantings: g.plantings.some((x) => x.id === p.id) ? g.plantings.map((x) => (x.id === p.id ? p : x)) : [...g.plantings, p] });
export function removeThing(s: Pick): void {
  const g = garden.value;
  if (s.kind === 'plant') {
    const p = settled.value.planted.get(s.id);
    change(`removing the ${p?.crop.plant.name.toLowerCase() ?? 'plant'}`, { ...g, plantings: g.plantings.filter((x) => x.id !== s.id) });
  } else if (s.kind === 'prop') change('removing it', { ...g, props: g.props.filter((x) => x.id !== s.id) });
  else {
    const b = g.beds.find((x) => x.id === s.id);
    const n = g.plantings.filter((p) => p.bedId === s.id).length;
    change(`removing ${b?.name ?? 'the bed'}`, { ...g, beds: g.beds.filter((x) => x.id !== s.id), plantings: g.plantings.filter((x) => x.bedId !== s.id) });
    say(n ? `${b?.name ?? 'The bed'} and the ${n === 1 ? 'plant' : `${n} plantings`} in it are gone.` : `${b?.name ?? 'The bed'} is gone.`, 'plain', { label: 'Undo', run: undo });
  }
  picked.value = null;
}
