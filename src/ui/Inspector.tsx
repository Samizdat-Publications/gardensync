// What is selected, in plain words: a bed and its exact size, a plant and how it is doing there, or
// a bare spot of soil and what would like to grow in it.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { dayFromParts } from '../domain/dates';
import { presetById } from '../garden/catalog';
import { newPlanting } from '../garden/home';
import { newId, type Bed, type Material, type Planting } from '../garden/model';
import { soilCubicFeet, soilDepth, soilGallons, toGarden } from '../garden/shapes';
import { castersOn, patchGrid, planted, raysOn, type Planted } from '../garden/site';
import { crop } from '../science/body';
import { judge } from '../science/fit';
import { linksOf } from '../science/friends';
import { startAdvice } from '../science/plan';
import { sunHoursAt } from '../science/shade';
import { fillBed, plantsFor, RECIPES, type Idea } from '../science/suggest';
import { cap, dayShort, heightWords, hoursWords, plural } from '../science/words';
import { Choice, Fig, Icon, Inches, money } from './parts';
import { change, day, garden, picked, removeThing, say, selectedBed, selectedPlanted, selectedProp, selectedVerdict, settled, showDay, highSummer, site, step, undo, wantsLights, withBed, withPlanting, withProp } from './store';
import type { Stage } from './stage';

const MATERIAL_NAMES: Record<Material, string> = { cedar: 'Cedar', weathered: 'Weathered wood', painted: 'Painted white', galvanized: 'Galvanized', corrugated: 'Corrugated', block: 'Block', brick: 'Brick', stone: 'Stone', terracotta: 'Terracotta', glazed: 'Blue glaze', plastic: 'Plastic', bucket: 'Plastic', fabric: 'Fabric', barrel: 'Oak', mound: 'Soil' };

function Card({ title, children, onClose }: { title: ComponentChildren; children: ComponentChildren; onClose?: () => void }) {
  return (
    <aside class="tag" data-panel aria-label="What you picked">
      <header>{title}<button type="button" class="round" aria-label="Close" onClick={onClose ?? (() => { picked.value = null; })}><Icon n="close" /></button></header>
      <div class="tag-body">{children}</div>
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
    if (o.id === b.id || o.rot % 90 || b.rot % 90) continue;
    const h = (t: Bed) => (Math.round(t.rot / 90) % 2 ? [t.l / 2, t.w / 2] : [t.w / 2, t.l / 2]) as [number, number];
    const [aw, al] = h(b), [bw, bl] = h(o);
    const dx = Math.abs(b.x - o.x) - aw - bw, dy = Math.abs(b.y - o.y) - al - bl;
    const d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
    if (d < best && (dx <= 0 || dy <= 0)) { best = d; who = o.name; }
  }
  if (best < 0) return `This overlaps ${who}.`;
  if (best < 17 && b.w * b.l > 900) return `Only ${Math.round(best)} inches between this and ${who}. You want 18 to kneel, and 30 or more for a wheelbarrow.`;
  return null;
}

function BedCard({ b, stage }: { b: Bed; stage: Stage }) {
  const preset = presetById(b.preset);
  const put = (n: Partial<Bed>, what = 'changing') => change(`${what} ${b.name}`, withBed(garden.value, { ...b, ...n }));
  const ft = soilCubicFeet(b);
  const sun = bedSun(b);
  const inIt = settled.value.byBed.get(b.id) ?? [];
  const round = b.shape === 'round';
  const path = pathNote(b);
  const sizeTo = (n: Partial<Bed>) => {
    const next = { ...b, ...n };
    // Plants that would hang over the new edge come back inside.
    const moved = garden.value.plantings.map((p) => (p.bedId === b.id ? { ...p, x: Math.max(-next.w / 2 + 4, Math.min(next.w / 2 - 4, p.x)), y: Math.max(-next.l / 2 + 4, Math.min(next.l / 2 - 4, p.y)) } : p));
    change(`resizing ${b.name}`, withBed({ ...garden.value, plantings: moved.some((p, i) => p.x !== garden.value.plantings[i]!.x || p.y !== garden.value.plantings[i]!.y) ? moved : garden.value.plantings }, next));
  };
  return (
    <Card title={<NameBox label="Name of this bed" value={b.name} onChange={(name) => put({ name }, 'renaming')} />}>
      <div class="sizes-grid">
        <Inches label={round ? 'Across' : 'Long'} value={b.w} min={6} max={600} onChange={(v) => sizeTo(round ? { w: v, l: v } : { w: v })} />
        {!round && <Inches label="Wide" value={b.l} min={6} max={600} onChange={(v) => sizeTo({ l: v })} />}
        <Inches label="Tall" value={b.h} min={1} max={60} onChange={(v) => sizeTo({ h: v })} />
        {b.arm !== undefined && <Inches label={b.shape === 'keyhole' ? 'Notch' : 'Arm'} value={b.arm} min={8} max={Math.min(b.w, b.l) * 0.6} onChange={(v) => sizeTo({ arm: v })} />}
      </div>
      {path && <p class="why no"><Icon n="no" size={20} />{path}</p>}
      <p class="fact">Holds {ft < 2 ? `${Math.round(soilGallons(b) * 10) / 10} gallons` : `${Math.round(ft)} cubic feet, ${Math.ceil(ft / 1.5)} big bags`} of soil. Gets {hoursWords(sun)} of sun in June.</p>
      {preset.materials && (
        <Choice label="Made of" value={b.material} options={preset.materials.map((m) => ({ id: m, label: MATERIAL_NAMES[m] }))} onChange={(material) => put({ material })} />
      )}
      <div class="row">
        {!round && <button type="button" onClick={() => put({ rot: ((Math.round(b.rot / 90) * 90 + 90) % 360) as number }, 'turning')}><Icon n="turn" />Turn</button>}
        <button type="button" onClick={() => {
          const id = newId('b');
          const n: Bed = { ...b, id, name: nextName(b.name), x: b.x + (Math.round(b.rot / 90) % 2 ? b.l : b.w) + 24 };
          change(`copying ${b.name}`, withBed(garden.value, n));
          picked.value = { kind: 'bed', id };
        }}><Icon n="copy" />Copy</button>
        <button type="button" onClick={() => removeThing({ kind: 'bed', id: b.id })}><Icon n="trash" />Remove</button>
      </div>
      <h3>{inIt.length ? 'Growing here' : 'Nothing planted here yet'}</h3>
      {inIt.length > 0 && <ul class="in-it">{inIt.map((p) => <li key={p.planting.id}><button type="button" onClick={() => { picked.value = { kind: 'plant', id: p.planting.id }; }}><span><Fig id={p.crop.id} /></span>{p.at.length > 1 ? `${p.at.length} ${plural(p.crop.plant.name)}` : p.crop.plant.name}</button></li>)}</ul>}
      <Fill b={b} stage={stage} />
    </Card>
  );
}
function nextName(n: string): string {
  const m = /^(.*?)\s*(\d+)$/.exec(n);
  const used = new Set(garden.value.beds.map((b) => b.name));
  const stem = m ? m[1]! : n;
  for (let i = m ? +m[2]! + 1 : 2; ; i++) if (!used.has(`${stem} ${i}`)) return `${stem} ${i}`;
}

function Fill({ b, stage }: { b: Bed; stage: Stage }) {
  const [busy, setBusy] = useState(false);
  return (
    <details class="fill">
      <summary>Plan this one for me</summary>
      <p class="small">Pick what you are in the mood for. It fills the empty soil, tall things to the north, nothing crowded or in the dark.</p>
      <div class="recipes">
        {RECIPES.map((r) => (
          <button type="button" key={r.id} disabled={busy} onClick={() => {
            setBusy(true);
            setTimeout(() => {
              const add = fillBed(garden.value, b.id, r.wants);
              setBusy(false);
              if (!add.length) { say('There is no room left in this one.', 'no'); return; }
              change(`filling ${b.name}`, { ...garden.value, plantings: [...garden.value.plantings, ...add] });
              step.value = 'plants';
              picked.value = null;
              showDay(highSummer.value, 1500);
              stage.lookAtBed(b.id);
              const names = [...new Set(add.map((p) => p.plantId))].length;
              say(`Planted ${names} ${names === 1 ? 'kind' : 'kinds'} of plant in ${b.name}. Move or swap anything you like.`, 'good', { label: 'Undo', run: undo });
            }, 40);
          }}><b>{r.name}</b><small>{r.plain}</small></button>
        ))}
      </div>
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
  const advice = startAdvice(c, p.at.length, wantsLights.value);
  const m = c.plant.methods;
  const ways: { id: Planting['method']; label: string; note: string }[] = [];
  const inday = (method: Planting['method']) => { const t = planted({ ...pl, method }, p.bed, garden.value); return t?.phases ? t.phases : null; };
  if (m.transplant) ways.push({ id: 'bought', label: 'Buy young plants', note: `${inday('bought') ? dayShort(inday('bought')!.bedIn) : ''}${advice.plantCost ? `, about ${money(advice.plantCost)}` : ''}` });
  if (m.indoor && m.transplant) ways.push({ id: 'indoor', label: 'Start seed inside', note: `${inday('indoor')?.indoor ? dayShort(inday('indoor')!.indoor!.start) : ''}${advice.seedCost ? `, about ${money(advice.seedCost)}` : ''}` });
  if (m.direct) ways.push({ id: 'direct', label: 'Sow in the bed', note: `${inday('direct') ? dayShort(inday('direct')!.bedIn) : ''}${advice.seedCost ? `, about ${money(advice.seedCost)}` : ''}` });
  if (m.plant) ways.push({ id: 'plant', label: cap(`plant ${m.plant.what}`), note: inday('plant') ? dayShort(inday('plant')!.bedIn) : '' });
  const way = pl.method === 'transplant' ? 'bought' : pl.method;
  const grid = patchGrid(pl.w, pl.l, p.spacing);
  const patch = p.spacing < 15 && p.bed.w > 20;
  const links = linksOf(site.value).filter((l) => l.from === pl.id || l.to === pl.id);
  const seen = new Set<string>();
  const friends = links.filter((l) => { const o = site.value.planted.get(l.from === pl.id ? l.to : l.from)!; const k = `${o.crop.id}|${l.job}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <Card title={<h2>{p.at.length > 1 ? `${p.at.length} ${plural(name)}` : name}</h2>}>
      <div class="hero"><span><Fig id={c.id} /></span>
        <div>
          <p>{heightWords(c.body.heightIn)} tall and {heightWords(c.body.spreadIn)} across when grown. Gets {hoursWords(v.sun)} of sun in {p.bed.name}.</p>
          <input class="variety" placeholder="Which variety?" aria-label="Variety" value={pl.variety ?? ''} maxLength={50} onChange={(e) => put({ variety: e.currentTarget.value.trim() || undefined } as Partial<Planting>, 'naming')} />
        </div>
      </div>
      {v.blocks.map((b) => <p class="why no" key={b.text}><Icon n="no" size={20} />{b.text}</p>)}
      {v.cautions.filter((x) => x.code !== 'foe').map((b) => <p class="why" key={b.text}><Icon n="sun" size={20} />{b.text}</p>)}
      {friends.filter((l) => !l.good).map((l) => <p class="why no" key={l.text}><Icon n="no" size={20} />{l.text}</p>)}
      {friends.filter((l) => l.good).slice(0, 4).map((l) => <p class="why yes" key={l.text + l.to}><Icon n="heart" size={20} /><span>{l.text}{l.evidence === 'traditional' && <small> Garden lore.</small>}</span></p>)}
      {ways.length > 1 && (
        <>
          <h3>How will you start {p.at.length > 1 ? 'them' : 'it'}?</h3>
          <p class="small"><b>{advice.title}.</b> {advice.because}</p>
          <Choice label="How to start" value={way} options={ways} onChange={(method) => put({ method })} />
          {m.indoor && <label class="tick"><input type="checkbox" checked={wantsLights.value} onChange={(e) => { wantsLights.value = e.currentTarget.checked; }} />I have a grow light or a sunny greenhouse</label>}
        </>
      )}
      {pl.anchor.kind === 'auto' && pl.anchor.window === 'overwinter' && (
        <Choice label="When does it go in" value={String(pl.anchor.season)} options={[garden.value.year, garden.value.year + 1].map((y) => ({ id: String(y), label: `Planted fall ${y - 1}`, note: `Dig in summer ${y}` }))} onChange={(y) => pl.anchor.kind === 'auto' && put({ anchor: { ...pl.anchor, season: +y } })} />
      )}
      {ph && (
        <dl class="dates">
          {ph.indoor && <><dt>Start seed inside</dt><dd>{dayShort(ph.indoor.start)}</dd></>}
          <dt>{pl.method === 'direct' ? 'Sow in the bed' : 'Plant in the bed'}</dt><dd>{dayShort(ph.bedIn)}</dd>
          {ph.harvest && <><dt>{c.plant.category === 'flower' ? 'In flower' : 'Pick'}</dt><dd>{dayShort(ph.harvest.start)} to {dayShort(ph.harvest.end)}</dd></>}
        </dl>
      )}
      {pl.anchor.kind === 'auto' && (
        <div class="row">
          <button type="button" onClick={() => pl.anchor.kind === 'auto' && put({ anchor: { ...pl.anchor, offsetDays: pl.anchor.offsetDays - 7 } }, 'moving up')}>A week earlier</button>
          <button type="button" onClick={() => pl.anchor.kind === 'auto' && put({ anchor: { ...pl.anchor, offsetDays: pl.anchor.offsetDays + 7 } }, 'putting back')}>A week later</button>
        </div>
      )}
      {patch && (
        <div class="sizes-grid">
          <Inches label="Patch long" value={pl.w} min={p.spacing} max={p.bed.w} step={Math.max(1, Math.round(p.spacing))} onChange={(w) => put({ w }, 'resizing')} />
          <Inches label="Patch wide" value={pl.l} min={p.spacing} max={p.bed.l} step={Math.max(1, Math.round(p.spacing))} onChange={(l) => put({ l }, 'resizing')} />
          <p class="small">{grid.nx} by {grid.ny}, {Math.round(p.spacing * 2) / 2} inches apart</p>
        </div>
      )}
      <div class="row">
        <button type="button" onClick={() => {
          const s = settled.value;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]] as const) {
            const q = newPlanting(c.id, p.bed.id, pl.x + dx * Math.max(pl.w, p.spacing), pl.y + dy * Math.max(pl.l, p.spacing), pl.w, pl.l, garden.value.year, { method: pl.method, ...(pl.variety ? { variety: pl.variety } : {}) });
            if (judge(s, q).ok) { change(`adding another ${name.toLowerCase()}`, withPlanting(garden.value, q)); picked.value = { kind: 'plant', id: q.id }; return; }
          }
          say(`There is no room beside it for another ${name.toLowerCase()}.`, 'no');
        }}><Icon n="plus" />Another</button>
        <button type="button" onClick={() => removeThing({ kind: 'plant', id: pl.id })}><Icon n="trash" />Remove</button>
      </div>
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
    const put = (n: Partial<typeof o>) => change(`changing the ${o.name.toLowerCase()}`, withProp(garden.value, { ...o, ...n }));
    return (
      <Card title={<h2>{o.name}</h2>}>
        <div class="sizes-grid">
          <Inches label={o.what === 'tree' ? 'Across' : 'Long'} value={o.w} min={4} max={1200} step={o.w > 100 ? 12 : 1} onChange={(w) => put(o.what === 'tree' ? { w, l: w } : { w })} />
          {o.what !== 'tree' && o.l > 6 && <Inches label="Deep" value={o.l} min={4} max={1200} step={o.l > 100 ? 12 : 1} onChange={(l) => put({ l })} />}
          {o.what !== 'path' && <Inches label="Tall" value={o.h} min={4} max={900} step={o.h > 100 ? 12 : 1} onChange={(h) => put({ h })} />}
        </div>
        {o.h > 30 && <p class="fact">Its shade is counted for every plant near it, at every hour of the season.</p>}
        <div class="row">
          <button type="button" onClick={() => put({ rot: ((Math.round(o.rot / 15) * 15 + (o.what === 'fence' || o.what === 'wall' ? 90 : 45)) % 360) })}><Icon n="turn" />Turn</button>
          <button type="button" onClick={() => removeThing({ kind: 'prop', id: o.id })}><Icon n="trash" />Remove</button>
        </div>
      </Card>
    );
  }
  return null;
}
