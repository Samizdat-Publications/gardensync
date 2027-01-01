// The yard shelf: every kind of bed, pot and tank people really own, in the sizes stores sell.
import { useRef } from 'preact/hooks';
import { bedFromPreset, BED_PRESETS, presetById, PROP_PRESETS, propFromPreset, type BedPreset, type PropPreset } from '../garden/catalog';
import { emptyGarden, exampleGarden } from '../garden/home';
import { newId, type Garden } from '../garden/model';
import { soilCubicFeet } from '../garden/shapes';
import { cap, ftIn, listWords, plural } from '../science/words';
import { calm, change, garden, held, isExample, open, picked, planYear, settled, step, type Held } from './store';
import type { Stage } from './stage';

const BASE = import.meta.env.BASE_URL;
const GROUPS = ['Raised beds', 'Metal', 'Pots and bags', 'In the ground'] as const;
const JUMPS = [['Raised', 'Raised beds'], ['Metal', 'Metal'], ['Pots', 'Pots and bags'], ['Ground', 'In the ground'], ['Yard', 'Around the yard']] as const;
const NAMES: Record<string, string> = { bucket: 'Bucket', 'clay-pot': 'Clay pot', 'big-pot': 'Planter', 'grow-bag': 'Grow bag', barrel: 'Barrel', 'window-box': 'Window box', 'stock-tank': 'Stock tank', 'round-tank': 'Round tank', row: 'Plot', 'planter-box': 'Planter box' };

export function bedName(g: Garden, preset: string): string {
  const stem = NAMES[preset] ?? 'Bed';
  const used = new Set(g.beds.map((b) => b.name));
  for (let i = 1; ; i++) { const n = `${stem} ${i}`; if (!used.has(n)) return n; }
}
export function holdBed(p: BedPreset, size: number): Held {
  const bed = bedFromPreset(p, size, { x: 0, y: 99999 }, newId('b'), bedName(garden.value, p.id));
  return { what: 'bed', preset: p.id, size, bed, moving: false };
}
export function holdProp(p: PropPreset): Held {
  return { what: 'prop', prop: propFromPreset(p, { x: 0, y: 99999 }, newId('o')), moving: false };
}

function Item({ stage, img, label, plain, on, make }: { stage: Stage; img: string; label: string; plain: string; on: boolean; make: () => Held }) {
  return (
    <button type="button" class={`bed-item${on ? ' on' : ''}`} aria-pressed={on}
      onPointerDown={(e) => stage.pick(make, e, on)}
      onClick={(e) => { if (e.detail !== 0) return; if (on) stage.drop(); else stage.take(make()); }}>
      <img src={`${BASE}art/beds/${img}.webp`} alt="" draggable={false} loading="lazy" decoding="async" />
      <i class="board" />
      <span class="bed-label">{label}</span>
      <span class="bed-plain">{plain}</span>
    </button>
  );
}

/** Said at the top of every shelf for as long as the garden on screen is the one we made. */
export function ExampleBar() {
  if (!isExample.value) return null;
  return (
    <div class="example-bar">
      <p>An example<span> garden. Play with it all you like.</span></p>
      <button type="button" class="do" onClick={() => { open({ ...emptyGarden(planYear(), garden.value.climate), north: garden.value.north }, 'starting your own'); step.value = 'beds'; }}>Start my own</button>
      <button type="button" class="plain-link" onClick={() => change('keeping this garden', { ...garden.value, name: 'My garden' })}>Keep <span>this one</span><i>it</i></button>
    </div>
  );
}

/** Everything already in the garden, as a list: quick to find, and the way in without a mouse. */
function Mine() {
  const s = settled.value;
  const sel = picked.value?.id;
  return (
    <ul class="mine">
      {[...s.beds.values()].map((b) => {
        const kinds = [...new Set((s.byBed.get(b.id) ?? []).map((p) => plural(p.crop.plant.name)))];
        return <li key={b.id}><button type="button" aria-pressed={sel === b.id} onClick={() => { picked.value = { kind: 'bed', id: b.id }; }}><img src={`${BASE}art/beds/${presetById(b.preset).id}.webp`} alt="" draggable={false} loading="lazy" decoding="async" /><b>{b.name}</b><span>{b.shape === 'round' ? `${ftIn(b.w)} across` : `${ftIn(b.w)} by ${ftIn(b.l)}`}{kinds.length ? `. ${cap(listWords(kinds.length > 4 ? [...kinds.slice(0, 3), `${kinds.length - 3} more`] : kinds))}` : '. Empty'}</span></button></li>;
      })}
      {s.garden.props.map((o) => <li key={o.id}><button type="button" aria-pressed={sel === o.id} onClick={() => { picked.value = { kind: 'prop', id: o.id }; }}><img src={`${BASE}art/beds/prop-${o.what === 'spigot' ? 'barrel' : o.what}.webp`} alt="" draggable={false} loading="lazy" decoding="async" /><b>{o.name}</b><span>{ftIn(o.w)}{o.l > 6 ? ` by ${ftIn(o.l)}` : ''}</span></button></li>)}
    </ul>
  );
}

export function BedsPanel({ stage }: { stage: Stage }) {
  const g = garden.value;
  const h = held.value;
  const empty = g.beds.length === 0;
  const preset = h?.what === 'bed' && !h.moving ? BED_PRESETS.find((p) => p.id === h.preset) : undefined;
  const list = useRef<HTMLDivElement>(null);
  const feet = g.beds.reduce((s, b) => s + soilCubicFeet(b), 0);
  return (
    <div class="panel-body beds">
      <nav class="shelf-top jumps" aria-label="Jump to">
        {JUMPS.map(([label, to]) => <button type="button" key={to} onClick={() => { const el = list.current!.querySelector<HTMLElement>(`[data-shelf="${to}"]`); if (el) list.current!.scrollTo({ top: list.current!.scrollTop + el.getBoundingClientRect().top - list.current!.getBoundingClientRect().top - 12, behavior: calm.value ? 'auto' : 'smooth' }); }}>{label}</button>)}
      </nav>
      <div class="scroll" ref={list}>
        <ExampleBar />
        {empty ? (
          <div class="welcome">
            <h1>Build your garden the way it really is</h1>
            <p>Drag a bed or a pot onto the grass. You can set every side to the inch once it is down.</p>
            <button type="button" class="plain-link" onClick={() => { open(exampleGarden(planYear()), 'opening the example'); step.value = 'plants'; stage.tour(); }}>Show me a finished garden first</button>
          </div>
        ) : (
          <p class="lead">{g.beds.length} {g.beds.length === 1 ? 'place' : 'places'} to plant, holding {feet < 3 ? feet.toFixed(1) : Math.round(feet)} cubic feet of soil. {g.plantings.length === 0 && <button type="button" class="plain-link" onClick={() => { step.value = 'plants'; }}>Start planting</button>}</p>
        )}
        {!empty && <Mine />}
        {GROUPS.map((gr) => (
          <section key={gr} data-shelf={gr}>
            <h2>{gr}</h2>
            <div class="bed-shelf">
              {BED_PRESETS.filter((p) => p.group === gr).map((p) => (
                <Item key={p.id} stage={stage} img={p.id} label={p.label} plain={p.plain} on={h?.what === 'bed' && h.preset === p.id && !h.moving} make={() => holdBed(p, p.usual ?? 0)} />
              ))}
            </div>
          </section>
        ))}
        <section data-shelf="Around the yard">
          <h2>Around the yard</h2>
          <p class="small">Put in anything tall. Its shade is worked out for every plant near it.</p>
          <div class="bed-shelf">
            {PROP_PRESETS.map((p) => (
              <Item key={p.what} stage={stage} img={`prop-${p.what}`} label={p.label} plain={p.plain} on={h?.what === 'prop' && h.prop.what === p.what && !h.moving} make={() => holdProp(p)} />
            ))}
          </div>
        </section>
      </div>
      {h && h.what !== 'plant' && !h.moving && (
        <div class="in-hand">
          <div><b>{preset ? preset.label : h.what === 'prop' ? h.prop.name : ''}</b><span>{preset ? 'Pick the size you have, then tap the grass where it goes. Any other size can be set to the inch once it is down.' : 'Tap the grass where it goes. You can set its size once it is down.'}</span></div>
          {preset && h.what === 'bed' && <div class="sizes">
            {preset.sizes.map((s, i) => (
              <button type="button" key={s.label} aria-pressed={h.size === i} onClick={() => { const n = holdBed(preset, i); if (n.what === 'bed') held.value = { ...n, bed: { ...n.bed, x: h.bed.x, y: h.bed.y, id: h.bed.id } }; }}>{s.label}</button>
            ))}
          </div>}
          <div class="in-hand-do"><button type="button" class="do" onClick={() => stage.setDown()}>Set it down for me</button><button type="button" class="back" onClick={() => stage.drop()}>Put it back</button></div>
        </div>
      )}
    </div>
  );
}
