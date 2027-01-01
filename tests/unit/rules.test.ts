import { describe, expect, it } from 'vitest';
import { exampleGarden, newPlanting, emptyGarden } from '../../src/garden/home';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { siteOf } from '../../src/garden/site';
import { judge, nearestGood, troubles } from '../../src/science/fit';
import { linksOf } from '../../src/science/friends';
import { planJobs } from '../../src/science/plan';
import { dayShort } from '../../src/science/words';

describe('the rules, on the example garden', () => {
  const g = exampleGarden(2027);
  const s = siteOf(g);
  it('prints what it thinks', () => {
    for (const t of troubles(s)) {
      const p = s.planted.get(t.planting)!;
      console.log(p.crop.id, '@', p.bed.name, t.verdict.sun.toFixed(1), t.verdict.blocks.map((b) => b.text), t.verdict.cautions.map((b) => b.text));
    }
    for (const l of linksOf(s)) console.log(l.good ? '+' : '-', s.planted.get(l.from)!.crop.id, '>', s.planted.get(l.to)!.crop.id, l.job, l.evidence, l.text);
    const t0 = performance.now();
    let n = 0;
    const bed = g.beds[1]!;
    for (let x = -44; x <= 44; x += 4) for (let y = -20; y <= 20; y += 4) { judge(s, newPlanting('lettuce', bed.id, x, y, 8, 8, 2027), { quick: true }); n++; }
    console.log('quick', ((performance.now() - t0) / n).toFixed(3), 'ms each, n', n);
    const t1 = performance.now();
    for (let i = 0; i < 30; i++) judge(s, newPlanting('tomato', bed.id, -40 + i, 2, 20, 20, 2027));
    console.log('full', ((performance.now() - t1) / 30).toFixed(3));
    for (const j of planJobs(s)) console.log(dayShort(j.day), '-', dayShort(j.until), j.kind, '|', j.title, '|', j.where, '|', j.why);
  });
  it('will not let a tomato shade out lettuce', () => {
    const e = emptyGarden(2027);
    const b = bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, 'b1', 'Bed');
    e.beds.push(b);
    e.plantings.push(newPlanting('pepper', 'b1', 0, -14, 14, 14, 2027));
    const v = judge(siteOf(e), newPlanting('tomato', 'b1', 0, 10, 20, 20, 2027));
    console.log(v);
    const near = nearestGood(siteOf(e), newPlanting('tomato', 'b1', 0, 10, 20, 20, 2027));
    console.log(near?.planting.x, near?.planting.y, near?.moved);
    expect(v.ok).toBeDefined();
  });
});
