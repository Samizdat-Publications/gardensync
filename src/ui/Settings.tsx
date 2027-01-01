// Where the garden is, which way it faces, and keeping a copy of it.
import { useEffect, useRef, useState } from 'preact/hooks';
import * as v from 'valibot';
import { toIso } from '../domain/dates';
import { eastCanton, emptyGarden, exampleGarden } from '../garden/home';
import { GardenSchema } from '../garden/model';
import { searchPlaces, type PlaceHit } from '../platform/openmeteo';
import { fetchTown } from '../platform/town';
import { dayWords } from '../science/words';
import { dayFromParts } from '../domain/dates';
import { Icon } from './parts';
import { fromV8 } from '../platform/v8';
import { change, dialog, garden, nextYear, open, planYear, say, step, today, undo } from './store';

const md = (s: string | null) => (s ? dayWords(dayFromParts(2001, +s.slice(0, 2), +s.slice(3))) : null);

export function Settings() {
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
  const pick = async (p: PlaceHit) => {
    setErr(null);
    setBusy(p.name);
    try {
      const near = eastCanton().place!;
      const town = Math.hypot(p.lat - near.lat, p.lon - near.lon) < 0.12 ? { ...eastCanton(), place: { ...eastCanton().place!, name: p.name } } : await fetchTown(p, toIso(today.value));
      change('moving to a new town', { ...garden.value, climate: town });
      setQ('');
      setHits([]);
      say(`Every date is now worked out for ${p.name}.`, 'good');
    } catch {
      setErr(`The weather records for ${p.name} did not come through. Try again in a minute.`);
    }
    setBusy(null);
  };
  const close = () => { dialog.value = null; };
  return (
    <dialog ref={ref} class="sheet" onClose={close} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div class="sheet-in">
        <header><h1>Your garden's place</h1><button type="button" class="round" aria-label="Close" onClick={close}><Icon n="close" /></button></header>
        <section>
          <p>Dates come from 30 years of weather in <b>{c.place?.name ?? 'your town'}{c.place?.region ? `, ${c.place.region}` : ''}</b>.
            {c.lastFrost.p50 && <> Half of all years the last spring frost is over by {md(c.lastFrost.p50)}; nine years in ten, by {md(c.lastFrost.p90)}. Fall frost usually comes around {md(c.firstFrost.p50)}.</>}
            {c.zone && <> That is zone {c.zone}.</>}</p>
          <label class="find"><Icon n="search" size={20} /><input type="search" placeholder="Move to another town" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          {busy && <p class="lead">Reading 30 years of weather for {busy}…</p>}
          {err && <p class="why no">{err}</p>}
          {hits.length > 0 && !busy && <ul class="hits">{hits.map((h) => <li key={h.id ?? `${h.lat}${h.lon}`}><button type="button" onClick={() => void pick(h)}>{h.name}<span>{[h.region, h.country].filter(Boolean).join(', ')}</span></button></li>)}</ul>}
        </section>
        <section>
          <h2>Which way is north?</h2>
          <p>Stand where you look at your garden from, and use the compass on your phone. Shade depends on it.</p>
          <div class="compass">
            <div class="dial" style={{ transform: `rotate(${-g.north}deg)` }} aria-hidden="true"><i /><b>N</b></div>
            <label>The far side of my garden faces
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
              a.href = URL.createObjectURL(new Blob([JSON.stringify(garden.value)], { type: 'application/json' }));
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
                const old = fromV8(data);
                open(old ? old.garden : v.parse(GardenSchema, data), 'opening a copy');
                close();
                say('Your garden is open.', 'good', { label: 'Undo', run: undo });
              } catch { setErr('That file is not a garden saved from here.'); }
            }} /></label>
          </div>
        </section>
        <section>
          <h2>Start over</h2>
          <div class="row">
            <button type="button" onClick={() => { nextYear(); close(); say(`Welcome to ${garden.value.year}. Beds and perennials stayed; the rest is yours to plan.`, 'good', { label: 'Undo', run: undo }); }}>Plan {g.year + 1} in these beds</button>
            <button type="button" onClick={() => { open(exampleGarden(planYear()), 'opening the example'); close(); say('This is the example garden.', 'plain', { label: 'Undo', run: undo }); }}>See the example</button>
            <button type="button" onClick={() => { open({ ...emptyGarden(planYear(), g.climate), north: g.north }, 'starting with bare grass'); step.value = 'beds'; close(); say('Bare grass.', 'plain', { label: 'Undo', run: undo }); }}>Bare grass</button>
          </div>
        </section>
      </div>
    </dialog>
  );
}
