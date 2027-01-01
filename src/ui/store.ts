// What the gardener is working on, and what they are looking at. The garden is one document that is
// only ever replaced, never changed in place, so undo is a list of earlier documents.
import { batch, computed, effect, signal } from '@preact/signals';
import * as v from 'valibot';
import { dayFromParts, isIsoDate, isoFromLocal, partsFromDay, toDay, toIso, type DayNum } from '../domain/dates';
import { emptyGarden, exampleGarden, setYearNow } from '../garden/home';
import { GardenSchema, type Bed, type Garden, type Planting, type Prop } from '../garden/model';
import { siteOf } from '../garden/site';
import { readV8 } from '../platform/v8';
import { judge, type Verdict } from '../science/fit';
import { nextJob, planJobs, type Job } from '../science/plan';

const KEY = 'gardensync.9';
const LAST = 'gardensync.9.last';

// ---- Today ----
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('today');
export const today = signal<DayNum>(toDay(asked && isIsoDate(asked) ? asked : isoFromLocal(new Date())));
setYearNow(partsFromDay(today.value).year);
/** From October on, people are planning next year. */
export function planYear(): number {
  const p = partsFromDay(today.value);
  return p.month >= 10 ? p.year + 1 : p.year;
}

// ---- The document ----
function load(key: string): Garden | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const r = v.safeParse(GardenSchema, JSON.parse(raw));
    return r.success ? r.output : null;
  } catch {
    return null;
  }
}
const mine = typeof localStorage === 'undefined' ? null : load(KEY);
/** A garden made with version 8 in this same browser opens by itself. The old save is left where it was. */
export const brought = mine || typeof localStorage === 'undefined' ? null : readV8(localStorage);
const saved = mine ?? brought?.garden ?? null;
export const fresh = signal(saved === null);
export const garden = signal<Garden>(saved ?? emptyGarden(planYear()));
export const lastYear = signal<Garden | null>(typeof localStorage === 'undefined' ? null : load(LAST));
/** The garden as it looks mid-drag. Never saved. */
export const draft = signal<Garden | null>(null);
/** The first thing a newcomer sees: somebody's garden in full summer, before any of the tools. */
export const intro = signal(saved === null);
const shownOff = saved === null ? ((g: Garden): Garden => ({ ...g, props: g.props.filter((p) => p.what !== 'tree') }))(exampleGarden(planYear())) : null;
export const doc = computed(() => draft.value ?? (intro.value && shownOff ? shownOff : garden.value));
export const site = computed(() => siteOf(doc.value));
/** The settled garden, for anything slow enough to skip while dragging. */
export const settled = computed(() => siteOf(garden.value));
export const jobs = computed<Job[]>(() => planJobs(settled.value));
export const upNext = computed(() => nextJob(jobs.value, today.value));
export const saveFailed = signal(false);

interface Step { before: Garden; label: string }
const past = signal<Step[]>([]);
const ahead = signal<Step[]>([]);
export const canUndo = computed(() => past.value.at(-1)?.label ?? null);
export const canRedo = computed(() => ahead.value.at(-1)?.label ?? null);

/** Change the garden. The label finishes the sentence "Undo ...". */
export function change(label: string, next: Garden | ((g: Garden) => Garden)): void {
  const g = garden.value;
  const n = typeof next === 'function' ? next(g) : next;
  batch(() => {
    draft.value = null;
    if (n === g) return;
    past.value = [...past.value.slice(-79), { before: g, label }];
    ahead.value = [];
    garden.value = n;
    fresh.value = false;
  });
}
export function undo(): void {
  const s = past.value.at(-1);
  if (!s) return;
  batch(() => {
    past.value = past.value.slice(0, -1);
    ahead.value = [...ahead.value, { before: garden.value, label: s.label }];
    draft.value = null;
    garden.value = s.before;
    tidySelection();
  });
}
export function redo(): void {
  const s = ahead.value.at(-1);
  if (!s) return;
  batch(() => {
    ahead.value = ahead.value.slice(0, -1);
    past.value = [...past.value, { before: garden.value, label: s.label }];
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
effect(() => {
  const g = garden.value;
  if (typeof localStorage === 'undefined' || fresh.peek()) return;
  clearTimeout(timer);
  timer = setTimeout(save, 400, g) as unknown as number;
});
function save(g: Garden): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(g));
    saveFailed.value = false;
  } catch {
    saveFailed.value = true;
  }
}
export function saveNow(): void {
  clearTimeout(timer);
  if (!fresh.value) save(garden.value);
}
/** Put a whole garden in place: opened from a file, the example, or a clean slate. */
export function open(g: Garden, label = 'opening a garden'): void {
  batch(() => {
    picked.value = null;
    held.value = null;
    intro.value = false;
    change(label, g);
  });
}
export function nextYear(): void {
  const g = garden.value;
  try { localStorage.setItem(LAST, JSON.stringify(g)); } catch { saveFailed.value = true; }
  lastYear.value = g;
  const year = g.year + 1;
  const at = siteOf(g);
  change('starting a new year', {
    ...g, year, done: {}, picked: [],
    plantings: g.plantings.flatMap((p) => {
      const one = at.planted.get(p.id);
      if (!one || p.actual?.failed) return [];
      // Perennials stay, and so does garlic that went in last fall.
      const on = one.life.perennial || (one.life.out ?? 0) > dayFromParts(year, 1, 1);
      if (!on) return [];
      return [p.anchor.kind === 'auto' && one.life.perennial ? { ...p, anchor: { kind: 'pinned' as const, bedIn: toIso(one.life.in) } } : p];
    }),
  });
}

// ---- What is on screen ----
export type StepName = 'beds' | 'plants' | 'year';
export const step = signal<StepName>('beds');
/** An empty yard starts in June, green and ready; a planned one starts today. */
export const day = signal<DayNum>(garden.value.beds.length ? today.value : dayFromParts(garden.value.year, 6, 12));
export type Pick = { kind: 'bed' | 'prop' | 'plant'; id: string } | { kind: 'spot'; id: string; x: number; y: number };
export const picked = signal<Pick | null>(null);

export type Held =
  | { what: 'plant'; plantId: string; planting: Planting; over: string | null; verdict: Verdict | null; moving: boolean }
  | { what: 'bed'; preset: string; size: number; bed: Bed; moving: boolean }
  | { what: 'prop'; prop: Prop; moving: boolean };
/** In the gardener's hand: following the pointer until it is put down. */
export const held = signal<Held | null>(null);
/** True while a press is carrying it, rather than waiting for a tap. */
export const dragging = signal(false);

export interface Toast { id: number; text: string; tone: 'plain' | 'no' | 'good'; act?: { label: string; run: () => void } }
export const toast = signal<Toast | null>(null);
let toastN = 0;
export function say(text: string, tone: Toast['tone'] = 'plain', act?: Toast['act'], ms = 6500): void {
  const id = ++toastN;
  toast.value = { id, text, tone, ...(act ? { act } : {}) };
  setTimeout(() => { if (toast.value?.id === id) toast.value = null; }, act ? ms + 3500 : ms);
}

export type Sheet = null | 'settings' | 'print' | 'fill';
export const dialog = signal<Sheet>(null);
/** Show the hours of sun on the soil. */
export const sunMap = signal(false);
export const hour = signal(8.9);
/** Extra things to draw: where a suggested plant would go. */
export const hint = signal<Planting | null>(null);
export const wantsLights = signal(typeof localStorage !== 'undefined' && localStorage.getItem('gardensync.9.lights') === '1');
effect(() => { try { localStorage.setItem('gardensync.9.lights', wantsLights.value ? '1' : '0'); } catch { /* private window */ } });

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
export const highSummer = computed(() => dayFromParts(garden.value.year, 7, 24));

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
