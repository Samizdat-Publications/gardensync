// The plant shelf: everything stands on nursery boards at its real relative height. Take one and
// carry it to a bed.
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { newPlanting } from '../garden/home';
import { allCrops, crop, type Crop } from '../science/body';
import { bestSpot, helperIdeas, startPatch, type HelperIdea } from '../science/suggest';
import { heightWords } from '../science/words';
import { Fig, Icon } from './parts';
import { garden, held, hint, picked, say, settled, showDay, highSummer, type Held } from './store';
import type { Stage } from './stage';

type Kind = 'vegetable' | 'herb' | 'fruit' | 'flower';
export const shelfKind = signal<Kind>('vegetable');
const KINDS: { id: Kind; label: string }[] = [{ id: 'vegetable', label: 'Vegetables' }, { id: 'herb', label: 'Herbs' }, { id: 'fruit', label: 'Fruit' }, { id: 'flower', label: 'Flowers' }];
/** The ones most people came for stand at the front. */
const FRONT = ['tomato', 'pepper', 'cucumber', 'lettuce', 'bush-bean', 'zucchini', 'carrot', 'onion', 'pea', 'kale', 'potato', 'spinach', 'pole-bean', 'broccoli', 'radish', 'beet', 'garlic', 'hot-pepper', 'basil', 'parsley', 'cilantro', 'chives', 'dill', 'thyme', 'strawberry', 'raspberry', 'blueberry', 'melon', 'marigold', 'zinnia', 'sweet-alyssum', 'nasturtium', 'borage', 'sunflower', 'cosmos', 'calendula'];
const rank = (id: string) => { const i = FRONT.indexOf(id); return i < 0 ? 99 : i; };

export function take(stage: Stage, c: Crop, e?: PointerEvent): void {
  const { w, l } = startPatch(c, null);
  const planting = newPlanting(c.id, 'yard', 0, 99999, w, l, garden.value.year);
  const h: Held = { what: 'plant', plantId: c.id, planting, over: null, verdict: null, moving: false };
  stage.take(h, e);
}
/** How tall to draw a plant on the shelf: real differences, gently squeezed so a radish still shows. */
const shelfSize = (c: Crop) => 46 + 54 * Math.sqrt(Math.min(84, c.body.heightIn) / 84);

export function Plantling({ c, stage, note }: { c: Crop; stage: Stage; note?: string }) {
  const h = held.value;
  const on = h?.what === 'plant' && h.plantId === c.id;
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <button type="button" class={`plantling${on ? ' on' : ''}`} aria-pressed={on} title={`${heightWords(c.body.heightIn)} tall, ${heightWords(c.body.spreadIn)} across`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        start.current = { x: e.clientX, y: e.clientY };
        if (e.pointerType === 'mouse') { e.preventDefault(); if (!on) take(stage, c, e); else stage.drop(); }
      }}
      onPointerMove={(e) => {
        // A finger pulled sideways out of the shelf takes the plant along; up and down still scrolls.
        if (e.pointerType === 'mouse' || !start.current || held.value) return;
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 12) { e.currentTarget.releasePointerCapture?.(e.pointerId); take(stage, c, e); }
      }}
      onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}
      onClick={(e) => { const p = (e as unknown as PointerEvent).pointerType; if (p !== 'mouse') { if (on) stage.drop(); else take(stage, c); } }}>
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
    setIdeas(null);
    const t = setTimeout(() => setIdeas(helperIdeas(s)), 30);
    return () => clearTimeout(t);
  }, [s]);
  if (!s.planted.size) return <p class="lead">Plant some vegetables first. Then this shelf tells you which flowers would help them, and where each one should go.</p>;
  if (!ideas) return <p class="lead">Looking at what you have planted…</p>;
  if (!ideas.length) return <p class="lead">Your garden is well looked after: everything that needs bees has them. Add flowers anywhere you like.</p>;
  return (
    <div class="helpers">
      <h2>What would help your garden most</h2>
      {ideas.map((i) => {
        const bed = s.beds.get(i.planting.bedId);
        return (
          <article key={i.key} onPointerEnter={() => { hint.value = i.planting; }} onPointerLeave={() => { hint.value = null; }}>
            <span class="helper-fig"><Fig id={i.plantId} size={100} /></span>
            <div>
              <h3>{i.title}</h3>
              <p>{i.why}</p>
              <p class="proof">{i.evidence === 'tested' ? 'Backed by field trials' : 'Garden lore, never proven'}{i.url && <>. <a href={i.url} target="_blank" rel="noopener noreferrer">Source</a></>}</p>
              <button type="button" class="do" onClick={() => { hint.value = null; stage.plant(i.planting, i.verdict, false); picked.value = { kind: 'plant', id: i.planting.id }; showDay(highSummer.value); }}>Plant it in {bed?.name ?? 'the bed'}</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function PlantsPanel({ stage }: { stage: Stage }) {
  const [q, setQ] = useState('');
  const kind = shelfKind.value;
  const all = useMemo(() => allCrops().sort((a, b) => rank(a.id) - rank(b.id) || a.plant.name.localeCompare(b.plant.name)), []);
  const find = q.trim().toLowerCase();
  const list = all.filter((c) => (find ? `${c.plant.name} ${c.plant.latin} ${c.plant.family} ${c.id}`.toLowerCase().includes(find) : c.plant.category === kind));
  const h = held.value;
  const c = h?.what === 'plant' ? crop(h.plantId) : null;
  return (
    <div class="panel-body plants">
      <div class="shelf-top">
        <label class="find"><Icon n="search" size={20} /><input type="search" placeholder="Find a plant" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        {!find && (
          <div class="kinds" role="tablist" aria-label="Kind of plant">
            {KINDS.map((k) => <button type="button" role="tab" aria-selected={k.id === kind} key={k.id} onClick={() => { shelfKind.value = k.id; }}>{k.label}</button>)}
          </div>
        )}
      </div>
      <div class="scroll">
        {garden.value.beds.length === 0 && <p class="lead">You need somewhere to plant first. Put down a bed or a pot under Beds.</p>}
        {!find && kind === 'flower' && <Helpers stage={stage} />}
        {!find && kind === 'flower' && <h2 class="shelf-head">All the flowers</h2>}
        <div class="shelf">
          {list.map((x) => <Plantling key={x.id} c={x} stage={stage} />)}
        </div>
        {list.length === 0 && <p class="lead">Nothing by that name here yet. Try a plainer one: squash, bean, pepper.</p>}
      </div>
      {c && h?.what === 'plant' && (
        <div class="in-hand">
          <div><b>{c.plant.name}</b><span>Grows {heightWords(c.body.heightIn)} tall and {heightWords(c.body.spreadIn)} across. Wants {c.body.sunHours.good} hours of sun{c.body.sunHours.min < c.body.sunHours.good - 1 ? `, gets by on ${c.body.sunHours.min}` : ''}.</span></div>
          <button type="button" class="do" disabled={!garden.value.beds.length} onClick={() => {
            const b = bestSpot(settled.value, c);
            if (!b) { say(`There is no good spot left for ${c.plant.name.toLowerCase()}. Add a bed, or make room.`, 'no'); return; }
            stage.drop();
            stage.plant(b.planting, b.verdict, false);
            picked.value = { kind: 'plant', id: b.planting.id };
          }}>Put it in the best spot</button>
        </div>
      )}
    </div>
  );
}
