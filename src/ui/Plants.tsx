// The plant shelf: everything stands on nursery boards at its real relative height. Take one and
// carry it to a bed.
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { newPlanting } from '../garden/home';
import { patchGrid } from '../garden/site';
import { allCrops, crop, type Crop } from '../science/body';
import { repeats } from '../science/rotation';
import { bestSpot, helperIdeas, startPatch, whyNowhere, type HelperIdea } from '../science/suggest';
import { timed, tooLate } from '../science/timing';
import { partsFromDay } from '../domain/dates';
import { dayWords, heightWords, lower, plural } from '../science/words';
import { ExampleBar } from './Beds';
import { Fig, Icon, Plain } from './parts';
import { change, day, garden, held, hint, isExample, picked, say, settled, showDay, highSummer, sore, today, undo, type Held } from './store';
import type { Stage } from './stage';

type Kind = 'vegetable' | 'herb' | 'fruit' | 'flower';
export const shelfKind = signal<Kind>('vegetable');
const KINDS: { id: Kind; label: string }[] = [{ id: 'vegetable', label: 'Vegetables' }, { id: 'herb', label: 'Herbs' }, { id: 'fruit', label: 'Fruit' }, { id: 'flower', label: 'Flowers' }];
/** The ones most people came for stand at the front. */
const FRONT = ['tomato', 'pepper', 'cucumber', 'lettuce', 'bush-bean', 'zucchini', 'carrot', 'onion', 'pea', 'kale', 'potato', 'spinach', 'pole-bean', 'broccoli', 'radish', 'beet', 'garlic', 'hot-pepper', 'basil', 'parsley', 'cilantro', 'chives', 'dill', 'thyme', 'strawberry', 'raspberry', 'blueberry', 'melon', 'marigold', 'zinnia', 'sweet-alyssum', 'nasturtium', 'borage', 'sunflower', 'cosmos', 'calendula'];
const rank = (id: string) => { const i = FRONT.indexOf(id); return i < 0 ? 99 : i; };

function inHand(c: Crop): Held {
  const { w, l } = startPatch(c, null);
  const planting = timed(newPlanting(c.id, 'yard', 0, 99999, w, l, garden.value.year), garden.value);
  return { what: 'plant', plantId: c.id, planting, over: null, verdict: null, moving: false };
}
/** How tall to draw a plant on the shelf: real differences, gently squeezed so a radish still shows. */
const shelfSize = (c: Crop) => 46 + 54 * Math.sqrt(Math.min(84, c.body.heightIn) / 84);

export function Plantling({ c, stage, note }: { c: Crop; stage: Stage; note?: string }) {
  const h = held.value;
  const on = h?.what === 'plant' && h.plantId === c.id;
  return (
    <button type="button" class={`plantling${on ? ' on' : ''}`} aria-pressed={on} title={`${heightWords(c.body.heightIn)} tall, ${heightWords(c.body.spreadIn)} across`}
      onPointerDown={(e) => stage.pick(() => inHand(c), e, on)}
      onClick={(e) => { if (e.detail !== 0) return; if (on) { stage.drop(); return; } stage.take(inHand(c)); setTimeout(() => document.querySelector<HTMLElement>('.in-hand-do button:not([hidden]):not(:disabled)')?.focus()); }}>
      <span class="stand"><Fig id={c.id} size={shelfSize(c)} /></span>
      <span class="board" />
      <span class="plant-name">{c.plant.name}</span>
      {note && <span class="plant-note">{note}</span>}
    </button>
  );
}

export function Helpers({ stage }: { stage: Stage }) {
  const s = settled.value;
  const [ideas, setIdeas] = useState<HelperIdea[] | null>(null);
  useEffect(() => {
    // The old answers stay up until the new ones are in, so the list does not jump under your finger.
    const t = setTimeout(() => setIdeas(helperIdeas(s)), 30);
    return () => clearTimeout(t);
  }, [s]);
  if (!s.planted.size) return null;
  if (!ideas) return <p class="lead">Looking at what you have planted…</p>;
  if (!ideas.length) return <p class="lead">Your garden is well looked after: everything that needs bees has them, and the pests have enemies. Add flowers anywhere you like.</p>;
  return (
    <div class="helpers">
      <h2>What would help your garden most</h2>
      <p class="small">Flowers bring the bees that set fruit on squash, cucumbers and beans, and the insects that eat pests.</p>
      {ideas.map((i) => {
        const bed = s.beds.get(i.planting.bedId);
        return (
          <article key={i.key} onPointerEnter={() => { hint.value = i.planting; }} onPointerLeave={() => { hint.value = null; }}>
            <span class="helper-fig"><Fig id={i.plantId} size={100} /></span>
            <div>
              <h3>{i.title}</h3>
              <p><Plain text={i.why} /></p>
              <p class="proof">{i.evidence === 'tested' ? 'Backed by research' : 'Garden lore, never proven'}{i.url && <>. <a href={i.url} target="_blank" rel="noopener noreferrer">Source</a></>}</p>
              <button type="button" class="do" onClick={() => { hint.value = null; stage.plant(i.planting, i.verdict, false); picked.value = { kind: 'plant', id: i.planting.id }; showDay(highSummer.value); }}>Plant it in {bed?.name ?? 'the bed'}</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** What is standing where it will not do well, why, and a way out. */
function Sore({ stage }: { stage: Stage }) {
  const all = sore.value, s = settled.value;
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  // Two plants too close together are one thing to sort out, not two.
  const list: typeof all = [];
  for (const t of all) {
    const who = new Set(t.verdict.blocks.flatMap((b) => b.who));
    if (!list.some((o) => who.has(o.planting) && o.verdict.blocks.some((b) => b.who.includes(t.planting)))) list.push(t);
  }
  if (!list.length || isExample.value) return null;
  const sort = async () => {
    setBusy(true);
    const g = garden.value;
    try {
      const { tidy } = await import('../science/tidy');
      const r = await tidy(g, () => new Promise((ok) => setTimeout(ok)));
      if (garden.value !== g) return;
      const left = r.stuck.length ? ` ${r.stuck.length === 1 ? 'One has' : `${r.stuck.length} have`} no room anywhere. Add a bed, or take ${r.stuck.length === 1 ? 'it' : 'them'} out.` : '';
      if (!r.moved.length) { say(`There is no better spot to be had.${left}`, 'no'); return; }
      change('finding better spots', r.garden);
      picked.value = null;
      showDay(highSummer.value);
      stage.whole();
      say(`${r.moved.length === 1 ? 'One planting moved to a better spot' : `${r.moved.length} plantings moved to better spots`}.${left}`, 'good', { label: 'Undo', run: undo });
    } finally { setBusy(false); }
  };
  return (
    <section class="sore" aria-label="Plants in the wrong spot">
      <h2>{list.length === 1 ? 'One plant needs a better spot' : `${list.length} plants need a better spot`}</h2>
      <ul>
        {(open ? list : list.slice(0, 3)).map((t) => {
          const p = s.planted.get(t.planting);
          return p && <li key={t.planting}><button type="button" onClick={() => { picked.value = { kind: 'plant', id: t.planting }; }}><span class="sore-fig"><Fig id={p.crop.id} /></span><span><b>{p.planting.variety ? `${p.planting.variety} ${lower(p.crop.plant.name)}` : p.crop.plant.name}</b><small>{p.bed.name}. {t.verdict.blocks[0]!.short ?? t.verdict.blocks[0]!.text}</small></span></button></li>;
        })}
      </ul>
      <div class="row"><button type="button" class="do loud" disabled={busy} onClick={() => void sort()}>{busy ? 'Finding room…' : list.length === 1 ? 'Find it a better spot' : 'Find them better spots'}</button>{list.length > 3 && <button type="button" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${list.length}`}</button>}</div>
    </section>
  );
}

export function PlantsPanel({ stage }: { stage: Stage }) {
  const [q, setQ] = useState('');
  // Found, and planted: the whole shelf is wanted again.
  const had = useRef(0);
  const size = garden.value.plantings.length;
  useEffect(() => { if (size > had.current && q) setQ(''); had.current = size; }, [size]);
  const kind = shelfKind.value;
  const all = useMemo(() => allCrops().sort((a, b) => rank(a.id) - rank(b.id) || a.plant.name.localeCompare(b.plant.name)), []);
  const find = q.trim().toLowerCase();
  const list = all.filter((c) => (find ? `${c.plant.name} ${c.plant.latin} ${c.plant.family} ${c.id}`.toLowerCase().includes(find) : c.plant.category === kind));
  const h = held.value;
  const c = h?.what === 'plant' ? crop(h.plantId) : null;
  const grid = c && h?.what === 'plant' ? patchGrid(h.planting.w, h.planting.l, h.planting.spacing ?? c.body.spacingIn) : null, many = grid ? grid.nx * grid.ny : 1;
  const again = h?.what === 'plant' && garden.value.beds.some((b) => repeats(b, h.planting) !== null);
  const late = h?.what === 'plant' ? tooLate(h.planting, garden.value) : null;
  const gone = useMemo(() => new Set(garden.value.year > partsFromDay(today.value).year ? [] : all.filter((x) => tooLate(newPlanting(x.id, 'yard', 0, 0, 12, 12, garden.value.year), garden.value) !== null).map((x) => x.id)), [garden.value.climate, garden.value.year, today.value]);
  return (
    <div class="panel-body plants">
      <div class="shelf-top">
        <label class="find"><Icon n="search" size={20} /><input type="search" placeholder="Find a plant" value={q} onInput={(e) => setQ(e.currentTarget.value)} />{q && <button type="button" class="round" aria-label="Clear" onClick={() => setQ('')}><Icon n="close" size={18} /></button>}</label>
        {!find && (
          <div class="kinds" role="tablist" aria-label="Kind of plant">
            {KINDS.map((k) => <button type="button" role="tab" aria-selected={k.id === kind} key={k.id} onClick={() => { shelfKind.value = k.id; }}>{k.label}</button>)}
          </div>
        )}
      </div>
      <div class="scroll">
        <ExampleBar />
        {garden.value.beds.length === 0 && <p class="lead">You need somewhere to plant first. Put down a bed or a pot under Beds.</p>}
        {!find && <Sore stage={stage} />}
        {!find && kind === 'flower' && <Helpers stage={stage} />}
        {!find && kind === 'flower' && settled.value.planted.size > 0 && <h2 class="shelf-head">All the flowers</h2>}
        <div class="shelf">
          {list.map((x) => <Plantling key={x.id} c={x} stage={stage} {...(gone.has(x.id) ? { note: 'Too late this year' } : {})} />)}
        </div>
        {!find && kind === 'flower' && !settled.value.planted.size && <p class="lead after">Once you have vegetables in, this shelf also tells you which flowers would help them most, and where to put each one.</p>}
        {list.length === 0 && <p class="lead">Nothing by that name here yet. Try a plainer one: squash, bean, pepper.</p>}
      </div>
      {c && h?.what === 'plant' && (
        <div class="in-hand">
          <div><b>{h.planting.w * h.planting.l > 0 && many > 1 ? `${c.plant.name}, ${many} at a time` : c.plant.name}</b><span>Grows {heightWords(c.body.heightIn)} tall and {heightWords(c.body.spreadIn)} across. Wants {c.body.sunHours.good} hours of sun{c.body.sunHours.min < c.body.sunHours.good - 1 ? `, gets by on ${c.body.sunHours.min}` : ''}.{Math.abs(day.value - today.value) > 20 && ` The garden shows ${dayWords(day.value)}, when ${plural(c.plant.name)} are full grown.`}</span></div>
          {late !== null ? <p class="too-late"><Icon n="calendar" size={20} />Too late to start this year. The next good day is {dayWords(late)}{partsFromDay(late).year > garden.value.year + 1 ? `, ${partsFromDay(late).year}` : ''}.</p> : garden.value.beds.length > 0 && <p class="fit-key"><span><i class="good" />Good spot</span>{again && <span><i class="again" />Family grew here last year</span>}<span><i class="later" />Free later on</span><span><i class="bad" />Not here</span></p>}
          <div class="in-hand-do"><button type="button" class="do" disabled={!garden.value.beds.length} hidden={late !== null} onClick={() => {
            const b = bestSpot(settled.value, c);
            if (!b) { say(whyNowhere(settled.value, c), 'no'); return; }
            stage.drop();
            stage.plant(b.planting, b.verdict, false);
            picked.value = { kind: 'plant', id: b.planting.id };
          }}>Put it in the best spot</button><button type="button" class="back" onClick={() => stage.drop()}>Put it back</button></div>
        </div>
      )}
    </div>
  );
}
