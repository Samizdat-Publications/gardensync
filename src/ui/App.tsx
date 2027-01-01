import type { ComponentType } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dayFromParts, partsFromDay } from '../domain/dates';
import { exampleGarden } from '../garden/home';
import { toBed } from '../garden/shapes';
import { FT } from '../world/paint';
import { crop } from '../science/body';
import { sizeOn } from '../science/growth';
import { cap, hoursWords, ftIn, dayShort, dayWords, plural } from '../science/words';
import { BedsPanel } from './Beds';
import { Inspector, resizeBed } from './Inspector';
import { download, Icon, ours } from './parts';
import { PlantsPanel } from './Plants';
import { Stage } from './stage';
import { Stick } from './Stick';
import {
  unread, brought, canRedo, canUndo, doc, intro, home, looking, lookAt, open, planYear, say, change, day, dialog, draft, dragging, fresh, garden, held, hour, part, picked, redo, removeThing, sheet, stays, saveFailed, saveNow, selectedBed, showDay, site, step, sunMap, toast, today, undo, upNext, withBed, highSummer, type StepName,
} from './store';
import { coldNight, now, watchWeather } from './weather-now';

const STEPS: { id: StepName; label: string }[] = [{ id: 'beds', label: 'Beds' }, { id: 'plants', label: 'Plants' }, { id: 'year', label: 'My year' }];

/** What the plant in your hand thinks of where you are holding it. */
function HandNote({ stage }: { stage: Stage }) {
  const el = useRef<HTMLDivElement>(null);
  const h = held.value;
  useEffect(() => {
    const f = () => {
      const n = el.current;
      if (!n || n.hidden) return;
      // Above the plant, so it never covers the soil you are aiming at; beside it when there is no room above.
      const w = stage.canvas.clientWidth, me = n.offsetWidth, tall = n.offsetHeight, { x, y } = stage.say;
      const up = y - tall - 96 > 8;
      const left = up ? x - me / 2 : x + 70 + me < w ? x + 70 : x - 70 - me;
      n.style.transform = `translate(${Math.round(Math.max(10, Math.min(w - me - 10, left)))}px, ${Math.round(up ? y - tall - 96 : Math.max(10, y - tall / 2))}px)`;
    };
    stage.follow.add(f);
    f();
    return () => { stage.follow.delete(f); };
  }, [stage]);
  let text: string | null = null, tone = '';
  if (h?.what === 'plant') {
    if (h.over && h.verdict) {
      const v = h.verdict;
      tone = v.ok ? 'yes' : 'no';
      const far = v.near && v.near.inches < 40 ? `, ${Math.round(v.near.inches)} inches from the next ${v.near.name}` : '';
      const friend = v.goods.find((g) => g.code === 'friend');
      text = v.ok ? v.cautions[0]?.text ?? `Good here. ${hoursWords(v.sun)} of sun${far}.${friend ? ` ${friend.text}` : ''}` : v.blocks[0]!.text;
      if (v.ok && v.cautions[0]) tone = 'mind';
      if (h.later) { tone = 'mind'; text = `The ${plural(h.later.after.crop.plant.name)} are here until ${dayWords(h.later.free)}. Put it down and it goes in after them.`; }
    }
  } else if (h?.what === 'bed' && draft.value) {
    const near = stage.gap(h.bed);
    text = `${ftIn(h.bed.w)} by ${ftIn(h.bed.l)}${near ? (near.inches < 1 ? `, touching ${near.name}` : `, ${ftIn(Math.round(near.inches))} from ${near.name}`) : ''}`;
  }
  return <div ref={el} class={`hand-note ${tone}`} hidden={!text} role="status">{text}</div>;
}

/** Written on the grass, inside the chalk. */
function FirstHint({ stage }: { stage: Stage }) {
  const el = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const f = () => { const p = stage.world.view.project(0, 0, 0.1); if (el.current) el.current.style.transform = `translate(-50%, -50%) translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`; };
    stage.follow.add(f);
    f();
    return () => { stage.follow.delete(f); };
  }, [stage]);
  return <p ref={el} class="first-hint">Drag your first bed here</p>;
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
      // A pot under four handles cannot be dragged, so small things on screen are sized in their card.
      const at = (x: number, y: number) => stage.world.view.project((bed.x + x * Math.cos(a) - y * Math.sin(a)) * FT, 0.1, (bed.y + x * Math.sin(a) + y * Math.cos(a)) * FT);
      const e = [at(bed.w / 2, 0), at(-bed.w / 2, 0), at(0, bed.l / 2), at(0, -bed.l / 2)] as const;
      r.hidden = Math.min(Math.hypot(e[0].x - e[1].x, e[0].y - e[1].y), Math.hypot(e[2].x - e[3].x, e[2].y - e[3].y)) < 74;
      const mid = at(0, 0);
      [...r.children].forEach((c, i) => {
        const s = e[i];
        if (!s) return;
        // Clear of the boards, so that a finger on the bed moves it and a finger on the grip sizes it.
        const d = Math.hypot(s.x - mid.x, s.y - mid.y) || 1, out = 24, st = (c as HTMLElement).style;
        const x = s.x + ((s.x - mid.x) / d) * out, y = s.y + ((s.y - mid.y) / d) * out, { w, h } = stage.world.view.size;
        st.transform = `translate(${x}px, ${y}px)`;
        // One that has slid under the tools, the card or the edge is no use to anybody.
        const wide = w >= 700, card = wide ? document.querySelector('.tag')?.clientWidth ?? 0 : 0;
        st.visibility = x < (wide ? stage.world.view.inset.left : 0) + 16 || x > w - card - 16 || y < (wide ? 16 : 76) || y > h - 16 ? 'hidden' : '';
      });
    };
    stage.follow.add(f);
    f();
    stage.world.poke();
    return () => { stage.follow.delete(f); };
  }, [on, b?.id, stage]);
  /** Where the pull began, so the side moves as far as the finger does. */
  const from = useRef<{ at: number; size: number } | null>(null);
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
      const [lx, ly] = toBed(o, g.x, g.y), now = sign * (side === 'w' ? lx : ly);
      const far = (side === 'w' ? o.w : o.l) / 2;
      from.current ??= { at: now, size: 2 * far };
      const size = Math.max(6, Math.min(600, Math.round(from.current.size + (now - from.current.at) * (o.shape === 'round' || o.shape === 'keyhole' ? 2 : 1))));
      // The opposite side stays put; round things grow from the middle.
      const round = o.shape === 'round' || o.shape === 'keyhole';
      const d = round ? 0 : (size - 2 * far) / 2 * sign;
      const a = (o.rot * Math.PI) / 180;
      const dx = side === 'w' ? d : 0, dy = side === 'l' ? d : 0;
      const n = { ...o, ...(round ? { w: size, l: size } : { [side]: size }), x: o.x + dx * Math.cos(a) - dy * Math.sin(a), y: o.y + dx * Math.sin(a) + dy * Math.cos(a) };
      draft.value = withBed(garden.value, n);
      setLive(round ? `${ftIn(size)} across` : `${ftIn(n.w)} by ${ftIn(n.l)}`);
    };
    return <button type="button" key={i} ref={ours} class={`grip ${side}`} aria-label={`Resize ${side === 'w' ? 'length' : 'width'}`}
      onKeyDown={(e) => {
        const by = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key];
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        const round = b!.shape === 'round' || b!.shape === 'keyhole';
        const size = Math.max(6, Math.min(600, Math.round(b![side]) + by * (e.shiftKey ? 12 : 1)));
        resizeBed({ ...b!, ...(round ? { w: size, l: size } : { [side]: size }) });
      }}
      onPointerDown={(e) => { from.current = null; e.currentTarget.setPointerCapture(e.pointerId); pull(e); }} onPointerMove={pull}
      onPointerUp={() => { setLive(null); const n = draft.value?.beds.find((x) => x.id === b!.id); draft.value = null; if (n) { resizeBed(n); stage.bring(); } }} onPointerCancel={() => { setLive(null); draft.value = null; }}>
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
      <b>Sun<span class="wide"> on {dayShort(day.value)}</span></b>
      <div class="sun-key"><i /><span>shade</span><span>6 hours</span><span>all day</span></div>
      <label><span>{words(hour.value)}</span><input type="range" min={6} max={18.6} step={0.1} value={hour.value} aria-label="Time of day" onInput={(e) => { setPlay(false); hour.value = +e.currentTarget.value; }} /></label>
      <button type="button" aria-label={play ? 'Stop' : 'Watch the day'} onClick={() => setPlay(!play)}>{play ? 'Stop' : <>Watch<span class="wide"> the day</span></>}</button>
      <button type="button" class="round" aria-label="Close the sun map" onClick={() => { sunMap.value = false; hour.value = 8.9; }}><Icon n="close" /></button>
    </div>
  );
}

/** What is growing indoors on the day you are looking at. */
function Sill() {
  const d = day.value;
  if (looking.value) return null;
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

/** What day the garden is showing, whenever that is not today, and a way back. */
/** A day, with its year when that is not the year on the calendar at home. */
const dated = (d: number) => `${dayWords(d)}${partsFromDay(d).year === partsFromDay(today.value).year ? '' : `, ${partsFromDay(d).year}`}`;
function When() {
  const d = day.value, t = home.value;
  if (held.value || sunMap.value || intro.value || looking.value || !garden.value.beds.length) return null;
  const all = [...site.value.planted.values()];
  const up = all.some((p) => sizeOn(p.crop.body, p.life, d).h > 0);
  const away = Math.abs(d - t) > 2;
  const bare = all.length > 0 && !up;
  if (!bare && !away) return null;
  const which = bare ? (away || t !== today.value ? dated(d) : `Today is ${dayWords(d)}`) : `Showing ${dated(d)}`;
  return (
    <div class={`when${bare ? '' : ' brief'}`} data-panel>
      <p><span>{which}{bare && '. '}</span>{bare && (all.some((p) => p.life.in > d) ? 'Nothing is up yet.' : 'Everything is finished.')}</p>
      {bare && <button type="button" onClick={() => showDay(highSummer.value, 1600)}>See July</button>}
      {away && <button type="button" onClick={() => showDay(t)}>{t === today.value ? 'Back to today' : `Back to ${dated(t)}`}</button>}
    </div>
  );
}

/** The edge of the phone's shelf: pull it up or down, or tap. */
function Handle() {
  const from = useRef<number | null>(null);
  const sizes = ['low', 'mid', 'tall'] as const;
  const by = (n: number) => { sheet.value = sizes[Math.max(0, Math.min(2, sizes.indexOf(sheet.value) + n))]!; };
  const pulled = useRef(false);
  const flip = () => { sheet.value = sheet.value === 'mid' ? 'tall' : 'mid'; };
  return <button type="button" class="handle" ref={ours} data-panel aria-label={sheet.value === 'tall' ? 'Show more of the garden' : 'Show more of the list'}
    onPointerDown={(e) => { from.current = e.clientY; pulled.current = false; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { const d = from.current === null ? 0 : e.clientY - from.current; if (Math.abs(d) > 44) { by(d > 0 ? -1 : 1); from.current = e.clientY; pulled.current = true; } }}
    onPointerUp={() => { if (from.current !== null && !pulled.current) flip(); from.current = null; }} onPointerCancel={() => { from.current = null; }}
    onClick={(e) => { if (e.detail === 0) flip(); }} />;
}

function NextStrip() {
  const n = upNext.value, cold = coldNight.value, w = now.value;
  if (step.value === 'year' || held.value || looking.value || !garden.value.plantings.length) return null;
  const soft = cold && [...site.value.planted.values()].some((p) => p.crop.plant.frost === 'tender' && p.life.in <= cold.day && (p.life.out === null || p.life.out > cold.day));
  if (!n && !soft) return null;
  return (
    <button type="button" class="next-strip" data-panel onClick={() => { step.value = 'year'; part.value = 'jobs'; sheet.value = 'tall'; }}>
      {soft ? <><b>Frost is coming</b><span>{Math.round(cold.minF)}°F on the night of {dayWords(cold.day)}. Cover the tender plants.</span></> : <><b>{n!.title}</b><span>{n!.day <= today.value ? 'Today, or any day now' : dayWords(n!.day)}{w && Math.abs(day.value - today.value) < 2 ? `. ${Math.round(w.maxF)}°F today` : ''}</span></>}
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

/** Pages that can wait: they come down once the garden is up and standing, or the moment they are asked for. */
function later(load: () => Promise<ComponentType>, sorry: () => void): { Page: ComponentType; fetch: () => void } {
  let Got: ComponentType | null = null, coming: Promise<void> | null = null;
  const get = () => (coming ??= load().then((c) => { Got = c; }, (e: unknown) => { coming = null; throw e; }));
  const Page = () => {
    const [, redraw] = useState(0);
    // Half a second of nothing is fine, more wants a word, and a file that never comes wants a way out.
    const [slow, setSlow] = useState(0);
    useEffect(() => {
      if (Got) return undefined;
      const t = [setTimeout(setSlow, 700, 1), setTimeout(setSlow, 9000, 2)];
      return () => t.forEach(clearTimeout);
    }, []);
    // Judge by what was drawn, not by what has come since: it can arrive between the drawing and this.
    const drawn = !!Got;
    useEffect(() => { if (!drawn) get().then(() => redraw(1), () => { say('That page did not load. Check your connection, then load the app again. Your garden is saved.', 'no', { label: 'Load it again', run: () => { saveNow(); location.reload(); } }); sorry(); }); }, []);
    if (Got) return <Got />;
    return slow ? <div class="slow" role="status"><p>{slow === 1 ? 'One moment…' : 'This is taking too long. Your garden is saved, so it is safe to load the page again.'}</p>{slow === 2 && <button type="button" class="do" onClick={() => { saveNow(); location.reload(); }}>Load the page again</button>}</div> : null;
  };
  return { Page, fetch: () => { get().catch(() => {}); } };
}
const settings = later(() => import('./Settings').then((m) => m.Settings), () => { dialog.value = null; });
const year = later(() => import('./Year').then((m) => m.YearPanel), () => { step.value = 'plants'; });
const past = later(() => import('./Past').then((m) => m.PastPanel), () => { lookAt(null); });

export function App() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let s: Stage;
    try { s = new Stage(canvas.current!); } catch { setBroken(true); return undefined; }
    (window as unknown as { stage?: Stage }).stage = s;
    const fit = () => { const r = box.current!.getBoundingClientRect(); if (r.width && r.height) { s.world.resize(r.width, r.height); s.room(); } };
    fit();
    if (intro.peek()) s.opening(); else s.world.view.frame(s.world.focus(garden.value), true);
    if (brought) say(brought.length ? `Your garden from the old GardenSync is here. ${brought.slice(0, 2).join(' ')}` : 'Your garden from the old GardenSync is here, all of it.', 'good', undefined, 12000);
    const ro = new ResizeObserver(fit);
    ro.observe(box.current!);
    setStage(s);
    watchWeather();
    setTimeout(() => { year.fetch(); settings.fetch(); past.fetch(); }, 2500);
    return () => { ro.disconnect(); s.destroy(); };
  }, []);
  useEffect(() => {
    // A message that waits for you leaves at your next tap, wherever it lands.
    const tap = (e: PointerEvent) => { const t = toast.value; if (t && stays(t) && Date.now() - t.at > 700 && !(e.target as HTMLElement).closest?.('.toast')) toast.value = null; };
    addEventListener('pointerdown', tap, true);
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
      if (typing || dialog.value) return;
      if (looking.value) { if (e.key === 'Escape') lookAt(null); return; }
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) { stage?.turn(e.shiftKey ? 15 : 90); return; }
      if (e.key === 'Escape') { if (held.value) stage?.drop(); else if (sunMap.value) { sunMap.value = false; hour.value = 8.9; } else picked.value = null; }
      const p = picked.value;
      const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
      if (way && p && p.kind !== 'spot' && !(e.target as HTMLElement).closest?.('[role="tab"], [role="radio"], .stick')) { e.preventDefault(); const k = e.shiftKey ? 12 : 1; stage?.nudge(way[0] * k, way[1] * k); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && p && p.kind !== 'spot') { e.preventDefault(); removeThing(p); }
    };
    addEventListener('keydown', key);
    addEventListener('pagehide', saveNow);
    return () => { removeEventListener('pointerdown', tap, true); removeEventListener('keydown', key); removeEventListener('pagehide', saveNow); };
  }, [stage]);
  const go = (id: StepName) => {
    if (looking.value) lookAt(null);
    else if (step.value === id) { sheet.value = sheet.value === 'tall' ? 'mid' : 'tall'; return; }
    if (sheet.value === 'low') sheet.value = 'mid';
    stage?.drop();
    picked.value = null;
    if (step.value !== id && innerWidth < 760 && !intro.value) setTimeout(() => stage?.whole(), 80);
    step.value = id;
    if (id === 'plants' && garden.value.plantings.length && (day.value < dayFromParts(garden.value.year, 5, 20) || day.value > dayFromParts(garden.value.year, 9, 25))) showDay(highSummer.value, 1400);
    if (id === 'year') showDay(home.value, 1000);
  };
  const t = toast.value;
  const st = step.value;
  const h = held.value;
  const start = intro.value;
  return (
    <div class={`app${start ? ' intro' : ''} step-${st}${sheet.value === 'mid' ? '' : ` ${sheet.value}`}${h && !h.moving ? ' holding' : ''}${picked.value && (!h || h.moving) ? ' picking' : ''}`}>
      <nav class="steps" data-panel aria-label="Steps">
        {STEPS.map((s) => <button type="button" key={s.id} aria-current={st === s.id ? 'page' : undefined} onClick={() => go(s.id)}>{s.label}</button>)}
      </nav>
      <div class="panel" data-panel>
        {stage && (looking.value ? <past.Page /> : st === 'beds' ? <BedsPanel stage={stage} /> : st === 'plants' ? <PlantsPanel stage={stage} /> : <year.Page />)}
      </div>
      <main class="stage" ref={box}>
        <canvas ref={canvas} aria-label={`Your garden on ${dayWords(day.value)}: ${doc.value.beds.length} beds, ${doc.value.plantings.length} plantings`} role="img" />
        {broken && <div class="broken"><h1>This browser cannot draw the garden</h1><p>It needs WebGL 2. An up to date Chrome, Edge, Firefox or Safari will work. Your saved garden is safe.</p></div>}
        {stage && <><Grips stage={stage} /><HandNote stage={stage} /></>}
        {stage && start && <Opening stage={stage} />}
        {stage && !start && fresh.value && st === 'beds' && !h && !garden.value.beds.length && <FirstHint stage={stage} />}
        <div class="tools" data-panel>
          <button type="button" class="round" disabled={!canUndo.value} title={canUndo.value ? `Undo ${canUndo.value}` : 'Nothing to undo'} aria-label={canUndo.value ? `Undo ${canUndo.value}` : 'Undo'} onClick={undo}><Icon n="undo" /><span>Undo</span></button>
          <button type="button" class="round" disabled={!canRedo.value} title={canRedo.value ? `Redo ${canRedo.value}` : 'Nothing to redo'} aria-label={canRedo.value ? `Redo ${canRedo.value}` : 'Redo'} onClick={redo}><Icon n="redo" /><span>Redo</span></button>
          <hr />
          <button type="button" class="round" aria-pressed={sunMap.value} title="Show where the sun falls" aria-label="Show where the sun falls" onClick={() => { sunMap.value = !sunMap.value; hour.value = sunMap.value ? 12 : 8.9; }}><Icon n="sun" /><span>Sun</span></button>
          <button type="button" class="round" title="Walk in and stand in the garden" aria-label="Walk in and stand in the garden" onClick={() => stage?.stand()}><Icon n="stand" /><span>Walk<i> in</i></span></button>
          <button type="button" class="round" title="Look from above" aria-label="Look from above" onClick={() => stage?.above()}><Icon n="above" /><span>Above</span></button>
          <button type="button" class="round" title="See all of the garden" aria-label="See all of the garden" onClick={() => stage?.whole()}><Icon n="whole" /><span>See all</span></button>
          <button type="button" class="round" title="Settings: town, compass, backup" aria-label="Settings: town, compass, backup" onClick={() => { dialog.value = 'settings'; }}><Icon n="gear" /><span>Settings</span></button>
        </div>
        {looking.value && <div class="looking" data-panel><b>Your garden in {looking.value.year}</b><button type="button" onClick={() => lookAt(null)}>Back to {garden.value.year}</button></div>}
        <NextStrip />
        <When />
        <Sill />
        {sunMap.value && <SunPlay />}
        {h && !h.moving && !dragging.value && (
          <div class="carry" data-panel><span>{h.what === 'plant' ? `${cap(plural(crop(h.plantId)!.plant.name))}: tap the soil to plant, as many as you like.${crop(h.plantId)!.body.spacingIn < 10 ? ' Or press and draw a row.' : ''}` : 'Tap the grass where it goes.'}</span><button type="button" onClick={() => stage?.drop()}>Put it back</button></div>
        )}
        {stage && !h && !looking.value && <Inspector stage={stage} />}
        {t && <div class={`toast ${t.tone}`} role="status" data-panel key={t.id}><p>{t.text}</p>{t.acts.length > 0 && <div>{t.acts.map((a) => <button type="button" key={a.label} onClick={() => { toast.value = null; a.run(); }}>{a.label}</button>)}</div>}</div>}
        {unread.value && !saveFailed.value && <div class="toast no save" role="alert"><p>{unread.value.part ? 'Part of your saved garden could not be read. What could be is here, and the whole save is set aside.' : 'Your saved garden could not be read. It is set aside, not thrown away.'}</p>
          <div><button type="button" onClick={() => download('garden that would not open.json', unread.value!.raw)}>Save it as a file</button><button type="button" onClick={() => { unread.value = null; }}>All right</button></div></div>}
        {saveFailed.value && <div class="toast no save" role="alert">This browser is not letting the garden be saved. Save a copy under Settings.</div>}
      </main>
      <Stick />
      {!start && !h && <Handle />}
      {dialog.value === 'settings' && <settings.Page />}
    </div>
  );
}
