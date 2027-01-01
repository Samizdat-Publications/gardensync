// Where the garden is, which way it faces, and keeping a copy of it.
import { useEffect, useRef, useState } from 'preact/hooks';
import * as v from 'valibot';
import { toIso } from '../domain/dates';
import { eastCanton, emptyGarden, exampleGarden } from '../garden/home';
import { GardenSchema, type Garden, type Town } from '../garden/model';
import { searchPlaces, type PlaceHit } from '../platform/openmeteo';
import { fetchTown } from '../platform/town';
import { dayWords } from '../science/words';
import { dayFromParts } from '../domain/dates';
import { Icon } from './parts';
import { before, change, dialog, garden, isExample, keepYear, nextYear, open, planYear, say, step, today, undo, years } from './store';

const md = (s: string | null) => (s ? dayWords(dayFromParts(2001, +s.slice(0, 2), +s.slice(3))) : null);

/** What a move does to the plan, in days anybody can picture. */
function movedWords(a: Town, b: Town, name: string): string {
  const n = (s: string | null) => (s ? dayFromParts(2001, +s.slice(0, 2), +s.slice(3)) : null);
  const was = n(a.lastFrost.p90), is = n(b.lastFrost.p90);
  if (is === null) return `Every date is now worked out for ${name}, where frost is rare.`;
  const d = was === null ? 0 : is - was;
  const shift = Math.abs(d) < 2 ? 'Spring comes at about the same time there.' : `Spring jobs moved about ${Math.abs(d) < 12 ? `${Math.abs(d)} days` : `${Math.round(Math.abs(d) / 7)} weeks`} ${d > 0 ? 'later' : 'earlier'}.`;
  return `Every date is now worked out for ${name}. ${shift} The last frost is nearly always over by ${md(b.lastFrost.p90)}.`;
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
  const pick = async (p: PlaceHit) => {
    setErr(null);
    setBusy(p.name);
    try {
      const near = eastCanton().place!;
      const town = Math.hypot(p.lat - near.lat, p.lon - near.lon) < 0.12 ? { ...eastCanton(), place: { ...eastCanton().place!, name: p.name } } : await fetchTown(p, toIso(today.value));
      change('moving to a new town', { ...garden.value, climate: town });
      setQ('');
      setHits([]);
      say(movedWords(c, town, p.name), 'good');
    } catch {
      setErr(`The weather records for ${p.name} did not come through. Try again in a minute.`);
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
            {c.lastFrost.p50 && <> The last spring frost is over by {md(c.lastFrost.p90)} in nine years out of ten, and the first fall frost usually comes around {md(c.firstFrost.p50)}.</>}
            {c.zone && <> On a plant tag, look for zone {c.zone.replace(/[ab]$/, '')} or lower.</>}</p>
          <label class="find"><Icon n="search" size={20} /><input type="search" placeholder="Move to another town" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          {busy && <p class="lead">Reading 30 years of weather for {busy}…</p>}
          {err && <p class="why no">{err}</p>}
          {hits.length > 0 && !busy && <ul class="hits">{hits.map((h) => <li key={h.id ?? `${h.lat}${h.lon}`}><button type="button" onClick={() => void pick(h)}>{h.name}<span>{[h.region, h.country].filter(Boolean).join(', ')}</span></button></li>)}</ul>}
        </section>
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
        <section>
          <h2>Start over</h2>
          <div class="row">
            <button type="button" onClick={() => { nextYear(); close(); say(`Welcome to ${garden.value.year}. Beds and perennials stayed; the rest is yours to plan.`, 'good', { label: 'Undo', run: undo }); }}>Plan {g.year + 1} in these beds</button>
            <button type="button" onClick={() => { open(exampleGarden(planYear()), 'opening the example'); close(); say('This is the example garden.', 'plain', { label: 'Undo', run: undo }); }}>See the example</button>
            {!sure && <button type="button" onClick={() => { if (g.beds.length && !isExample.value) setSure(true); else clear(); }}>Start with bare grass</button>}
            {before.value && !sure && <button type="button" onClick={() => { const b = before.value!; open(b, 'bringing back a garden'); close(); say(`${b.name} is back, with ${b.beds.length} beds and ${b.plantings.length} plantings.`, 'good', { label: 'Undo', run: undo }); }}>Bring back {before.value.name === g.name ? 'my last garden' : before.value.name}</button>}
          </div>
          {sure && <div class="sure"><p>This clears {g.beds.length} {g.beds.length === 1 ? 'bed' : 'beds'} and everything planted in them. The garden you have now is kept, and you can bring it back from here.</p>
            <div class="row"><button type="button" class="do loud" onClick={clear}>Clear it</button><button type="button" onClick={() => setSure(false)}>Keep my garden</button></div></div>}
        </section>
      </div>
    </dialog>
  );
}
