// An earlier year, kept whole. You can walk round it and slide through its calendar, and nothing in it
// can be changed.
import { siteOf } from '../garden/site';
import { dayWords, plural, cap } from '../science/words';
import { garden, looking, lookAt } from './store';
import { Fig } from './parts';

export function PastPanel() {
  const g = looking.value;
  if (!g) return null;
  const s = siteOf(g);
  const beds = [...s.beds.values()].map((b) => ({ b, list: (s.byBed.get(b.id) ?? []).filter((p) => p.at.length).sort((a, c) => a.life.in - c.life.in) })).filter((x) => x.list.length);
  return (
    <div class="panel-body year">
      <div class="scroll past">
        <h1>Your garden in {g.year}</h1>
        <p class="lead">Kept the way you left it. Slide the ruler to see any day of it again.</p>
        <button type="button" class="do" onClick={() => lookAt(null)}>Back to {garden.value.year}</button>
        {beds.map(({ b, list }) => (
          <section class="month" key={b.id}><h2>{b.name}</h2>
            <ul class="lines">{list.map((p) => (
              <li key={p.planting.id}><div><i class="line-fig"><Fig id={p.crop.id} /></i><b>{p.at.length > 1 ? `${p.at.length} ${plural(p.crop.plant.name)}` : cap(p.crop.plant.name)}{p.planting.variety ? `, ${p.planting.variety}` : ''}</b><em /><span>{p.life.perennial ? 'Stays from year to year' : `${dayWords(p.life.in)}${p.life.out ? ` to ${dayWords(p.life.out)}` : ''}`}</span></div></li>
            ))}</ul>
          </section>
        ))}
        {!beds.length && <p class="lead">Nothing was planted that year.</p>}
      </div>
    </div>
  );
}
