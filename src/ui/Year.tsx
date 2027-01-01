// The point of the whole thing: what to do, and when. The next job first, then the year by month,
// with water, shopping and harvest worked out from the same plan.
import { useMemo, useState } from 'preact/hooks';
import { dayFromParts, partsFromDay, toDay, toIso, weekday, type DayNum } from '../domain/dates';
import type { Planting } from '../garden/model';
import { toIcs } from '../platform/ics';
import { crop } from '../science/body';
import { gaps, harvestOf, amountWords, peopleMeals, type PeopleLine } from '../science/harvest';
import { holdFor, type Job } from '../science/plan';
import { rotationWarnings } from '../science/rotation';
import { entryOf, totals, totalWords, type LogUnit } from '../science/log';
import { newId } from '../garden/model';
import { shoppingList, SHOP_GROUP_NAMES, type ShopGroup } from '../science/shopping';
import { trial } from '../science/suggest';
import { judge, nearestGood } from '../science/fit';
import { newPlanting } from '../garden/home';
import { startPatch } from '../science/suggest';
import { normalDay, waterBeds, weekPlan } from '../science/water';
import { plural, cap, dayShort, dayWords, listWords, monthWords } from '../science/words';
import { forecast } from './weather-now';
import { printPlan } from './print';
import { Fig, Icon, money, Plain } from './parts';
import { change, day, garden, isExample, jobs, lastYear, lookAt, nextYear, part, picked, planYear, say, settled, sheet, showDay, step, today, undo, upNext, withPlanting, years, type Part } from './store';

const PARTS: { id: Part; label: string }[] = [{ id: 'jobs', label: 'Jobs' }, { id: 'water', label: 'Water' }, { id: 'shopping', label: 'Shopping' }, { id: 'harvest', label: 'Harvest' }];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WARM: Job['kind'][] = ['indoor', 'sow', 'setout', 'buyplant', 'plantset'];
/** Ticking a job also writes down the day it really happened, and the later jobs move with it. */
export function tick(j: Job, on: boolean): void {
  write(j, on);
  if (!on || !j.every) return;
  const now = jobs.value.find((x) => x.id === j.id);
  if (now && !now.done) say(`Done for now. Next time: ${dayWords(now.day)}.`, 'good', { label: 'Undo', run: undo }, 6000);
}
function write(j: Job, on: boolean): void {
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

const everyWords = (j: Job) => `every ${j.every!.days === 7 ? 'week' : `${Math.round(j.every!.days / 7)} weeks`} until ${dayWords(j.every!.until)}`;
function whenWords(j: Job): string {
  const t = today.value;
  if (j.every && j.day <= t && j.until >= t) return `This week, then ${everyWords(j)}`;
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
      <ol>{j.steps.map((s) => <li key={s}><Plain text={s} /></li>)}</ol>
      <p class="next-why"><Plain text={j.why} /></p>
      <div class="row">
        <button type="button" class="do loud" onClick={() => tick(j, true)}><Icon n="check" />Done</button>
        <button type="button" onClick={() => {
          // On a phone the shelf covers the garden, so it has to get out of the way first.
          sheet.value = 'low';
          showDay(Math.max(j.day, dayFromParts(garden.value.year, 1, 1)));
        }}>See it in the garden</button>
      </div>
    </section>
  );
}

/** Jobs that are not about one plant get the thing you would be holding. */
const TOOL: Partial<Record<Job['kind'], string>> = { order: 'seed-packet', fill: 'trowel', mulch: 'trug', cover: 'row-cover', rest: 'gloves', feed: 'watering-can' };
function Pic({ j }: { j: Job }) {
  const tool = j.plantId ? null : TOOL[j.kind];
  return <span class="job-fig">{j.plantId ? <Fig id={j.plantId} /> : tool ? <Thing name={tool} /> : <Icon n="list" size={26} />}</span>;
}
function Row({ j }: { j: Job }) {
  const [open, setOpen] = useState(false);
  const late = !j.done && j.until < today.value && j.kind !== 'bloom' && j.kind !== 'pick';
  return (
    <li class={`job ${j.kind}${j.done ? ' done' : ''}${late ? ' late' : ''}`}>
      <button type="button" class="job-main" aria-expanded={open} onClick={() => { setOpen(!open); if (!open) { showDay(j.day); if (j.plantings[0]) picked.value = null; } }}>
        <Pic j={j} />
        <b>{j.title}</b>
        <span>{j.idea ? 'An idea, if you like. ' : ''}{j.every && !j.done ? `${dayShort(j.day)}, then ${everyWords(j)}` : j.until - j.day > 6 && j.kind !== 'clear' ? `${dayShort(j.day)} to ${dayShort(j.until)}` : dayShort(j.day)}{late ? '. Late, but worth doing if you still can' : ''}{j.where && !late ? `, ${j.where}` : ''}</span>
      </button>
      {j.kind !== 'bloom' && !j.idea && <button type="button" class="box" role="checkbox" aria-checked={j.done} aria-label={`${j.title}: done`} onClick={() => tick(j, !j.done)}>{j.done && <Icon n="check" size={20} />}</button>}
      {open && <div class="job-more"><ol>{j.steps.map((s) => <li key={s}><Plain text={s} /></li>)}</ol>{j.why && <p><Plain text={j.why} /></p>}{j.idea && <div class="row"><button type="button" class="do" onClick={() => addIdea(j)}>Add it to my plan</button></div>}</div>}
    </li>
  );
}

/** Puts a suggested fall planting into the bed it was suggested for. */
function addIdea(j: Job): void {
  const s = settled.value, c = j.plantId ? crop(j.plantId) : undefined, bed = s.beds.get(j.beds[0] ?? '');
  if (!c || !bed) return;
  const { w, l } = startPatch(c, bed);
  const p = newPlanting(c.id, bed.id, 0, 0, w, l, s.garden.year, { method: 'plant', anchor: { kind: 'auto', window: 'overwinter', season: s.garden.year + 1, offsetDays: 0 } });
  const v = judge(s, p), hit = v.ok ? p : nearestGood(s, p, 400)?.planting;
  if (!hit) { say(`${bed.name} has no room for ${c.plant.name.toLowerCase()} this fall.`, 'no'); return; }
  change(`adding ${c.plant.name.toLowerCase()}`, withPlanting(garden.value, hit));
  say(`${c.plant.name} goes into ${s.beds.get(hit.bedId)!.name} this fall. It is in your jobs and your shopping now.`, 'good', { label: 'Undo', run: undo });
}

/** Nobody should be told to buy a truckload of soil they already have. Asked once. */
const ASKED = 'ask:soil';
const boxesOf = () => garden.value.beds.filter((b) => !(b.open && b.material === 'mound'));
const soilOpen = () => !isExample.value && garden.value.done[ASKED] === undefined && boxesOf().some((b) => !b.full);
function AskSoil() {
  const boxes = boxesOf();
  if (!soilOpen()) return null;
  const what = boxes.every((b) => !b.open) ? 'pots' : boxes.some((b) => !b.open) ? 'beds and pots' : 'beds';
  const answer = (full: boolean) => {
    const g = garden.value;
    change('saying what has soil in it', { ...g, done: { ...g.done, [ASKED]: toIso(today.value) }, beds: full ? g.beds.map((b) => ({ ...b, full: true })) : g.beds });
  };
  return (
    <section class="ask">
      <h2>{boxes.length === 1 ? `Is there soil in ${boxes[0]!.name} already?` : `Is there soil in your ${what} already?`}</h2>
      <div class="row">
        <button type="button" class="do" onClick={() => answer(true)}>{boxes.length === 1 ? 'Yes' : 'Yes, in all of them'}</button>
        <button type="button" onClick={() => answer(false)}>{boxes.length === 1 ? 'No, it is new' : 'No, they are new'}</button>
        {boxes.length > 1 && <button type="button" onClick={() => { answer(false); say('Pick each bed or pot that is full, and tick "Full of soil already" on its card.'); }}>In some</button>}
      </div>
    </section>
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
  const turn = planYear() > y && (
    <section class="newyear"><h2>Ready for {y + 1}?</h2><p>Your beds and everything that lives from year to year stay where they are. {y} is kept, so you can look back at it, and the planner knows what grew where.</p>
      <button type="button" class="do" onClick={() => { if (nextYear()) say(`This is ${y + 1}. Everything you planted in ${y} is kept under My year.`, 'good', { label: 'Undo', run: undo }); }}>Plan {y + 1} in these beds</button></section>
  );
  const back = years.value.length > 0 && <div class="row out">{years.value.slice(0, 4).map((g) => <button type="button" key={g.year} onClick={() => lookAt(g)}>Look back at {g.year}</button>)}</div>;
  if (!all.length) return <>{turn}<p class="lead">Once you have planted something, everything you need to do all year shows up here, in order.</p>{back}</>;
  const nowMonth = partsFromDay(today.value);
  const old = (at: DayNum) => { const p = partsFromDay(at); return p.year < nowMonth.year || (p.year === nowMonth.year && p.month < nowMonth.month); };
  const gone = months.filter((m) => old(m.at)), coming = months.filter((m) => !old(m.at));
  const block = (m: { at: DayNum; list: Job[] }) => (
    <section class="month" key={m.at}><h2>{monthWords(m.at)}{partsFromDay(m.at).year !== y ? ` ${partsFromDay(m.at).year}` : ''}</h2><ul>{m.list.map((j) => <Row j={j} key={j.id} />)}</ul></section>
  );
  return (
    <>
      {turn}
      <AskSoil />
      {next ? <Next j={next} /> : <p class="lead">Nothing left to do this year. Sit down for a minute.</p>}
      <div class="row out">
        <button type="button" onClick={() => printPlan()}><Icon n="print" />Print for the fridge</button>
        <button type="button" onClick={() => {
          const blob = new Blob([toIcs(all, garden.value.name, y)], { type: 'text/calendar' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `garden-${y}.ics`;
          a.click();
          say(`Saved garden-${y}.ics to your downloads. Open it, and your calendar offers to add all ${all.filter((j) => !j.done && !j.idea).length} jobs, each with its steps.`, 'good');
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }}><Icon n="calendar" />Put in my calendar</button>
      </div>
      {rot.map((r) => <p class="why" key={r.bedId + r.family}><Icon n="turn" size={20} />{r.text}</p>)}
      {coming.map(block)}
      {gone.length > 0 && <details class="gone"><summary>Earlier this year</summary>{gone.map(block)}</details>}
      {back}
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
  const alive = (id: string) => (s.byBed.get(id) ?? []).some((p) => at + 6 >= p.life.in && (p.life.out === null || at < p.life.out));
  const fine = beds.filter((b) => b.gallons <= 0.05 && alive(b.bedId));
  const growing = beds.some((b) => alive(b.bedId));
  const total = need.reduce((t, b) => t + b.gallons, 0);
  const dry = waterBeds(s, at, Array.from({ length: 7 }, (_, i) => ({ ...(w?.find((o) => o.day === at + i) ?? normalDay(s, at + i)), rainIn: 0 }))).reduce((t, b) => t + b.gallons, 0);
  const hot = Array.from({ length: 7 }, (_, i) => (w?.find((o) => o.day === at + i) ?? normalDay(s, at + i)).maxF);
  const pots = [...s.beds.values()].some((b) => !b.open && b.w * b.l < 900 && alive(b.id));
  const most = Math.max(1, ...week.map((d) => d.gallons));
  const rain = w?.filter((o) => o.day >= at && o.day < at + 7).reduce((t, o) => t + o.rainIn, 0);
  return (
    <>
      <h1>{total < 0.3 ? 'No watering needed this week' : total < 1.5 ? 'Just a splash of water this week' : `About ${Math.round(total)} gallons this week`}</h1>
      {total >= 1.5 && (
        <div class="week" role="img" aria-label={week.map((d) => `${dayShort(d.day)}: ${Math.round(d.gallons)} gallons`).join(', ')}>
          {week.map((d) => <div key={d.day}><span>{d.gallons >= 0.5 ? Math.round(d.gallons) : ''}</span><i style={{ height: `${(d.gallons / most) * 74 + (d.gallons > 0 ? 4 : 0)}px` }} /><small>{DAYS[weekday(d.day)]}</small></div>)}
        </div>
      )}
      <p class="lead">{!growing ? `Nothing is in the ground around ${dayWords(at)}.` : live ? (rain !== undefined ? (rain < 0.05 ? (total < 0.3 ? 'The soil is still damp enough, even with no rain in the forecast.' : 'No rain in the forecast for the next 7 days.') : `The forecast has ${rain.toFixed(1)} inches of rain in the next 7 days, and that is already taken off.`) : 'Worked out from a usual week here. The live forecast did not load.') : `A usual week around ${dayWords(at)}. Slide along the ruler at the bottom of the screen for any other week.`}</p>
      {growing && dry > Math.max(total * 1.12, total + 1.5) && <p class="lead">If it does not rain at all, plan on about {Math.round(dry)} gallons.</p>}
      {pots && Math.max(...hot) >= 80 && <p class="lead">Put a finger in the pots every morning when it is hot. Dry to the first knuckle means water now, whatever it says here.</p>}
      <ul class="lines">{need.map((b) => <li key={b.bedId}><button type="button" onClick={() => { picked.value = { kind: 'bed', id: b.bedId }; }}><b>{b.name}</b><em>{b.gallons < 3 ? `${Math.round(b.gallons * 10) / 10}` : Math.round(b.gallons)} gal</em><span>{cap(b.howOften)}. {b.why}</span></button></li>)}
        {fine.map((b) => <li key={b.bedId}><button type="button" onClick={() => { picked.value = { kind: 'bed', id: b.bedId }; }}><b>{b.name}</b><em>none</em><span>{b.why}</span></button></li>)}</ul>
    </>
  );
}
/** A picture for what is not a plant. */
const goods = (id: string) => (id === 'trays' ? 'cell-tray' : id === 'seedmix' ? 'seed-tray' : id.startsWith('soil') ? 'trowel' : id === 'compost' || id === 'straw' ? 'trug' : id === 'potfood' ? 'watering-can' : id === 'fertilizer' ? 'paper-bag' : id.includes('cover') ? 'row-cover' : id.includes('cage') ? 'tomato-cage' : /stake|trellis|twine|net/.test(id) ? 'twine' : 'gloves');
const Thing = ({ name }: { name: string }) => <img class="fig" src={`${import.meta.env.BASE_URL}art/things/${name}.webp`} alt="" draggable={false} loading="lazy" decoding="async" />;
function Shopping() {
  const s = settled.value;
  const list = shoppingList(s);
  const boxes = garden.value.beds.filter((b) => !(b.open && b.material === 'mound'));
  const groups = [...new Set(list.lines.map((l) => l.group))] as ShopGroup[];
  const done = garden.value.done;
  const left = list.lines.filter((l) => done[`buy:${l.id}`] === undefined);
  const asking = soilOpen() && left.some((l) => l.group === 'soil');
  const cost = left.filter((l) => !asking || l.group !== 'soil').reduce((t, l) => t + (l.cost ?? 0), 0);
  const where = (ids: string[]) => { const n = ids.map((id) => s.beds.get(id)?.name).filter(Boolean); return n.length === 0 || n.length === s.beds.size || n.length > 3 ? '' : ` For ${listWords(n as string[])}.`; };
  const tickIt = (id: string) => { const d = { ...done }; const k = `buy:${id}`; if (d[k]) delete d[k]; else d[k] = toIso(today.value); change('ticking the shopping', { ...garden.value, done: d }); };
  if (!list.lines.length && !boxes.length) return <p class="lead">Nothing to buy yet. Plan a bed or plant something and the list writes itself.</p>;
  return (
    <>
      <h1>{left.length === 0 ? 'You have everything' : left.length === list.lines.length ? `About ${money(cost)} in all` : `About ${money(cost)} still to buy`}{asking && ', plus any soil'}</h1>
      <p class="lead">{list.prices} Tick off what you already have.</p>
      <AskSoil />
      {boxes.length > 0 && !soilOpen() && <label class="tick"><input type="checkbox" checked={boxes.every((b) => b.full)} onChange={(e) => { const full = e.currentTarget.checked; change(full ? 'marking every bed as full' : 'marking every bed as empty', { ...garden.value, beds: garden.value.beds.map((b) => { const { full: _, ...rest } = b; return full ? { ...rest, full } : rest; }) }); }} />My {boxes.every((b) => !b.open) ? 'pots' : boxes.some((b) => !b.open) ? 'beds and pots' : 'beds'} are already full of soil</label>}
      {boxes.length > 0 && <p class="small">The {boxes.every((b) => !b.open) ? 'pots' : 'beds and pots'} themselves are not in this total.</p>}
      {groups.map((g) => (
        <section class="month" key={g}><h2>{SHOP_GROUP_NAMES[g]}</h2>{g === 'seeds' && <p class="small">Save leftover seed for next year, somewhere cool and dry.</p>}
          <ul>{list.lines.filter((l) => l.group === g).map((l) => {
            const on = done[`buy:${l.id}`] !== undefined;
            return <li class={`job${on ? ' done' : ''}`} key={l.id}>
              <div class="job-main"><span class="job-fig">{g === 'seeds' || g === 'plants' || g === 'sets' ? <Fig id={l.id.split(':')[1]!} /> : <Thing name={goods(l.id)} />}</span><b>{cap(l.what)}<em>{l.cost !== null ? money(l.cost) : ''}</em></b><span>{l.many} {l.unit}.{l.group === 'seeds' || l.group === 'plants' || l.group === 'sets' ? where(l.beds) : ''}{l.note && <> <Plain text={l.note} /></>}</span></div>
              <button type="button" class="box" role="checkbox" aria-checked={on} aria-label={`${l.what}: have it`} onClick={() => tickIt(l.id)}>{on && <Icon n="check" size={20} />}</button></li>;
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
/** One line to write down a picking. Crops being picked about now come first. */
function WriteDown({ foods }: { foods: { plantId: string; name: string; unit: string; start: number; end: number }[] }) {
  const s = settled.value, t = today.value;
  const now = (f: { start: number; end: number }) => t >= f.start - 14 && t <= f.end + 21;
  const list = [...foods].sort((a, b) => Number(now(b)) - Number(now(a)));
  const [id, setId] = useState(''), [text, setText] = useState(''), [unit, setUnit] = useState<LogUnit | ''>(''), [bed, setBed] = useState(''), [bad, setBad] = useState(false);
  const f = list.find((x) => x.plantId === id) ?? list[0]!;
  const u: LogUnit = unit || (f.unit === 'lb' ? 'lb' : 'count');
  const beds = [...new Set([...s.planted.values()].filter((p) => p.crop.id === f.plantId).map((p) => p.bed.id))];
  const at = beds.length === 1 ? beds[0] : beds.includes(bed) ? bed : undefined;
  return (
    <form class="write-down" onSubmit={(e) => {
      e.preventDefault();
      const on = Math.max(dayFromParts(garden.value.year, 1, 1), Math.min(dayFromParts(garden.value.year, 12, 31), t));
      const one = entryOf(newId('k'), f.plantId, text, u, toIso(on), at);
      if (!one) { setBad(true); return; }
      change('writing down a picking', { ...garden.value, picked: [...garden.value.picked, one] });
      say(`${totalWords(f.plantId, { oz: one.oz ?? 0, count: one.count ?? 0 })}${one.count ? '' : ` of ${plural(f.name)}`} written down.`, 'good', { label: 'Undo', run: undo });
      setText(''); setBad(false);
    }}>
      <h2>Picked something?</h2>
      <label><span>What</span><select value={f.plantId} onChange={(e) => { setId(e.currentTarget.value); setUnit(''); setBed(''); }}>{list.map((x) => <option key={x.plantId} value={x.plantId}>{x.name}</option>)}</select></label>
      {beds.length > 1 && <label><span>From</span><select value={at ?? ''} onChange={(e) => setBed(e.currentTarget.value)}><option value="">Any bed</option>{beds.map((b) => <option key={b} value={b}>{s.beds.get(b)!.name}</option>)}</select></label>}
      <div class="write-amount">
        <input inputMode="decimal" autoComplete="off" aria-label="How much" aria-invalid={bad} placeholder="How much" value={text} onInput={(e) => { setText(e.currentTarget.value); setBad(false); }} />
        <select aria-label="Measured in" value={u} onChange={(e) => setUnit(e.currentTarget.value as LogUnit)}><option value="lb">pounds</option><option value="oz">ounces</option><option value="count">of them</option></select>
        <button type="submit" class="do">Write it down</button>
      </div>
      {bad && <p class="why no" role="alert"><Icon n="no" size={20} />Type a number, like 2 or 1.5.</p>}
    </form>
  );
}
/** Every picking, newest first, to check or take back. */
function Written() {
  const g = garden.value;
  if (!g.picked.length) return null;
  return (
    <details class="gone"><summary>{g.picked.length === 1 ? 'The picking you wrote down' : `The ${g.picked.length} pickings you wrote down`}</summary>
      <ul class="lines">{[...g.picked].reverse().sort((a, b) => b.on.localeCompare(a.on)).slice(0, 200).map((e) => (
        <li key={e.id}><div><b>{cap(crop(e.plantId)?.plant.name ?? e.plantId)}</b><em>{totalWords(e.plantId, { oz: e.oz ?? 0, count: e.count ?? 0 })}</em>
          <span>{dayWords(toDay(e.on))}{e.bedId && g.beds.some((b) => b.id === e.bedId) ? `, ${g.beds.find((b) => b.id === e.bedId)!.name}` : ''}. <button type="button" class="plain-link" onClick={() => change('taking back a picking', { ...g, picked: g.picked.filter((x) => x.id !== e.id) })}>Take it off the list</button></span></div></li>
      ))}</ul>
    </details>
  );
}
function Harvest() {
  const s = settled.value;
  const h = harvestOf(s);
  const people = peopleMeals(s);
  const empty = gaps(s).slice(0, 4);
  const byId = new Map(people.map((p) => [p.plantId, p]));
  const food = h.crops.filter((c) => c.food);
  const got = totals(garden.value), season = food.length > 0 && (garden.value.picked.length > 0 || today.value >= Math.min(...food.map((c) => c.start)) - 14);
  if (!food.length) return <p class="lead">Plant something to eat and this page tells you how much to expect, and when.</p>;
  return (
    <>
      <h1>Around {Math.round(h.pounds)} pounds of food</h1>
      <p class="lead">A fair year, with the sun each plant really gets in your garden. Weather, bugs and rabbits will have their say.</p>
      {season && <WriteDown foods={food} />}
      <ul class="lines">{food.map((c) => { const p = byId.get(c.plantId); return (
        <li key={c.plantId} class={p?.enough ?? ''}><div><i class="line-fig"><Fig id={c.plantId} /></i><b>{c.name}</b><em>{amountWords(c.plantId, c.amount, c.unit)}</em><span>{dayShort(c.start)} to {dayShort(c.end)}{p ? `. ${eatWords(p)}` : ''}{got.has(c.plantId) && <b class="got">{totalWords(c.plantId, got.get(c.plantId)!)} picked so far</b>}</span></div></li>
      ); })}</ul>
      <Written />
      <label class="people">People eating from this garden
        <input type="number" min={1} max={30} value={garden.value.people} onChange={(e) => change('changing how many people', { ...garden.value, people: Math.max(1, Math.min(30, Math.round(+e.currentTarget.value) || 1)) })} />
      </label>
      {empty.length > 0 && <h2 class="shelf-head">Empty soil you could use</h2>}
      {empty.map((g) => (
        <section class="gap" key={`${g.bedId}${g.from}`}>
          <p><b>{g.bed}</b>: {Math.round(g.area) === 1 ? '1 square foot sits' : `${Math.round(g.area)} square feet sit`} empty from {dayWords(g.from)} to {dayWords(g.to)}.</p>
          <div class="row">{g.ideas.map((i) => {
            const c = crop(i.plantId)!;
            return <button type="button" key={i.plantId} onClick={() => {
              const bed = s.beds.get(g.bedId)!;
              const p = { ...trial(c, bed, i.x, i.y, s.garden), method: i.method, anchor: { kind: 'pinned' as const, bedIn: toIso(i.plantOn) } };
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
      <div class="parts" role="tablist" aria-label="My year">{PARTS.map((x) => <button type="button" role="tab" aria-selected={x.id === p} key={x.id} onClick={() => { part.value = x.id; if (sheet.value === 'low') sheet.value = 'mid'; }}>{x.label}</button>)}</div>
      <div class="scroll" key={p}>{p === 'jobs' ? <Jobs /> : p === 'water' ? <Water /> : p === 'shopping' ? <Shopping /> : <Harvest />}</div>
    </div>
  );
}
