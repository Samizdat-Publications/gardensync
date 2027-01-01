// Where the garden is, which way it faces, and keeping a copy of it.
import { useEffect, useRef, useState } from 'preact/hooks';
import * as v from 'valibot';
import { toIso } from '../domain/dates';
import { eastCanton, emptyGarden, exampleGarden } from '../garden/home';
import { GardenSchema, type Garden, type Town } from '../garden/model';
import { searchPlaces, type PlaceHit } from '../platform/openmeteo';
import { OpenMeteoError } from '../platform/openmeteo';
import { fetchTown } from '../platform/town';
import { APP_VERSION } from '../version';
import { dayWords } from '../science/words';
import { dayFromParts, daysInMonth } from '../domain/dates';
import { adjustFrost, resetFrost } from '../domain/climate/adjust';
import { Icon } from './parts';
import { before, change, dialog, garden, isExample, keepYear, lookAt, nextYear, open, planYear, say, step, today, undo, years } from './store';

const md = (s: string | null) => (s ? dayWords(dayFromParts(2001, +s.slice(0, 2), +s.slice(3))) : null);

/** What a move does to the plan, in days anybody can picture. */
function movedWords(a: Town, b: Town, name: string): string {
  const n = (s: string | null) => (s ? dayFromParts(2001, +s.slice(0, 2), +s.slice(3)) : null);
  const was = n(a.lastFrost.p90), is = n(b.lastFrost.p90);
  if (is === null) return `Every date is now worked out for ${name}, where frost is rare.`;
  const d = was === null ? 0 : is - was;
  const shift = Math.abs(d) < 2 ? 'Spring comes at about the same time there.' : `Spring jobs moved about ${Math.abs(d) < 12 ? `${Math.abs(d)} days` : `${Math.round(Math.abs(d) / 7)} weeks`} ${d > 0 ? 'later' : 'earlier'}.`;
  return `Every date is now worked out for ${name}. ${shift} The last frost is nearly always over by ${md(b.lastFrost.p90)}. If your neighbors wait longer than that, change it in Settings.`;
}

const DAY = /^\s*(?:([a-z]{3})[a-z]*\.?\s*(\d{1,2})|(\d{1,2})\s*[/.-]\s*(\d{1,2}))\s*$/i;
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "May 20" or "5/20" as a day of a plain year. */
function readDay(text: string): number | null {
  const m = DAY.exec(text);
  if (!m) return null;
  const month = m[1] ? MON.indexOf(m[1].toLowerCase()) + 1 : +m[3]!, d = +(m[2] ?? m[4]!);
  return month >= 1 && month <= 12 && d >= 1 && d <= 31 ? dayFromParts(2001, month, Math.min(d, daysInMonth(2001, month))) : null;
}
const plainDay = (s: string) => dayFromParts(2001, +s.slice(0, 2), +s.slice(3));
/** A frost date that can be moved by the day, for a low spot or a sheltered yard. */
function FrostBox({ label, which, at }: { label: string; which: 'lastFrost' | 'firstFrost'; at: string }) {
  const [text, setText] = useState<string | null>(null);
  const was = plainDay(at);
  const by = (days: number) => { if (days) change('moving a frost date', { ...garden.value, climate: adjustFrost(garden.value.climate, which, days) as Town }, `frost:${which}`); };
  const done = () => { const to = text === null ? null : readDay(text); if (to !== null) { if (Math.abs(to - was + (garden.value.climate.adjustedDays?.[which] ?? 0)) > 60) say('That is more than two months from the weather records. Check the date.', 'no'); else by(to - was); } setText(null); };
  return (
    <div class={`inches frost${text !== null && readDay(text) === null && text.trim() ? ' bad' : ''}`}>
      <span class="inches-label" id={`f-${which}`}>{label}</span>
      <button type="button" aria-label={`${label}: a day earlier`} onClick={() => by(-1)}><Icon n="minus" size={18} /></button>
      <input aria-labelledby={`f-${which}`} value={text ?? dayWords(was)} autoComplete="off" enterKeyHint="done" onInput={(e) => setText(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); else if (e.key === 'Escape') setText(null); }} />
      <button type="button" aria-label={`${label}: a day later`} onClick={() => by(1)}><Icon n="plus" size={18} /></button>
    </div>
  );
}

export function Settings() {
  const [sure, setSure] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const g = garden.value;
  const c = g.climate;
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const a = new AbortController();
    const t = setTimeout(() => { searchPlaces(q, { signal: a.signal, count: 6 }).then(setHits, () => { if (!a.signal.aborted) setErr('The town search is not answering. Check your connection and try again.'); }); }, 280);
    return () => { clearTimeout(t); a.abort(); };
  }, [q]);
  const [wait, setWait] = useState(0);
  const going = useRef(new AbortController());
  useEffect(() => () => going.current.abort(), []);
  const stop = () => { going.current.abort(); setBusy(null); setWait(0); };
  const pick = async (p: PlaceHit) => {
    going.current.abort();
    const { signal } = (going.current = new AbortController());
    setErr(null);
    setBusy(p.name);
    const near = eastCanton().place!;
    for (let tries = 1; ; tries++) {
      try {
        const town = Math.hypot(p.lat - near.lat, p.lon - near.lon) < 0.12 ? { ...eastCanton(), place: { ...eastCanton().place!, name: p.name } } : await fetchTown(p, toIso(today.value), signal);
        if (signal.aborted) return;
        change('moving to a new town', { ...garden.value, climate: town });
        setQ('');
        setHits([]);
        say(movedWords(c, town, p.name), 'good');
        break;
      } catch (e) {
        if (signal.aborted) return;
        // 30 years of days is a big order, and the weather service allows about one a minute. Wait for it rather than make a person do it.
        if (!(e instanceof OpenMeteoError && e.status === 429) || tries > 2) { setErr(`The weather records for ${p.name} did not come through. Try again in a minute.`); break; }
        for (let s = 62; s > 0; s--) { setWait(s); await new Promise((r) => setTimeout(r, 1000)); if (signal.aborted) return; }
        setWait(0);
      }
    }
    setBusy(null);
  };
  const close = () => { dialog.value = null; };
  const clear = () => { open({ ...emptyGarden(planYear(), g.climate), north: g.north }, 'starting with bare grass'); step.value = 'beds'; close(); say('Bare grass. Drag something onto it.', 'plain', { label: 'Undo', run: undo }); };
  return (
    <dialog ref={ref} class="sheet" onClose={close} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div class="sheet-in">
        <header><h1>Your garden's place</h1><button type="button" class="round" aria-label="Close" onClick={close}><Icon n="close" /></button></header>
        <section>
          <p>Dates come from 30 years of weather in <b>{c.place?.name ?? 'your town'}{c.place?.region ? `, ${c.place.region}` : ''}</b>.
            {c.lastFrost.p50 && <> The last spring frost is over by {md(c.lastFrost.p90)} in nine years out of ten, and the first fall frost usually comes around {md(c.firstFrost.p50)}{c.firstFrost.p10 ? `, though one year in ten it is here by ${md(c.firstFrost.p10)}` : ''}.</>}
            {c.zone && <> On a plant tag, look for zone {c.zone.replace(/[ab]$/, '')} or lower.</>}</p>
          <label class="find"><Icon n="search" size={20} /><input type="search" placeholder="Move to another town" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          {busy && <p class="lead" role="status">{wait ? `The weather service asks for a minute between towns. Reading ${busy} in ${wait} seconds.` : `Reading 30 years of weather for ${busy}…`} <button type="button" class="plain-link" onClick={stop}>Stop</button></p>}
          {err && <p class="why no">{err}</p>}
          {hits.length > 0 && !busy && <ul class="hits">{hits.map((h) => <li key={h.id ?? `${h.lat}${h.lon}`}><button type="button" onClick={() => void pick(h)}>{h.name}<span>{[h.region, h.country].filter(Boolean).join(', ')}</span></button></li>)}</ul>}
        </section>
        {c.lastFrost.p90 && c.firstFrost.p50 && <section>
          <h2>Frost in your own yard</h2>
          <p>Low ground freezes later in spring and sooner in fall than the weather station does. If you know your yard, set your own dates and every job moves with them.</p>
          <FrostBox label="Safe from frost after" which="lastFrost" at={c.lastFrost.p90} />
          <FrostBox label="First fall frost, usually" which="firstFrost" at={c.firstFrost.p50} />
          {c.adjustedDays && <p class="small">{[['Spring', c.adjustedDays.lastFrost], ['fall', c.adjustedDays.firstFrost]].filter(([, n]) => n !== 0).map(([s, n]) => `${s} is ${Math.abs(n as number)} ${Math.abs(n as number) === 1 ? 'day' : 'days'} ${(n as number) > 0 ? 'later' : 'earlier'}`).join(' and ').replace(/^f/, 'F')} than the records. <button type="button" class="plain-link" onClick={() => change('using the recorded frost dates', { ...garden.value, climate: resetFrost(garden.value.climate) as Town })}>Use the records</button></p>}
        </section>}
        <section>
          <h2>Which way is north?</h2>
          <p>Tall plants throw their shade to the north, so this matters. Stand at the near side of your garden and check with the compass on your phone.</p>
          <div class="compass">
            <div class="dial" style={{ transform: `rotate(${-g.north}deg)` }} aria-hidden="true"><i /><b>N</b></div>
            <label>When I look at it, I am facing
              <select value={String(((Math.round(g.north / 45) * 45) % 360 + 360) % 360)} onChange={(e) => change('turning the compass', { ...garden.value, north: +e.currentTarget.value })}>
                {['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'].map((n, i) => <option key={n} value={String(i * 45)}>{n}</option>)}
              </select>
            </label>
            <input type="range" min={0} max={359} step={1} value={(g.north + 360) % 360} aria-label="Exact bearing in degrees" onChange={(e) => change('turning the compass', { ...garden.value, north: +e.currentTarget.value })} />
          </div>
        </section>
        <section>
          <h2>Keep a copy</h2>
          <p>Your garden is saved in this browser on this device, nowhere else. Save a copy to move it or to be safe.</p>
          <div class="row">
            <button type="button" onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...garden.value, earlier: years.value })], { type: 'application/json' }));
              a.download = `${g.name.replace(/[^\w -]/g, '').trim() || 'garden'} ${g.year}.garden.json`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            }}>Save a copy</button>
            <label class="file-button">Open a copy<input type="file" accept=".json,application/json" onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (!f) return;
              try {
                if (f.size > 8e6) throw new Error('too big');
                const data: unknown = JSON.parse(await f.text());
                const now = v.safeParse(GardenSchema, data);
                const old = now.success ? null : (await import('../platform/old')).fromOld(data, planYear());
                if (!now.success && !old) throw new Error('not a garden');
                open(old ? old.garden : now.output as Garden, 'opening a copy');
                const back = v.safeParse(v.object({ earlier: v.pipe(v.array(GardenSchema), v.maxLength(40)) }), data);
                if (back.success) back.output.earlier.forEach(keepYear);
                close();
                say(`Your garden is open.${old ? ` ${old.left.slice(0, 2).join(' ')}` : ''}`.trim(), 'good', { label: 'Undo', run: undo });
              } catch { setErr('That file is not a garden saved from here.'); }
            }} /></label>
          </div>
        </section>
        {(g.plantings.length > 0 || years.value.length > 0) && !isExample.value && <section>
          <h2>Year by year</h2>
          <p>This is your garden for {g.year}. When you start {g.year + 1}, your beds and everything that lives from year to year stay put, and {g.year} is kept to look back at.</p>
          <div class="row">
            <button type="button" onClick={() => { nextYear(); close(); say(`Welcome to ${garden.value.year}. Beds and perennials stayed; the rest is yours to plan.`, 'good', { label: 'Undo', run: undo }); }}>Plan {g.year + 1} in these beds</button>
            {years.value.slice(0, 6).map((y) => <button type="button" key={y.year} onClick={() => { lookAt(y); close(); }}>Look back at {y.year}</button>)}
          </div>
        </section>}
        <section>
          <h2>Start over</h2>
          <div class="row">
            <button type="button" onClick={() => { open(exampleGarden(planYear()), 'opening the example'); close(); say('This is the example garden.', 'plain', { label: 'Undo', run: undo }); }}>See the example</button>
            {!sure && <button type="button" onClick={() => { if (g.beds.length && !isExample.value) setSure(true); else clear(); }}>Start with bare grass</button>}
            {before.value && !sure && <button type="button" onClick={() => { const b = before.value!; open(b, 'bringing back a garden'); close(); say(`${b.name} is back, with ${b.beds.length} beds and ${b.plantings.length} plantings.`, 'good', { label: 'Undo', run: undo }); }}>Bring back {before.value.name === g.name ? 'my last garden' : before.value.name}</button>}
          </div>
          {sure && <div class="sure"><p>This clears {g.beds.length} {g.beds.length === 1 ? 'bed' : 'beds'} and everything planted in them. The garden you have now is kept, and you can bring it back from here.</p>
            <div class="row"><button type="button" class="do loud" onClick={clear}>Clear it</button><button type="button" onClick={() => setSure(false)}>Keep my garden</button></div></div>}
        </section>
        <section class="about"><p class="small">Weather and place names from <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>. Planting guidance from university extension services and the Royal Horticultural Society, named on each plant's card. GardenSync {APP_VERSION}.</p></section>
      </div>
    </dialog>
  );
}
