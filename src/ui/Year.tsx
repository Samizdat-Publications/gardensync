// The point of the whole thing: what to do, and when. The next job first, then the year by month,
// with water, shopping and harvest worked out from the same plan.
import { signal } from '@preact/signals';
import { useMemo, useState } from 'preact/hooks';
import { dayFromParts, partsFromDay, toIso, weekday, type DayNum } from '../domain/dates';
import type { Planting } from '../garden/model';
import { toIcs } from '../platform/ics';
import { crop } from '../science/body';
import { gaps, harvestOf, amountWords, peopleMeals, type PeopleLine } from '../science/harvest';
import { holdFor, type Job } from '../science/plan';
import { rotationWarnings } from '../science/rotation';
import { shoppingList, SHOP_GROUP_NAMES, type ShopGroup } from '../science/shopping';
import { trial } from '../science/suggest';
import { judge } from '../science/fit';
import { waterBeds, weekPlan } from '../science/water';
import { cap, dayShort, dayWords, monthWords } from '../science/words';
import { forecast } from './weather-now';
import { printPlan } from './print';
import { Fig, Icon, money } from './parts';
import { change, day, garden, jobs, lastYear, picked, settled, showDay, step, today, upNext, withPlanting } from './store';

type Part = 'jobs' | 'water' | 'shopping' | 'harvest';
export const part = signal<Part>('jobs');
const PARTS: { id: Part; label: string }[] = [{ id: 'jobs', label: 'Jobs' }, { id: 'water', label: 'Water' }, { id: 'shopping', label: 'Shopping' }, { id: 'harvest', label: 'Harvest' }];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WARM: Job['kind'][] = ['indoor', 'sow', 'setout', 'buyplant', 'plantset'];
/** Ticking a job also writes down the day it really happened, and the later jobs move with it. */
export function tick(j: Job, on: boolean): void {
  const g = garden.value;
  const iso = toIso(today.value);
  const done = { ...g.done };
  if (!j.plantings.length) { if (on) done[j.id] = iso; else delete done[j.id]; change(on ? 'ticking a job' : 'clearing a tick', { ...g, done }); return; }
  for (const p of j.plantings) { const k = `${p}:${j.kind}`; if (on) done[k] = iso; else delete done[k]; }
  let plantings = g.plantings;
  // Only when it is really about now: ticking ahead to see how it feels should not rewrite the year.
  const close = today.value >= j.day - 21 && today.value <= j.until + 45;
  if (WARM.includes(j.kind) && (!on || close)) {
    const set = new Set(j.plantings);
    plantings = plantings.map((p) => {
      if (!set.has(p.id)) return p;
      const a: NonNullable<Planting['actual']> = { ...p.actual };
      const key = j.kind === 'indoor' ? 'startedIndoors' : 'bedIn';
      if (on) a[key] = iso; else delete a[key];
      return { ...p, actual: a };
    });
  }
  change(on ? 'ticking a job' : 'clearing a tick', { ...g, done, plantings });
}

function whenWords(j: Job): string {
  const t = today.value;
  if (j.day <= t && j.until >= t) return j.until - t < 3 ? 'Now, and soon' : `Any day now, until ${dayWords(j.until)}`;
  const d = j.day - t;
  if (d > 0 && d <= 1) return 'Tomorrow';
  if (d > 0 && d < 14) return `In ${d} days, ${dayWords(j.day)}`;
  if (d > 0 && d < 70) return `${dayWords(j.day)}, in ${Math.round(d / 7)} weeks`;
  return j.until - j.day > 6 ? `${dayWords(j.day)} to ${dayShort(j.until)}` : dayWords(j.day);
}

function Next({ j }: { j: Job }) {
  const hold = holdFor(j, j.plantId ? crop(j.plantId) : undefined, forecast.value ?? []);
  return (
    <section class="next" aria-label="Next job">
      <div class="next-head">
        <div><p class="next-when">{whenWords(j)}</p><h1>{j.title}</h1>{j.where && <p class="next-where">{j.where}</p>}</div>
        {j.plantId && <span><Fig id={j.plantId} /></span>}
      </div>
      {hold && <p class="why no"><Icon n="no" size={20} />{hold}</p>}
      <ol>{j.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p class="next-why">{j.why}</p>
      <div class="row">
        <button type="button" class="do loud" onClick={() => tick(j, true)}><Icon n="check" />Done</button>
        <button type="button" onClick={() => showDay(Math.max(j.day, dayFromParts(garden.value.year, 1, 1)))}>See it in the garden</button>
      </div>
    </section>
  );
}

function Row({ j }: { j: Job }) {
  const [open, setOpen] = useState(false);
  const late = !j.done && j.until < today.value && j.kind !== 'bloom' && j.kind !== 'pick';
  return (
    <li class={`job ${j.kind}${j.done ? ' done' : ''}${late ? ' late' : ''}`}>
      {j.kind === 'bloom' ? <span class="bloom-dot" aria-hidden="true" /> : (
        <button type="button" class="box" role="checkbox" aria-checked={j.done} aria-label={`${j.title}: done`} onClick={() => tick(j, !j.done)}>{j.done && <Icon n="check" size={20} />}</button>
      )}
      <button type="button" class="job-main" aria-expanded={open} onClick={() => { setOpen(!open); if (!open) { showDay(j.day); if (j.plantings[0]) picked.value = null; } }}>
        <b>{j.title}</b>
        <span>{j.until - j.day > 6 && j.kind !== 'clear' ? `${dayShort(j.day)} to ${dayShort(j.until)}` : dayShort(j.day)}{late ? '. Late, but worth doing if you still can' : ''}{j.where && !late ? `, ${j.where}` : ''}</span>
      </button>
      {open && <div class="job-more"><ol>{j.steps.map((s) => <li key={s}>{s}</li>)}</ol>{j.why && <p>{j.why}</p>}</div>}
    </li>
  );
}

function Jobs() {
  const all = jobs.value;
  const next = upNext.value;
  const rot = rotationWarnings(lastYear.value, garden.value);
  const y = garden.value.year;
  const months = useMemo(() => {
    const m = new Map<string, { at: DayNum; list: Job[] }>();
    for (const j of all) {
      const p = partsFromDay(j.day);
      const k = `${p.year}-${p.month}`;
      if (!m.has(k)) m.set(k, { at: j.day, list: [] });
      m.get(k)!.list.push(j);
    }
    return [...m.values()];
  }, [all]);
  if (!all.length) return <p class="lead">Once you have planted something, everything you need to do all year shows up here, in order.</p>;
  const nowMonth = partsFromDay(today.value);
  const old = (at: DayNum) => { const p = partsFromDay(at); return p.year < nowMonth.year || (p.year === nowMonth.year && p.month < nowMonth.month); };
  const gone = months.filter((m) => old(m.at)), coming = months.filter((m) => !old(m.at));
  const block = (m: { at: DayNum; list: Job[] }) => (
    <section class="month" key={m.at}><h2>{monthWords(m.at)}{partsFromDay(m.at).year !== y ? ` ${partsFromDay(m.at).year}` : ''}</h2><ul>{m.list.map((j) => <Row j={j} key={j.id} />)}</ul></section>
  );
  return (
    <>
      {next ? <Next j={next} /> : <p class="lead">Nothing left to do this year. Sit down for a minute.</p>}
      {rot.map((r) => <p class="why" key={r.bedId + r.family}><Icon n="turn" size={20} />{r.text}</p>)}
      {coming.map(block)}
      {gone.length > 0 && <details class="gone"><summary>Earlier this year</summary>{gone.map(block)}</details>}
      <div class="row out">
        <button type="button" onClick={() => printPlan()}><Icon n="print" />Print for the fridge</button>
        <button type="button" onClick={() => {
          const blob = new Blob([toIcs(all, garden.value.name, y)], { type: 'text/calendar' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `garden-${y}.ics`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }}><Icon n="calendar" />Put in my calendar</button>
      </div>
    </>
  );
}

function Water() {
  const s = settled.value;
  const live = Math.abs(day.value - today.value) < 2;
  const at = day.value;
  const w = live ? forecast.value ?? undefined : undefined;
  const beds = waterBeds(s, at, w);
  const week = weekPlan(s, at, w);
  const need = beds.filter((b) => b.gallons > 0.05).sort((a, b) => b.gallons - a.gallons);
  const total = need.reduce((t, b) => t + b.gallons, 0);
  const most = Math.max(1, ...week.map((d) => d.gallons));
  const rain = w?.filter((o) => o.day >= at && o.day < at + 7).reduce((t, o) => t + o.rainIn, 0);
  return (
    <>
      <h1>{total < 0.3 ? 'No watering needed this week' : total < 1.5 ? 'Just a splash of water this week' : `About ${Math.round(total)} gallons this week`}</h1>
      <p class="lead">{live ? (rain !== undefined ? (rain < 0.05 ? 'No rain in the forecast for the next 7 days.' : `The forecast has ${rain.toFixed(1)} inches of rain in the next 7 days, and that is already taken off.`) : 'Worked out from a usual week here. The live forecast did not load.') : `A usual week around ${dayWords(at)}. Slide the yardstick to see any other.`}</p>
      {total >= 1.5 && (
        <div class="week" role="img" aria-label={week.map((d) => `${dayShort(d.day)}: ${Math.round(d.gallons)} gallons`).join(', ')}>
          {week.map((d) => <div key={d.day}><span>{d.gallons >= 0.5 ? Math.round(d.gallons) : ''}</span><i style={{ height: `${(d.gallons / most) * 74 + (d.gallons > 0 ? 4 : 0)}px` }} /><small>{DAYS[weekday(d.day)]}</small></div>)}
        </div>
      )}
      <ul class="lines">{need.map((b) => <li key={b.bedId}><button type="button" onClick={() => { picked.value = { kind: 'bed', id: b.bedId }; }}><b>{b.name}</b><em>{b.gallons < 3 ? `${Math.round(b.gallons * 10) / 10}` : Math.round(b.gallons)} gal</em><span>{cap(b.howOften)}. {b.why}</span></button></li>)}</ul>
    </>
  );
}
function Shopping() {
  const s = settled.value;
  const list = shoppingList(s);
  const groups = [...new Set(list.lines.map((l) => l.group))] as ShopGroup[];
  const done = garden.value.done;
  const left = list.lines.filter((l) => done[`buy:${l.id}`] === undefined);
  const cost = left.reduce((t, l) => t + (l.cost ?? 0), 0);
  const tickIt = (id: string) => { const d = { ...done }; const k = `buy:${id}`; if (d[k]) delete d[k]; else d[k] = toIso(today.value); change('ticking the shopping', { ...garden.value, done: d }); };
  if (!list.lines.length) return <p class="lead">Nothing to buy yet. Plan a bed or plant something and the list writes itself.</p>;
  return (
    <>
      <h1>{left.length === 0 ? 'You have everything' : left.length === list.lines.length ? `About ${money(cost)} in all` : `About ${money(cost)} still to buy`}</h1>
      <p class="lead">{list.prices} Tick off what you already have.</p>
      {groups.map((g) => (
        <section class="month" key={g}><h2>{SHOP_GROUP_NAMES[g]}</h2>
          <ul>{list.lines.filter((l) => l.group === g).map((l) => {
            const on = done[`buy:${l.id}`] !== undefined;
            return <li class={`job${on ? ' done' : ''}`} key={l.id}><button type="button" class="box" role="checkbox" aria-checked={on} aria-label={`${l.what}: have it`} onClick={() => tickIt(l.id)}>{on && <Icon n="check" size={20} />}</button>
              <div class="job-main"><b>{cap(l.what)}<em>{l.cost !== null ? money(l.cost) : ''}</em></b><span>{l.many} {l.unit}{l.note ? `. ${l.note}` : ''}</span></div></li>;
          })}</ul>
        </section>
      ))}
    </>
  );
}

/** How it compares with what the household would eat. The amount itself is already in the row. */
function eatWords(p: PeopleLine): string {
  const n = garden.value.people, who = n === 1 ? 'one person' : `${n} people`;
  if (p.enough === 'much') return `More than ${who} will eat fresh. Plan to share it or put some up`;
  if (p.enough === 'enough') return `About right for ${who}`;
  return `${cap(who)} would eat around ${amountWords(p.plantId, p.want, p.unit)}`;
}
function Harvest() {
  const s = settled.value;
  const h = harvestOf(s);
  const people = peopleMeals(s);
  const empty = gaps(s).slice(0, 4);
  const byId = new Map(people.map((p) => [p.plantId, p]));
  const food = h.crops.filter((c) => c.food);
  if (!food.length) return <p class="lead">Plant something to eat and this page tells you how much to expect, and when.</p>;
  return (
    <>
      <h1>Around {Math.round(h.pounds)} pounds of food</h1>
      <p class="lead">A fair year, with the sun each plant really gets in your garden. Weather, bugs and rabbits will have their say.</p>
      <ul class="lines">{food.map((c) => { const p = byId.get(c.plantId); return (
        <li key={c.plantId} class={p?.enough ?? ''}><div><i class="line-fig"><Fig id={c.plantId} /></i><b>{c.name}</b><em>{amountWords(c.plantId, c.amount, c.unit)}</em><span>{dayShort(c.start)} to {dayShort(c.end)}{p ? `. ${eatWords(p)}` : ''}</span></div></li>
      ); })}</ul>
      <label class="people">People eating from this garden
        <input type="number" min={1} max={30} value={garden.value.people} onChange={(e) => change('changing how many people', { ...garden.value, people: Math.max(1, Math.min(30, Math.round(+e.currentTarget.value) || 1)) })} />
      </label>
      {empty.length > 0 && <h2 class="shelf-head">Empty soil you could use</h2>}
      {empty.map((g) => (
        <section class="gap" key={`${g.bedId}${g.from}`}>
          <p><b>{g.bed}</b>: {Math.round(g.area)} square feet sit empty from {dayWords(g.from)} to {dayWords(g.to)}.</p>
          <div class="row">{g.ideas.map((i) => {
            const c = crop(i.plantId)!;
            return <button type="button" key={i.plantId} onClick={() => {
              const bed = s.beds.get(g.bedId)!;
              const p = { ...trial(c, bed, i.x, i.y, s.garden.year), method: i.method, anchor: { kind: 'pinned' as const, bedIn: toIso(i.plantOn) } };
              const v = judge(s, p);
              change(`planting ${c.plant.name.toLowerCase()}`, withPlanting(garden.value, v.ok ? p : { ...p, forced: true }));
              step.value = 'plants';
              picked.value = { kind: 'plant', id: p.id };
              showDay(i.pickFrom);
            }}>{c.plant.name}, in by {dayShort(i.plantOn)}</button>;
          })}</div>
        </section>
      ))}
    </>
  );
}

export function YearPanel() {
  const p = part.value;
  return (
    <div class="panel-body year">
      <div class="parts" role="tablist" aria-label="My year">{PARTS.map((x) => <button type="button" role="tab" aria-selected={x.id === p} key={x.id} onClick={() => { part.value = x.id; }}>{x.label}</button>)}</div>
      <div class="scroll" key={p}>{p === 'jobs' ? <Jobs /> : p === 'water' ? <Water /> : p === 'shopping' ? <Shopping /> : <Harvest />}</div>
    </div>
  );
}
