// What is selected, in plain words: a bed and its exact size, a plant and how it is doing there, or
// a bare spot of soil and what would like to grow in it.
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { dayFromParts, isIsoDate, partsFromDay, toDay, toIso } from '../domain/dates';
import { presetById } from '../garden/catalog';
import { newPlanting } from '../garden/home';
import { newId, type Bed, type Material, type Planting } from '../garden/model';
import { soilCubicFeet, soilDepth, soilGallons, toGarden } from '../garden/shapes';
import { castersOn, patchGrid, planted, raysOn, type Planted } from '../garden/site';
import { crop } from '../science/body';
import { judge, nearestGood, poor, standAt } from '../science/fit';
import { linksOf } from '../science/friends';
import { flowerDays } from '../science/growth';
import { startAdvice } from '../science/plan';
import { outWords, resized } from '../science/resize';
import { lateStart, timed, waitsForFall } from '../science/timing';
import { sunHoursAt } from '../science/shade';
import { fillBed, plantsFor, RECIPES, type Idea } from '../science/suggest';
import { isWalnut } from '../science/trees';
import { cap, dayShort, heightWords, hoursWords, plural, verbFor } from '../science/words';
import { byKey, Choice, Fig, Icon, Inches, money, Plain } from './parts';
import { change, day, garden, picked, removeThing, say, selectedBed, selectedPlanted, selectedProp, selectedVerdict, settled, showDay, highSummer, site, step, today, undo, wantsLights, withBed, withPlanting, withProp } from './store';
import type { Stage } from './stage';

const MATERIAL_NAMES: Record<Material, string> = { cedar: 'Cedar', weathered: 'Weathered wood', painted: 'Painted white', galvanized: 'Galvanized', corrugated: 'Corrugated', block: 'Block', brick: 'Brick', stone: 'Stone', terracotta: 'Terracotta', glazed: 'Blue glaze', plastic: 'Plastic', bucket: 'Plastic', fabric: 'Fabric', barrel: 'Oak', mound: 'Soil' };

const planks = (a: string, b: string) => `repeating-linear-gradient(0deg, ${a} 0 11px, ${b} 11px 12.5px)`;
const ribs = (a: string, b: string) => `repeating-linear-gradient(90deg, ${a} 0 4px, ${b} 4px 8px)`;
const courses = (a: string, b: string) => `linear-gradient(90deg, transparent 48%, ${b} 48% 53%, transparent 53%) 0 0 / 20px 12px, repeating-linear-gradient(0deg, ${a} 0 10.5px, ${b} 10.5px 12px)`;
/** What each finish looks like, near enough to choose by. */
const FINISH: Record<Material, string> = {
  cedar: planks('#c58a55', '#8f5f38'), weathered: planks('#a39a8c', '#766e62'), painted: planks('#f3f2ec', '#c9c9c2'), galvanized: 'linear-gradient(115deg, #c3ccd0, #98a4a9 45%, #c9d1d4)', corrugated: ribs('#b9c3c7', '#8d999e'),
  block: courses('#b3b2ab', '#8c8b85'), brick: courses('#a9573f', '#d3bfae'), stone: 'radial-gradient(circle at 30% 35%, #aaa79d 0 34%, transparent 36%), radial-gradient(circle at 75% 70%, #9a978d 0 30%, transparent 32%), #7e7b72',
  terracotta: 'linear-gradient(100deg, #b9613f, #d98a63 40%, #b9613f)', glazed: 'linear-gradient(100deg, #1f4f7d, #5e9ac4 38%, #1f4f7d)', plastic: 'linear-gradient(100deg, #3c4441, #69726e 40%, #3c4441)', bucket: 'linear-gradient(100deg, #d9dcd9, #ffffff 40%, #d9dcd9)', fabric: 'repeating-linear-gradient(45deg, #2f3533 0 2px, #444b48 2px 4px)', barrel: 'repeating-linear-gradient(90deg, #8a5a35 0 9px, #5f3c22 9px 10.5px)', mound: '#4b3526',
};

function Card({ title, children, onClose }: { title: ComponentChildren; children: ComponentChildren; onClose?: () => void }) {
  const el = useRef<HTMLElement>(null);
  useEffect(() => { if (byKey()) el.current?.focus(); }, []);
  // A press can bring up a warning above the button. Keep the button where the finger is, or the next
  // press lands on whatever slid in under it.
  const body = useRef<HTMLDivElement>(null);
  const pressed = useRef<{ el: Element; top: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const p = pressed.current, b = body.current;
    if (!p || !b || !p.el.isConnected || Date.now() - p.at > 4000) return;
    const off = p.el.getBoundingClientRect().top - p.top;
    if (Math.abs(off) > 1) b.scrollTop += off;
  });
  return (
    <aside class="tag" ref={el} tabIndex={-1} data-panel aria-label="What you picked">
      <header>{title}<button type="button" class="round" aria-label="Close" onClick={onClose ?? (() => { picked.value = null; })}><Icon n="close" /></button></header>
      <div class="tag-body" ref={body} onPointerDownCapture={(e) => { const b = (e.target as Element).closest('button, input, label'); pressed.current = b && { el: b, top: b.getBoundingClientRect().top, at: Date.now() }; }}>{children}</div>
    </aside>
  );
}
function NameBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  return <input class="name-box" aria-label={label} value={t} maxLength={40} onInput={(e) => setT(e.currentTarget.value)} onBlur={() => { const v = t.trim() || value; setT(v); if (v !== value) onChange(v); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

/** Average midsummer sun on the soil of a bed. */
function bedSun(b: Bed): number {
  const s = settled.value;
  const d = dayFromParts(s.garden.year, 6, 25);
  const rays = raysOn(s.garden, d), casters = castersOn({ ...s, planted: new Map() }, d);
  let sum = 0, n = 0;
  for (const fx of [-0.35, 0, 0.35]) for (const fy of [-0.3, 0.3]) { const [x, y] = toGarden(b, fx * b.w, fy * b.l); sum += sunHoursAt(x, y, soilDepth(b) + 1, rays, casters); n++; }
  return sum / n;
}
/** The walking space round a bed, when it is tight enough to regret. */
function pathNote(b: Bed): string | null {
  let best = Infinity, who = '';
  for (const o of garden.value.beds) {
    if (o.id === b.id || Math.max(o.w, o.l) <= 36 || o.rot % 90 || b.rot % 90) continue;
    const h = (t: Bed) => (Math.round(t.rot / 90) % 2 ? [t.l / 2, t.w / 2] : [t.w / 2, t.l / 2]) as [number, number];
    const [aw, al] = h(b), [bw, bl] = h(o);
    const dx = Math.abs(b.x - o.x) - aw - bw, dy = Math.abs(b.y - o.y) - al - bl;
    const d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
    if (d < best && (dx <= 0 || dy <= 0)) { best = d; who = o.name; }
  }
  if (best < 0) return `This overlaps ${who}.`;
  if (best < 17 && Math.max(b.w, b.l) > 36) return `Only ${Math.round(best)} inches between this and ${who}. You want 18 to kneel, and 30 or more for a wheelbarrow.`;
  return null;
}

/** One change, however it was made. Says so when something no longer fits. */
export function resizeBed(next: Bed): void {
  const r = resized(garden.value, next);
  change(`resizing ${next.name}`, r.garden, `size:${next.id}`);
  if (r.out.length) say(outWords(r.out), 'no', { label: 'Undo', run: undo });
}

function BedCard({ b, stage }: { b: Bed; stage: Stage }) {
  const preset = presetById(b.preset);
  const put = (n: Partial<Bed>, what = 'changing') => change(`${what} ${b.name}`, withBed(garden.value, { ...b, ...n }));
  const ft = soilCubicFeet(b);
  const sun = bedSun(b);
  const inIt = settled.value.byBed.get(b.id) ?? [];
  const round = b.shape === 'round';
  const path = pathNote(b);
  const byKind = new Map<string, Planted[]>();
  for (const p of inIt) byKind.set(p.crop.id, [...(byKind.get(p.crop.id) ?? []), p]);
  const kinds = [...byKind];
  const sizeTo = (n: Partial<Bed>) => resizeBed({ ...b, ...n });
  return (
    <Card title={<NameBox label="Name of this bed" value={b.name} onChange={(name) => put({ name }, 'renaming')} />}>
      <div class="sizes-grid">
        {path && <p class="why no"><Icon n="no" size={20} />{path}</p>}
        <Inches label={round ? 'Across' : 'Long'} value={b.w} min={6} max={600} onChange={(v) => sizeTo(round ? { w: v, l: v } : { w: v })} />
        {!round && <Inches label="Wide" value={b.l} min={6} max={600} onChange={(v) => sizeTo({ l: v })} />}
        <Inches label="Tall" value={b.h} min={1} max={60} onChange={(v) => sizeTo({ h: v })} />
        {b.arm !== undefined && <Inches label={b.shape === 'keyhole' ? 'Notch' : 'Arm'} value={b.arm} min={8} max={Math.min(b.w, b.l) * 0.6} onChange={(v) => sizeTo({ arm: v })} />}
      </div>
      <div class="row three">
        {!round && <button type="button" onClick={() => put({ rot: ((Math.round(b.rot / 90) * 90 + 90) % 360) as number }, 'turning')}><Icon n="turn" />Turn</button>}
        <button type="button" onClick={() => {
          const id = newId('b');
          const n: Bed = { ...b, id, name: nextName(b.name), x: b.x + (Math.round(b.rot / 90) % 2 ? b.l : b.w) + 24 };
          change(`copying ${b.name}`, withBed(garden.value, n));
          picked.value = { kind: 'bed', id };
        }}><Icon n="copy" />Copy</button>
        <button type="button" onClick={() => removeThing({ kind: 'bed', id: b.id })}><Icon n="trash" />Remove</button>
      </div>
      {!inIt.length && <Fill b={b} stage={stage} open />}
      {inIt.length > 0 && <h3>Growing here</h3>}
      {inIt.length > 0 && <div class="shelf small-shelf">{kinds.map(([id, list]) => {
        const n = list.reduce((s, p) => s + p.at.length, 0), c = list[0]!.crop;
        return <button type="button" class="plantling" key={id} onClick={() => { picked.value = { kind: 'plant', id: list[0]!.planting.id }; }}><span class="stand"><Fig id={id} size={92} /></span><span class="board" /><span class="plant-name">{n > 1 ? `${n} ${plural(c.plant.name)}` : c.plant.name}</span></button>;
      })}</div>}
      <p class="fact">Gets {hoursWords(sun)} of sun in June. Holds {ft < 2 ? `${Math.round(soilGallons(b) * 10) / 10} gallons` : `${Math.round(ft)} cubic feet`} of soil{b.full || ft < 2 || (b.open && b.material === 'mound') ? '' : `, which is ${Math.ceil(ft / 1.5)} of the big bags`}.</p>
      {preset.materials && preset.materials.length > 1 && (
        <div class="finish" role="radiogroup" aria-label="Made of">
          {preset.materials.map((m) => <button type="button" role="radio" aria-checked={b.material === m} key={m} onClick={() => put({ material: m })}><i style={{ background: FINISH[m] }} /><span>{MATERIAL_NAMES[m]}</span></button>)}
        </div>
      )}
      {inIt.length > 0 && <Fill b={b} stage={stage} />}
      <details class="fill">
        <summary>More about this one</summary>
        <div class="more-in">
          {!(b.open && b.material === 'mound') && <label class="tick"><input type="checkbox" checked={b.full ?? false} onChange={(e) => put({ full: e.currentTarget.checked || undefined } as Partial<Bed>, e.currentTarget.checked ? 'marking as full' : 'marking as empty')} />It already has its soil</label>}
          {!round && <label class="degrees">Turned <input type="number" min={0} max={359} step={5} value={Math.round(((b.rot % 360) + 360) % 360)} onChange={(e) => { const d = Math.round(+e.currentTarget.value); if (Number.isFinite(d)) put({ rot: ((d % 360) + 360) % 360 }, 'turning'); }} /> degrees</label>}
          <p class="small">Drag it across the grass to move it.<span class="keys"> Arrow keys move it an inch{round ? '' : ', and R turns it'}.</span></p>
        </div>
      </details>
    </Card>
  );
}
function nextName(n: string): string {
  const m = /^(.*?)\s*(\d+)$/.exec(n);
  const used = new Set(garden.value.beds.map((b) => b.name));
  const stem = m ? m[1]! : n;
  for (let i = m ? +m[2]! + 1 : 2; ; i++) if (!used.has(`${stem} ${i}`)) return `${stem} ${i}`;
}

/** Three plants that say what a wish list is about. */
const FACES: Record<string, string[]> = { first: ['zucchini', 'tomato', 'marigold'], salsa: ['cilantro', 'tomato', 'pepper'], salad: ['lettuce', 'cucumber', 'radish'], soup: ['carrot', 'potato', 'kale'], kids: ['strawberry', 'sunflower', 'pea'], bees: ['borage', 'zinnia', 'echinacea'] };
function Fill({ b, stage, open = false }: { b: Bed; stage: Stage; open?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const go = (id: string, wants: [string, number][]) => {
    setBusy(id);
    setTimeout(() => {
      const turns: [string, string][] = [];
      const add = fillBed(garden.value, b.id, wants, 30, turns);
      setBusy(null);
      if (!add.length) { say('There is no room left in this one.', 'no'); return; }
      change(`filling ${b.name}`, { ...garden.value, plantings: [...garden.value.plantings, ...add] });
      step.value = 'plants';
      picked.value = null;
      showDay(highSummer.value, 1500);
      stage.lookAtBed(b.id);
      const names = [...new Set(add.map((p) => p.plantId))].length;
      const turn = turns.find(([, b]) => add.some((p) => p.plantId === b)), [was, next] = (turn ?? []).map((id) => crop(id)!.plant.name);
      const then = was && next ? ` ${cap(plural(next))} ${verbFor(next, 'goes', 'go')} in when the ${plural(was)} ${verbFor(was, 'comes', 'come')} out.` : '';
      say(`Planted ${names} ${names === 1 ? 'kind' : 'kinds'} of plant in ${b.name}.${then} Move or swap anything you like.`, 'good', { label: 'Undo', run: undo });
    }, 40);
  };
  const tiles = (
    <div class="moods">
      {RECIPES.map((r) => (
        <button type="button" key={r.id} disabled={busy !== null} aria-busy={busy === r.id} onClick={() => go(r.id, r.wants)}>
          <span class="mood-figs">{(FACES[r.id] ?? r.wants.slice(0, 3).map((w) => w[0])).map((id) => <Fig key={id} id={id} size={100} />)}</span><span class="board" />
          <b>{r.name}</b><small>{r.plain}</small>
        </button>
      ))}
    </div>
  );
  if (open) return (
    <section class="mood-first">
      <h3>What are you in the mood for?</h3>
      <p class="small">Pick one and it is planted for you: tall things to the north, nothing crowded, nothing in the dark. Or <button type="button" class="plain-link" onClick={() => { step.value = 'plants'; picked.value = null; }}>choose the plants yourself</button>.</p>
      {tiles}
    </section>
  );
  return (
    <details class="fill">
      <summary>Fill the empty soil for me</summary>
      {tiles}
    </details>
  );
}

function Spot({ b, x, y, stage }: { b: Bed; x: number; y: number; stage: Stage }) {
  const s = settled.value;
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    setIdeas([]);
    setBusy(true);
    const run = plantsFor(s, b.id, x, y);
    const got: Idea[] = [];
    let t = 0;
    const go = () => {
      const t0 = performance.now();
      for (;;) {
        const r = run.next();
        if (r.done) { setBusy(false); break; }
        if (r.value) got.push(r.value);
        if (performance.now() - t0 > 12) { t = requestAnimationFrame(go); break; }
      }
      got.sort((p, q) => q.rank - p.rank);
      setIdeas([...got]);
    };
    t = requestAnimationFrame(go);
    return () => cancelAnimationFrame(t);
  }, [s, b.id, x, y]);
  const [gx, gy] = toGarden(b, x, y);
  const at = (m: number, d: number) => { const dd = dayFromParts(s.garden.year, m, d); return sunHoursAt(gx, gy, soilDepth(b) + 3, raysOn(s.garden, dd), castersOn(s, dd)); };
  const spring = at(4, 25), summer = at(7, 15);
  const food = (i: Idea) => i.crop.plant.category === 'vegetable' || i.crop.plant.category === 'fruit';
  const eat = ideas.filter(food).slice(0, 6), help = ideas.filter((i) => !food(i) && i.verdict.goods.some((g) => g.code === 'friend')).slice(0, 6);
  const why = (i: Idea): string => {
    const g = i.verdict.goods.find((x) => x.code === 'friend');
    const who = g?.who.map((id) => s.planted.get(id)).find((o) => o && o.crop.id !== i.crop.id);
    return who ? `Good with ${plural(who.crop.plant.name)}` : i.verdict.goods.length && !g ? 'Likes the shade' : '';
  };
  const one = (i: Idea) => (
    <button type="button" class="plantling" key={i.crop.id} onClick={() => { stage.plant(i.planting, i.verdict, false); picked.value = { kind: 'plant', id: i.planting.id }; if (day.value < (planted(i.planting, b, s.garden)?.life.in ?? 0) + 30) showDay(highSummer.value); }}>
      <span class="stand"><Fig id={i.crop.id} size={92} /></span><span class="board" /><span class="plant-name">{i.crop.plant.name}</span>
      {why(i) && <span class="plant-note">{why(i)}</span>}
    </button>
  );
  return (
    <Card title={<h2>What would grow here?</h2>}>
      <p class="fact">This spot in {b.name} gets {hoursWords(spring)} of sun in April{Math.abs(spring - summer) < 1 ? ', and the same in July' : ` and ${hoursWords(summer)} in July, once everything has grown in`}.</p>
      {eat.length > 0 && <h3>To eat</h3>}
      {eat.length > 0 && <div class="shelf small-shelf">{eat.map(one)}</div>}
      {help.length > 0 && <h3>To help what is already here</h3>}
      {help.length > 0 && <div class="shelf small-shelf">{help.map(one)}</div>}
      {!busy && !eat.length && !help.length && <p class="lead">It is full here. Nothing else fits without crowding what is already planted.</p>}
      <button type="button" class="plain-link" onClick={() => { picked.value = { kind: 'bed', id: b.id }; }}>Size and name of {b.name}</button>
    </Card>
  );
}

function PlantCard({ p }: { p: Planted }) {
  const v = selectedVerdict.value!;
  const c = p.crop, pl = p.planting;
  const name = c.plant.name;
  const put = (n: Partial<Planting>, what = 'changing') => change(`${what} the ${name.toLowerCase()}`, withPlanting(garden.value, { ...pl, ...n }));
  const ph = p.phases;
  // A flower's best days are when it blooms, the same days the ruler shows.
  const best = ph && (p.crop.plant.category === 'flower' ? flowerDays(p.crop.body, p.life, p.life.in + 60) ?? ph.harvest : ph.harvest);
  const advice = startAdvice(c, p.at.length, wantsLights.value);
  const t0 = today.value;
  const outside = v.blocks.some((b) => b.code === 'outside');
  const waits = waitsForFall(pl, garden.value) ?? lateStart(pl, garden.value);
  // The same crop elsewhere, started another way: most people do them all alike.
  const twins = [...settled.value.planted.values()].filter((o) => o.crop.id === c.id && o.planting.id !== pl.id && !o.planting.actual?.bedIn && !o.planting.actual?.startedIndoors);
  const start = (method: Planting['method']) => {
    put(by(method));
    const others = twins.filter((o) => o.planting.method !== method);
    if (!others.length) return;
    const n = others.reduce((s, o) => s + o.at.length, 0);
    say(`Changed ${p.at.length > 1 ? 'these' : 'this one'}. You have ${n} more ${n === 1 ? c.plant.name.toLowerCase() : plural(name)}.`, 'plain', { label: n === 1 ? 'Do the same for it' : `Do the same for the other ${n}`, run: () => {
      const ids = new Set(others.map((o) => o.planting.id));
      change(`changing the ${plural(name)}`, (g) => ({ ...g, plantings: g.plantings.map((x) => (ids.has(x.id) ? timed({ ...x, method, ...(x.anchor.kind === 'auto' ? { anchor: { ...x.anchor, offsetDays: 0 } } : {}) }, g, true) : x)) }));
    } });
  };
  const inGround = (on: boolean, iso?: string) => {
    const a: NonNullable<Planting['actual']> = { ...pl.actual };
    if (on) a.bedIn = iso ?? toIso(Math.min(t0, ph?.bedIn ?? t0)); else delete a.bedIn;
    const { actual: _, ...rest } = pl;
    change(on ? `marking the ${name.toLowerCase()} as planted` : `clearing the planting day`, withPlanting(garden.value, Object.keys(a).length ? { ...rest, actual: a } : rest));
  };
  // What had this soil first, when one crop follows another.
  const before = (site.value.byBed.get(p.bed.id) ?? []).filter((o) => o !== p && o.life.out !== null && o.life.out <= p.life.in && o.life.out > p.life.in - 90 && Math.abs(o.planting.x - pl.x) < (o.planting.w + pl.w) / 2 && Math.abs(o.planting.y - pl.y) < (o.planting.l + pl.l) / 2).sort((a, b) => b.life.out! - a.life.out!)[0];
  const m = c.plant.methods;
  const ways: { id: Planting['method']; label: string; note: string }[] = [];
  const started = pl.actual?.bedIn !== undefined || pl.actual?.startedIndoors !== undefined;
  const by = (method: Planting['method']): Planting => (method === pl.method ? pl : timed({ ...pl, method, ...(pl.anchor.kind === 'auto' ? { anchor: { ...pl.anchor, offsetDays: 0 } } : {}) }, garden.value, true));
  const inday = (method: Planting['method']) => planted(by(method), p.bed, garden.value)?.phases ?? null;
  /** The first thing to do on this way, and its day; or that its day has gone. */
  const on = (method: Planting['method'], cost: number | null | undefined) => {
    const t = inday(method);
    if (!t) return 'Not in this climate';
    const d = method === 'indoor' && t.indoor ? t.indoor.start : t.bedIn;
    if (!started && d < today.value - 10 && method !== pl.method) return 'Too late this year';
    return `${dayShort(d)}${cost ? `, about ${money(cost)}` : ''}`;
  };
  if (m.transplant) ways.push({ id: 'bought', label: 'Buy young plants', note: on('bought', advice.plantCost) });
  if (m.indoor && m.transplant) ways.push({ id: 'indoor', label: 'Start seed inside', note: on('indoor', advice.seedCost) });
  if (m.direct) ways.push({ id: 'direct', label: 'Sow in the bed', note: on('direct', advice.seedCost) });
  if (m.plant) ways.push({ id: 'plant', label: cap(`plant ${m.plant.what}`), note: on('plant', null) });
  const way = pl.method === 'transplant' ? 'bought' : pl.method;
  /** A patch grows from where it stands, and slides over rather than through the boards. */
  const patchTo = (w: number, l: number) => { const [x, y] = standAt(p.bed, { ...pl, w, l }, pl.x, pl.y); put({ w, l, x, y }, 'resizing'); };
  const grid = patchGrid(pl.w, pl.l, p.spacing);
  const patch = p.spacing < 15 && p.bed.w > 20;
  const links = linksOf(site.value).filter((l) => l.from === pl.id || l.to === pl.id);
  const seen = new Set<string>();
  const friends = links.filter((l) => { const o = site.value.planted.get(l.from === pl.id ? l.to : l.from)!; const k = `${o.crop.id}|${l.job}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <Card title={<h2>{p.at.length > 1 ? `${p.at.length} ${plural(name)}` : name}</h2>}>
      <div class="hero"><span><Fig id={c.id} /></span>
        <div>
          <p>{heightWords(c.body.heightIn)} tall and {heightWords(c.body.spreadIn)} across when grown.{outside || v.blocks.some((b) => b.code === 'shaded') ? ` In ${p.bed.name}.` : ` Gets ${hoursWords(v.sun)} of sun in ${p.bed.name}${v.near && v.near.inches < 40 ? `, ${Math.round(v.near.inches)} inches from the next ${v.near.name}` : ''}.`}{before ? ` Goes in after the ${plural(before.crop.plant.name)}, out around ${dayShort(before.life.out!)}.` : ''}</p>
          <input class="variety" placeholder="Which variety?" aria-label="Variety" value={pl.variety ?? ''} maxLength={50} onChange={(e) => put({ variety: e.currentTarget.value.trim() || undefined } as Partial<Planting>, 'naming')} />
          {(pl.variety || pl.days) && ph && !p.life.perennial && <label class="packet"><span>Days to harvest on the packet</span><input inputMode="numeric" value={pl.days ?? ''} placeholder={String(c.plant.maturity.days)} onChange={(e) => {
            const n = Math.round(Number(e.currentTarget.value)), { days: _, ...rest } = pl;
            if (!e.currentTarget.value.trim()) { if (pl.days) change('the days on the packet', withPlanting(garden.value, rest)); } else if (n >= 15 && n <= 400) put({ days: n }, 'the days on the packet'); else e.currentTarget.value = pl.days ? String(pl.days) : '';
          }} /></label>}
        </div>
      </div>
      <div class="row">
        <button type="button" onClick={() => {
          const s = settled.value;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]] as const) {
            const q = timed(newPlanting(c.id, p.bed.id, pl.x + dx * Math.max(pl.w, p.spacing), pl.y + dy * Math.max(pl.l, p.spacing), pl.w, pl.l, garden.value.year, { method: pl.method, ...(pl.variety ? { variety: pl.variety } : {}) }), garden.value);
            if (!judge(s, q).ok) continue;
            change(`adding another ${name.toLowerCase()}`, withPlanting(garden.value, q));
            picked.value = { kind: 'plant', id: q.id };
            const n = [...site.value.planted.values()].filter((o) => o.crop.id === c.id).reduce((t, o) => t + o.at.length, 0);
            say(`One more beside it. That makes ${n} ${plural(name)} in your garden.`, 'good');
            return;
          }
          const hit = nearestGood(s, timed(newPlanting(c.id, p.bed.id, pl.x, pl.y, pl.w, pl.l, garden.value.year, { method: pl.method, ...(pl.variety ? { variety: pl.variety } : {}) }), garden.value), 900);
          if (!hit) { say(`There is no room left for another ${name.toLowerCase()}.`, 'no'); return; }
          change(`adding another ${name.toLowerCase()}`, withPlanting(garden.value, hit.planting));
          picked.value = { kind: 'plant', id: hit.planting.id };
          const there = settled.value.beds.get(hit.planting.bedId), but = poor(hit.verdict);
          say(`There was no room right beside it, so this one went ${hit.planting.bedId === p.bed.id ? 'further along the bed' : `in ${there?.name ?? 'another bed'}`}.${but ? ` ${but.text}` : ''}`, 'plain', { label: 'Undo', run: undo });
        }}><Icon n="plus" />Another</button>
        {c.plant.succession && pl.anchor.kind === 'auto' && <button type="button" onClick={() => {
          if (pl.anchor.kind !== 'auto') return;
          const days = c.plant.succession!.everyDays;
          const q: Planting = { ...newPlanting(c.id, p.bed.id, pl.x, pl.y, pl.w, pl.l, garden.value.year, { method: pl.method, ...(pl.variety ? { variety: pl.variety } : {}) }), anchor: { ...pl.anchor, offsetDays: pl.anchor.offsetDays + days } };
          const hit = nearestGood(settled.value, q, 600);
          if (!hit) { say(`There is no room for another ${name.toLowerCase()} patch. It can go in when something else comes out.`, 'no'); return; }
          change(`sowing more ${plural(name)}`, withPlanting(garden.value, hit.planting));
          picked.value = { kind: 'plant', id: hit.planting.id };
          const on = planted(hit.planting, settled.value.beds.get(hit.planting.bedId)!, garden.value)?.life.in;
          say(`Another lot goes in${on ? ` on ${dayShort(on)}` : ''}, so you are not eating it all at once.`, 'good', { label: 'Undo', run: undo });
        }}><Icon n="calendar" />More in {Math.round(c.plant.succession.everyDays / 7)} weeks</button>}
        <button type="button" onClick={() => removeThing({ kind: 'plant', id: pl.id })}><Icon n="trash" />Remove</button>
      </div>
      {v.blocks.map((b) => <p class="why no" key={b.text}><Icon n="no" size={20} />{b.text}</p>)}
      {v.cautions.filter((x) => x.code !== 'foe').map((b) => <p class="why" key={b.text}><Icon n={b.code === 'rotation' ? 'turn' : b.code === 'season' || b.code === 'off-season' ? 'calendar' : 'sun'} size={20} />{b.text}</p>)}
      {waits && <p class="why"><Icon n="calendar" size={20} />{waits}</p>}
      {friends.filter((l) => !l.good).map((l) => <p class="why no" key={l.text}><Icon n="no" size={20} /><span><Plain text={l.text} /></span></p>)}
      {friends.filter((l) => l.good).slice(0, 4).map((l) => <p class="why yes" key={l.text + l.to}><Icon n="heart" size={20} /><span><Plain text={l.text} />{l.evidence === 'traditional' && <small> Garden lore, never proven.</small>}{l.evidence === 'tested' && l.url && <small> <a href={l.url} target="_blank" rel="noopener noreferrer">The study</a></small>}</span></p>)}
      {ways.length > 1 && (
        <>
          <h3>How will you start {p.at.length > 1 ? 'them' : 'it'}?</h3>
          <p class="small"><b>{advice.title}.</b> {wantsLights.value && advice.method === 'indoor' && advice.seedCost !== null && advice.plantCost !== null ? (advice.plantCost > advice.seedCost * 1.5 ? `With your light, about ${money(advice.seedCost)} of seed does the work of ${money(advice.plantCost)} in plants.` : 'With your light they are easy from seed, and you get to choose the variety.') : advice.because}</p>
          <Choice label="How to start" value={way} options={ways} onChange={start} />
          {m.indoor && <label class="tick"><input type="checkbox" checked={wantsLights.value} onChange={(e) => { wantsLights.value = e.currentTarget.checked; }} />I have a grow light or a sunny greenhouse</label>}
        </>
      )}
      {pl.anchor.kind === 'auto' && pl.anchor.window === 'overwinter' && (
        <Choice label="When does it go in" value={String(pl.anchor.season)} options={[garden.value.year, garden.value.year + 1].map((y) => ({ id: String(y), label: `Planted fall ${y - 1}`, note: `Dig in summer ${y}` }))} onChange={(y) => {
          if (pl.anchor.kind !== 'auto') return;
          const { actual: _, ...rest } = pl;
          const q: Planting = { ...rest, anchor: { ...pl.anchor, season: +y } };
          const on = planted(q, p.bed, garden.value)?.life.in;
          // Last fall is behind us, so it is in the ground already: nothing to plant and nothing to buy.
          put(on !== undefined && on < t0 ? { ...q, actual: { bedIn: toIso(on) } } : q);
          if (!(on !== undefined && on < t0) && pl.actual) change('clearing the planting day', withPlanting(garden.value, q));
        }} />
      )}
      {ph && (
        <dl class="dates">
          {ph.indoor && <><dt>Start seed inside</dt><dd>{dayShort(ph.indoor.start)}</dd></>}
          <dt>{pl.method === 'direct' ? 'Sow in the bed' : 'Plant in the bed'}</dt><dd>{dayShort(ph.bedIn)}</dd>
          {best && <><dt>{c.plant.category === 'flower' ? 'In flower' : 'Pick'}</dt><dd>{dayShort(best.start)} to {dayShort(best.end)}{partsFromDay(best.start).year > garden.value.year && `, ${partsFromDay(best.start).year}`}</dd></>}
        </dl>
      )}
      {ph && (pl.actual?.bedIn || ph.bedIn < t0 + 45) && !(p.life.perennial && pl.anchor.kind === 'pinned') && (
        <div class="went-in">
          <label class="tick"><input type="checkbox" checked={pl.actual?.bedIn !== undefined} onChange={(e) => inGround(e.currentTarget.checked)} />{p.at.length > 1 ? 'They are' : 'It is'} already in the ground</label>
          {pl.actual?.bedIn && <label class="small">since <input type="date" value={pl.actual.bedIn} max={toIso(t0)} onChange={(e) => { const d = e.currentTarget.value; if (isIsoDate(d) && toDay(d) <= t0 && toDay(d) > t0 - 420) inGround(true, d); }} /></label>}
        </div>
      )}
      {pl.anchor.kind === 'auto' && !pl.actual?.bedIn && (
        <div class="row">
          <button type="button" onClick={() => pl.anchor.kind === 'auto' && put({ anchor: { ...pl.anchor, offsetDays: pl.anchor.offsetDays - 7 } }, 'moving up')}>A week earlier</button>
          <button type="button" onClick={() => pl.anchor.kind === 'auto' && put({ anchor: { ...pl.anchor, offsetDays: pl.anchor.offsetDays + 7 } }, 'putting back')}>A week later</button>
        </div>
      )}
      {patch && (
        <div class="sizes-grid">
          <Inches label="Length" value={pl.w} min={p.spacing} max={p.bed.w} step={Math.max(1, Math.round(p.spacing))} onChange={(w) => patchTo(w, pl.l)} />
          <Inches label="Width" value={pl.l} min={p.spacing} max={p.bed.l} step={Math.max(1, Math.round(p.spacing))} onChange={(l) => patchTo(pl.w, l)} />
          <p class="small">{p.at.length === 1 ? 'Room for 1 plant' : `${p.at.length} plants, ${Math.round(p.spacing * 2) / 2} inches apart`}{grid.nx > 1 && grid.ny > 1 && grid.nx * grid.ny === p.at.length ? `, in ${grid.ny} rows of ${grid.nx}` : ''}. Make the patch bigger to fit more.</p>
        </div>
      )}
      <details class="sources"><summary>Where these numbers come from</summary>
        <ul>{c.plant.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul>
      </details>
    </Card>
  );
}

export function Inspector({ stage }: { stage: Stage }) {
  const s = picked.value;
  const p = selectedPlanted.value, b = selectedBed.value, o = selectedProp.value;
  if (p) return <PlantCard p={p} key={p.planting.id} />;
  if (b && s?.kind === 'spot') return <Spot b={b} x={s.x} y={s.y} stage={stage} />;
  if (b) return <BedCard b={b} key={b.id} stage={stage} />;
  if (o) {
    const put = (n: Partial<typeof o>) => change(`changing the ${o.name.toLowerCase()}`, withProp(garden.value, { ...o, ...n }), `prop:${o.id}`);
    return (
      <Card title={<NameBox label="What you call it" value={o.name} onChange={(name) => put({ name })} />} key={o.id}>
        <div class="sizes-grid">
          <Inches label={o.what === 'tree' ? 'Across' : 'Long'} value={o.w} min={4} max={1200} step={o.w > 100 ? 12 : 1} onChange={(w) => put(o.what === 'tree' ? { w, l: w } : { w })} />
          {o.what !== 'tree' && o.what !== 'railing' && o.l > 6 && <Inches label="Deep" value={o.l} min={4} max={1200} step={o.l > 100 ? 12 : 1} onChange={(l) => put({ l })} />}
          {o.what !== 'path' && o.what !== 'patio' && <Inches label="Tall" value={o.h} min={4} max={900} step={o.h > 100 ? 12 : 1} onChange={(h) => put({ h })} />}
        </div>
        <p class="small">Drag it to move it.</p>
        {o.h > 30 && <p class="fact">Its shade is counted for every plant near it, at every hour of the season.</p>}
        {o.what === 'tree' && <p class="fact">Its roots count too. They run through the soil out to the tips of the branches and past them, so beds under it get a warning. Pots do not.</p>}
        {o.what === 'tree' && <label class="tick"><input type="checkbox" checked={isWalnut(o)} onChange={(e) => put({ name: e.currentTarget.checked ? 'Black walnut' : 'Tree' })} />It is a black walnut</label>}
        <div class="row three">
          <button type="button" onClick={() => put({ rot: ((Math.round(o.rot / 15) * 15 + (['fence', 'wall', 'patio', 'railing'].includes(o.what) ? 90 : 45)) % 360) })}><Icon n="turn" />Turn</button>
          <button type="button" onClick={() => removeThing({ kind: 'prop', id: o.id })}><Icon n="trash" />Remove</button>
        </div>
      </Card>
    );
  }
  return null;
}
