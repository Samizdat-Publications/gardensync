import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dayFromParts } from '../domain/dates';
import { exampleGarden } from '../garden/home';
import { toBed } from '../garden/shapes';
import { FT } from '../world/paint';
import { crop } from '../science/body';
import { cap, hoursWords, ftIn, dayWords, plural } from '../science/words';
import { BedsPanel } from './Beds';
import { Inspector } from './Inspector';
import { Icon } from './parts';
import { PlantsPanel } from './Plants';
import { Settings } from './Settings';
import { Stage } from './stage';
import { Stick } from './Stick';
import { YearPanel, part } from './Year';
import {
  brought, canRedo, canUndo, doc, intro, open, planYear, say, change, day, dialog, draft, dragging, fresh, garden, held, hour, picked, redo, removeThing, saveFailed, saveNow, selectedBed, showDay, site, step, sunMap, toast, today, undo, upNext, withBed, highSummer, type StepName,
} from './store';
import { coldNight, now, watchWeather } from './weather-now';

const STEPS: { id: StepName; label: string }[] = [{ id: 'beds', label: 'Beds' }, { id: 'plants', label: 'Plants' }, { id: 'year', label: 'My year' }];
const tall = signal(false);

/** What the plant in your hand thinks of where you are holding it. */
function HandNote({ stage }: { stage: Stage }) {
  const el = useRef<HTMLDivElement>(null);
  const h = held.value;
  useEffect(() => {
    const f = () => { if (el.current) { const w = stage.canvas.clientWidth; el.current.style.transform = `translate(${Math.max(10, Math.min(w - 290, stage.say.x + 26))}px, ${Math.max(10, stage.say.y - 74)}px)`; } };
    stage.follow.add(f);
    f();
    return () => { stage.follow.delete(f); };
  }, [stage]);
  let text: string | null = null, tone = '';
  if (h?.what === 'plant') {
    if (h.over && h.verdict) {
      const v = h.verdict;
      tone = v.ok ? 'yes' : 'no';
      text = v.ok ? v.cautions[0]?.text ?? v.goods.find((g) => g.code === 'friend')?.text ?? `Good here. ${hoursWords(v.sun)} of sun.` : v.blocks[0]!.text;
      if (v.ok && v.cautions[0]) tone = 'mind';
    }
  } else if (h?.what === 'bed' && draft.value) text = `${ftIn(h.bed.w)} by ${ftIn(h.bed.l)}`;
  return <div ref={el} class={`hand-note ${tone}`} hidden={!text} role="status">{text}</div>;
}

/** Grips on a selected bed: pull a side to the size you have. */
function Grips({ stage }: { stage: Stage }) {
  const b = selectedBed.value;
  const root = useRef<HTMLDivElement>(null);
  const on = b !== null && picked.value?.kind === 'bed' && !held.value;
  const [live, setLive] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    const f = () => {
      const bed = site.value.beds.get(b!.id);
      const r = root.current;
      if (!bed || !r) return;
      const a = (bed.rot * Math.PI) / 180;
      const spots = [[bed.w / 2 + 4, 0], [-bed.w / 2 - 4, 0], [0, bed.l / 2 + 4], [0, -bed.l / 2 - 4]] as const;
      [...r.children].forEach((c, i) => {
        const s = spots[i];
        if (!s) return;
        const p = stage.world.view.project((bed.x + s[0] * Math.cos(a) - s[1] * Math.sin(a)) * FT, 0.1, (bed.y + s[0] * Math.sin(a) + s[1] * Math.cos(a)) * FT);
        (c as HTMLElement).style.transform = `translate(${p.x}px, ${p.y}px)`;
      });
    };
    stage.follow.add(f);
    f();
    stage.world.poke();
    return () => { stage.follow.delete(f); };
  }, [on, b?.id, stage]);
  if (!on) return null;
  const grip = (i: number) => {
    const side = i < 2 ? 'w' : 'l', sign = i % 2 ? -1 : 1;
    const pull = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement;
      if (!el.hasPointerCapture(e.pointerId)) return;
      const r = stage.canvas.getBoundingClientRect();
      const g = stage.groundAt(e.clientX - r.left, e.clientY - r.top);
      const o = garden.value.beds.find((x) => x.id === b!.id);
      if (!g || !o) return;
      const [lx, ly] = toBed(o, g.x, g.y);
      const far = (side === 'w' ? o.w : o.l) / 2;
      const size = Math.max(6, Math.min(600, Math.round(sign * (side === 'w' ? lx : ly) - 4 + far)));
      // The opposite side stays put; round things grow from the middle.
      const round = o.shape === 'round' || o.shape === 'keyhole';
      const d = round ? 0 : (size - 2 * far) / 2 * sign;
      const a = (o.rot * Math.PI) / 180;
      const dx = side === 'w' ? d : 0, dy = side === 'l' ? d : 0;
      const n = { ...o, ...(round ? { w: size, l: size } : { [side]: size }), x: o.x + dx * Math.cos(a) - dy * Math.sin(a), y: o.y + dx * Math.sin(a) + dy * Math.cos(a) };
      draft.value = withBed(garden.value, n);
      setLive(round ? `${ftIn(size)} across` : `${ftIn(n.w)} by ${ftIn(n.l)}`);
    };
    return <button type="button" key={i} class={`grip ${side}`} aria-label={`Resize ${side === 'w' ? 'length' : 'width'}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={pull}
      onPointerUp={() => { setLive(null); if (draft.value) change(`resizing ${b!.name}`, draft.value); }} onPointerCancel={() => { setLive(null); draft.value = null; }}>
      {live && i === 2 && <span>{live}</span>}</button>;
  };
  return <div class="grips" ref={root}>{[0, 1, 2, 3].map(grip)}</div>;
}

function SunPlay() {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!play) return undefined;
    let raf = 0;
    const t0 = performance.now(), from = 6.2;
    const run = (t: number) => {
      const k = (t - t0) / 9000;
      if (k >= 1) { setPlay(false); hour.value = 8.9; return; }
      hour.value = from + k * 12.4;
      raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [play]);
  const words = (h: number) => { const r = Math.round(h * 2) / 2 + 1; const hh = Math.floor(r); return `${((hh + 11) % 12) + 1}:${r % 1 ? '30' : '00'} ${hh < 12 ? 'am' : 'pm'}`; };
  return (
    <div class="sun-bar" data-panel>
      <b>Sun on {dayWords(day.value)}</b>
      <div class="sun-key"><i /><span>shade</span><span>6 hours</span><span>all day</span></div>
      <label><span>{words(hour.value)}</span><input type="range" min={6} max={18.6} step={0.1} value={hour.value} aria-label="Time of day" onInput={(e) => { setPlay(false); hour.value = +e.currentTarget.value; }} /></label>
      <button type="button" onClick={() => setPlay(!play)}>{play ? 'Stop' : 'Watch the day'}</button>
      <button type="button" class="round" aria-label="Close the sun map" onClick={() => { sunMap.value = false; hour.value = 8.9; }}><Icon n="close" /></button>
    </div>
  );
}

/** What is growing indoors on the day you are looking at. */
function Sill() {
  const d = day.value;
  const by = new Map<string, { id: string; name: string; pick: string; start: number; out: number }>();
  for (const p of site.value.planted.values()) {
    const i = p.phases?.indoor;
    if (!i || p.planting.method !== 'indoor' || d < i.start || d >= p.life.in) continue;
    if (!by.has(p.crop.id)) by.set(p.crop.id, { id: p.crop.id, name: p.crop.plant.name, pick: p.planting.id, start: i.start, out: p.life.in });
  }
  if (!by.size) return null;
  const all = [...by.values()].sort((a, b) => a.start - b.start).slice(0, 8);
  const age = (n: number) => (n < 7 ? 'just sown' : n < 14 ? '1 week old' : `${Math.floor(n / 7)} weeks old`);
  return (
    <aside class="sill" data-panel aria-label="Growing indoors">
      <p>Growing indoors</p>
      <ul>{all.map((x) => { const n = d - x.start; return (
        <li key={x.id}><button type="button" onClick={() => { picked.value = { kind: 'plant', id: x.pick }; }}>
          <img src={`${import.meta.env.BASE_URL}art/things/${n < 10 ? 'seed-tray' : n < 28 ? 'cell-tray' : 'potted-seedling'}.webp`} alt="" draggable={false} /><b />
          <span>{x.name}<small>{x.out - d <= 7 ? 'hardening off' : age(n)}</small></span>
        </button></li>
      ); })}</ul>
    </aside>
  );
}

function NextStrip() {
  const n = upNext.value, cold = coldNight.value, w = now.value;
  if (step.value === 'year' || held.value || !garden.value.plantings.length) return null;
  const soft = cold && [...site.value.planted.values()].some((p) => p.crop.plant.frost === 'tender' && p.life.in <= cold.day && (p.life.out === null || p.life.out > cold.day));
  if (!n && !soft) return null;
  return (
    <button type="button" class="next-strip" data-panel onClick={() => { step.value = 'year'; part.value = 'jobs'; tall.value = true; }}>
      {soft ? <><b>Frost is coming</b><span>{Math.round(cold.minF)}°F on the night of {dayWords(cold.day)}. Cover the tender plants.</span></> : <><b>{n!.title}</b><span>{n!.day <= today.value ? 'Any day now' : dayWords(n!.day)}{w ? `. ${Math.round(w.maxF)}°F today` : ''}</span></>}
    </button>
  );
}

/** The opening. The garden is the picture; these are the only words on it. */
function Opening({ stage }: { stage: Stage }) {
  const place = garden.value.climate.place;
  return (
    <section class="opening" data-panel>
      <h1>See your garden before you dig it</h1>
      <p>Build your beds and pots to the inch. Plant them where things will really thrive. Then be told what to do, week by week, all year.</p>
      <div class="opening-do">
        <button type="button" class="do loud" onClick={() => stage.begin()}>Build my garden</button>
        <button type="button" class="do" onClick={() => { open(exampleGarden(planYear(), garden.value.climate), 'opening the example'); step.value = 'plants'; stage.whole(); }}>Try it with this one</button>
      </div>
      <p class="opening-town">Every date comes from 30 years of weather in {place?.name ?? 'your town'}. <button type="button" class="plain-link" onClick={() => { dialog.value = 'settings'; }}>Garden somewhere else?</button></p>
    </section>
  );
}

export function App() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let s: Stage;
    try { s = new Stage(canvas.current!); } catch { setBroken(true); return undefined; }
    (window as unknown as { stage?: Stage }).stage = s;
    const fit = () => { const r = box.current!.getBoundingClientRect(); if (r.width && r.height) { s.world.resize(r.width, r.height); } };
    fit();
    if (intro.peek()) s.opening(); else s.world.view.frame(s.world.focus(garden.value), true);
    if (brought) say(brought.left.length ? `Your garden from the old GardenSync is here. ${brought.left.slice(0, 2).join(' ')}` : 'Your garden from the old GardenSync is here, all of it.', 'good', undefined, 12000);
    const ro = new ResizeObserver(fit);
    ro.observe(box.current!);
    setStage(s);
    watchWeather();
    return () => { ro.disconnect(); s.destroy(); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
      if (typing || dialog.value) return;
      if (e.key === 'Escape') { if (held.value) stage?.drop(); else if (sunMap.value) { sunMap.value = false; hour.value = 8.9; } else picked.value = null; }
      const p = picked.value;
      const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
      if (way && p && p.kind !== 'spot' && !(e.target as HTMLElement).closest?.('[role="tab"], [role="radio"], .stick')) { e.preventDefault(); const k = e.shiftKey ? 12 : 1; stage?.nudge(way[0] * k, way[1] * k); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && p && p.kind !== 'spot') { e.preventDefault(); removeThing(p); }
    };
    addEventListener('keydown', key);
    addEventListener('pagehide', saveNow);
    return () => { removeEventListener('keydown', key); removeEventListener('pagehide', saveNow); };
  }, [stage]);
  const go = (id: StepName) => {
    if (step.value === id) { tall.value = !tall.value; return; }
    stage?.drop();
    picked.value = null;
    step.value = id;
    if (id === 'plants' && garden.value.plantings.length && (day.value < dayFromParts(garden.value.year, 5, 20) || day.value > dayFromParts(garden.value.year, 9, 25))) showDay(highSummer.value, 1400);
    if (id === 'year') showDay(Math.max(today.value, dayFromParts(garden.value.year, 1, 1)), 1000);
  };
  const t = toast.value;
  const st = step.value;
  const h = held.value;
  const start = intro.value;
  return (
    <div class={`app${start ? ' intro' : ''} step-${st}${tall.value ? ' tall' : ''}${h ? ' holding' : ''}${picked.value && !h ? ' picking' : ''}`}>
      <nav class="steps" data-panel aria-label="Steps">
        {STEPS.map((s) => <button type="button" key={s.id} aria-current={st === s.id ? 'page' : undefined} onClick={() => go(s.id)}>{s.label}</button>)}
      </nav>
      <div class="panel" data-panel>
        {stage && (st === 'beds' ? <BedsPanel stage={stage} /> : st === 'plants' ? <PlantsPanel stage={stage} /> : <YearPanel />)}
      </div>
      <main class="stage" ref={box}>
        <canvas ref={canvas} aria-label={`Your garden on ${dayWords(day.value)}: ${doc.value.beds.length} beds, ${doc.value.plantings.length} plantings`} role="img" />
        {broken && <div class="broken"><h1>This browser cannot draw the garden</h1><p>It needs WebGL 2. An up to date Chrome, Edge, Firefox or Safari will work. Your saved garden is safe.</p></div>}
        {stage && <><Grips stage={stage} /><HandNote stage={stage} /></>}
        {stage && start && <Opening stage={stage} />}
        {stage && !start && fresh.value && st === 'beds' && !h && <p class="first-hint">Drag something onto the grass</p>}
        <div class="tools" data-panel>
          <button type="button" class="round" disabled={!canUndo.value} title={canUndo.value ? `Undo ${canUndo.value}` : 'Nothing to undo'} aria-label={canUndo.value ? `Undo ${canUndo.value}` : 'Undo'} onClick={undo}><Icon n="undo" /></button>
          <button type="button" class="round" disabled={!canRedo.value} title={canRedo.value ? `Redo ${canRedo.value}` : 'Nothing to redo'} aria-label={canRedo.value ? `Redo ${canRedo.value}` : 'Redo'} onClick={redo}><Icon n="redo" /></button>
          <span />
          <button type="button" class="round" aria-pressed={sunMap.value} title="Show where the sun falls" aria-label="Show where the sun falls" onClick={() => { sunMap.value = !sunMap.value; hour.value = sunMap.value ? 12 : 8.9; }}><Icon n="sun" /></button>
          <button type="button" class="round" title="Stand in the garden" aria-label="Stand in the garden" onClick={() => stage?.stand()}><Icon n="stand" /></button>
          <button type="button" class="round" title="Look from above" aria-label="Look from above" onClick={() => stage?.above()}><Icon n="above" /></button>
          <button type="button" class="round" title="See the whole garden" aria-label="See the whole garden" onClick={() => stage?.whole()}><Icon n="whole" /></button>
          <button type="button" class="round" title="Town, compass, backup" aria-label="Town, compass, backup" onClick={() => { dialog.value = 'settings'; }}><Icon n="gear" /></button>
        </div>
        <NextStrip />
        <Sill />
        {sunMap.value && <SunPlay />}
        {h && !h.moving && !dragging.value && (
          <div class="carry" data-panel><span>{h.what === 'plant' ? `${cap(plural(crop(h.plantId)!.plant.name))}: tap the soil to plant, as many as you like.` : 'Tap the grass to set it down.'}</span><button type="button" onClick={() => stage?.drop()}>Put it back</button></div>
        )}
        {stage && !h && <Inspector stage={stage} />}
        {t && <div class={`toast ${t.tone}`} role="status" data-panel key={t.id}><p>{t.text}</p>{t.act && <button type="button" onClick={() => { t.act!.run(); toast.value = null; }}>{t.act.label}</button>}</div>}
        {saveFailed.value && <div class="toast no save" role="alert">This browser is not letting the garden be saved. Save a copy under Town, compass, backup.</div>}
      </main>
      <Stick />
      {dialog.value === 'settings' && <Settings />}
    </div>
  );
}
