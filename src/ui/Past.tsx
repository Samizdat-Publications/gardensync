// An earlier year, kept whole. You can walk round it and slide through its calendar, and nothing in it
// can be changed.
import { siteOf, type Planted } from '../garden/site';
import { crop } from '../science/body';
import { dayWords, plural, cap } from '../science/words';
import { totals, totalWords } from '../science/log';
import { garden, looking, lookAt } from './store';
import { Fig } from './parts';

/** Three squares of peas sown on the same day are one line, not three. */
function alike(list: Planted[]): { p: Planted; n: number }[] {
  const m = new Map<string, { p: Planted; n: number }>();
  for (const p of list) {
    const k = [p.crop.id, p.planting.variety ?? '', p.life.in, p.life.out].join('|'), was = m.get(k);
    if (was) was.n += p.at.length; else m.set(k, { p, n: p.at.length });
  }
  return [...m.values()];
}
export function PastPanel() {
  const g = looking.value;
  if (!g) return null;
  const s = siteOf(g), got = totals(g), crops = [...new Set(g.picked.map((e) => e.plantId))].sort((a, b) => got.get(b)!.oz - got.get(a)!.oz);
  const beds = [...s.beds.values()].map((b) => ({ b, list: (s.byBed.get(b.id) ?? []).filter((p) => p.at.length).sort((a, c) => a.life.in - c.life.in) })).filter((x) => x.list.length);
  return (
    <div class="panel-body year">
      <div class="scroll past">
        <h1>Your garden in {g.year}</h1>
        <p class="lead">Kept the way you left it. Slide the ruler to see any day of it again.</p>
        <button type="button" class="do" onClick={() => lookAt(null)}>Back to {garden.value.year}</button>
        {crops.length > 0 && (
          <section class="month"><h2>What you picked</h2>
            <ul class="lines">{crops.map((id) => <li key={id}><div><i class="line-fig"><Fig id={id} /></i><b>{cap(crop(id)?.plant.name ?? id)}</b><em>{totalWords(id, got.get(id)!)}</em>
              <span>{[...s.beds.values()].filter((b) => got.has(`${id}|${b.id}`)).map((b) => `${totalWords(id, got.get(`${id}|${b.id}`)!)} from ${b.name}`).join(', ')}</span></div></li>)}</ul>
          </section>
        )}
        {beds.map(({ b, list }) => (
          <section class="month" key={b.id}><h2>{b.name}</h2>
            <ul class="lines">{alike(list).map(({ p, n }) => (
              <li key={p.planting.id}><div><i class="line-fig"><Fig id={p.crop.id} /></i><b>{n > 1 ? `${n} ${plural(p.crop.plant.name)}` : cap(p.crop.plant.name)}{p.planting.variety ? `, ${p.planting.variety}` : ''}</b><em /><span>{p.life.perennial ? 'Stays from year to year' : `${dayWords(p.life.in)}${p.life.out ? ` to ${dayWords(p.life.out)}` : ''}`}</span></div></li>
            ))}</ul>
          </section>
        ))}
        {!beds.length && <p class="lead">Nothing was planted that year.</p>}
      </div>
    </div>
  );
}
