// One crop after another, dates out of season, and what grew here last year.
import { afterEach, describe, expect, it } from 'vitest';
import { dayFromParts, partsFromDay } from '../../src/domain/dates';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, newPlanting } from '../../src/garden/home';
import type { Bed, Garden, Planting } from '../../src/garden/model';
import { siteOf } from '../../src/garden/site';
import { crop } from '../../src/science/body';
import { judge, standAt } from '../../src/science/fit';
import { followOn } from '../../src/science/follow';
import { repeats, setLastYear } from '../../src/science/rotation';
import { offSeason } from '../../src/science/season';
import { bestSpot, FitMap, startPatch } from '../../src/science/suggest';

const YEAR = 2027;
const bed = (id = 'b1', over: Partial<Bed> = {}): Bed => ({ ...bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, id, 'Back bed'), ...over });
const garden = (beds: Bed[], plantings: Planting[] = [], more: Partial<Garden> = {}): Garden => ({ ...emptyGarden(YEAR), beds, plantings, ...more });
const at = (id: string, x: number, y: number, w: number, l: number, more: Partial<Planting> = {}) => newPlanting(id, 'b1', x, y, w, l, YEAR, more);

describe('after the peas', () => {
  const peas = at('pea', -24, 0, 40, 36);
  const site = siteOf(garden([bed()], [peas]));
  const want = at('broccoli', -24, 0, 18, 18);

  it('dates the next crop for after the one in the way comes out, and it is then a good spot', () => {
    const v = judge(site, want);
    expect(v.ok).toBe(false);
    const f = followOn(site, want, v)!;
    expect(f.after.crop.id).toBe('pea');
    expect(f.free).toBe(site.planted.get(peas.id)!.life.out);
    expect(f.verdict.ok).toBe(true);
    const on = siteOf(garden([bed()], [peas, f.planting])).planted.get(f.planting.id)!;
    expect(on.life.in).toBeGreaterThanOrEqual(f.free);
    expect(on.phases?.harvest).toBeTruthy();
  });
  it('offers nothing where the trouble will not go away', () => {
    const far = at('broccoli', 400, 0, 18, 18);
    expect(followOn(site, far, judge(site, far))).toBeNull();
  });
  it('offers nothing behind a plant that stays for years', () => {
    const s = siteOf(garden([bed()], [at('asparagus', -24, 0, 36, 36)]));
    expect(followOn(s, want, judge(s, want))).toBeNull();
  });
  it('does not promise a tomato after the tomatoes: there is no time left', () => {
    const s = siteOf(garden([bed()], [at('tomato', 0, 0, 24, 24)]));
    const second = at('tomato', 6, 0, 24, 24);
    expect(followOn(s, second, judge(s, second))).toBeNull();
  });
  it('marks that soil as free later on the map of good spots', () => {
    const m = new FitMap(site, site.beds.get('b1')!, want, 6);
    m.run(5000);
    const later = [...m.later].filter(Boolean).length, good = [...m.cells].filter((c) => c > 0).length;
    expect(later).toBeGreaterThan(0);
    expect(good).toBeGreaterThan(0);
    [...m.cells].forEach((c, i) => { if (c > 0) expect(m.later[i]).toBe(0); });
  });
});

describe('where a patch can stand', () => {
  it('slides a patch in from the boards, and centers one as wide as the bed', () => {
    const b = bed();
    const [x, y] = standAt(b, { plantId: 'carrot', w: 30, l: 200 }, 60, 20);
    expect(x + 15).toBeLessThanOrEqual(b.w / 2);
    expect(y).toBe(0);
  });
  it('puts a big plant in the middle of a pot', () => {
    const pot = bedFromPreset(presetById('bucket'), 0, { x: 0, y: 0 }, 'p', 'Bucket');
    expect(standAt(pot, { plantId: 'tomato', w: 24, l: 24 }, 3, -3)).toEqual([0, 0]);
  });
});

describe('pots people really own', () => {
  const tries = [['bucket', 0], ['bucket', 1], ['grow-bag', 0], ['grow-bag', 1], ['grow-bag', 2], ['grow-bag', 4], ['clay-pot', 0], ['clay-pot', 2], ['big-pot', 0], ['barrel', 0]] as const;
  it('whatever will live in the middle of a pot also gets found a place in it, wherever it is let go', () => {
    for (const [preset, size] of tries) for (const id of ['pepper', 'tomato', 'lettuce', 'basil', 'potato', 'cucumber', 'strawberry', 'marigold']) {
      const pot = bedFromPreset(presetById(preset), size, { x: 0, y: 0 }, 'b1', 'Pot'), s = siteOf(garden([pot]));
      const { w, l } = startPatch(crop(id)!, pot);
      if (!judge(s, at(id, 0, 0, w, l)).ok) continue;
      expect([preset, size, id, bestSpot(s, crop(id)!) !== null]).toEqual([preset, size, id, true]);
      for (const [dx, dy] of [[0.45, 0], [0.3, 0.3], [-0.3, 0.3], [0, -0.45]] as const) {
        const [x, y] = standAt(pot, { plantId: id, w, l }, pot.w * dx, pot.l * dy);
        expect([preset, size, id, dx, dy, judge(s, at(id, x, y, w, l)).blocks.map((b) => b.text)]).toEqual([preset, size, id, dx, dy, []]);
      }
    }
  });
  it('takes two potatoes in a 10 gallon bag', () => {
    const pot = bedFromPreset(presetById('grow-bag'), 0, { x: 0, y: 0 }, 'b1', 'Bag');
    const first = at('potato', -4, 0, 12, 12), s = siteOf(garden([pot], [first]));
    expect(judge(s, at('potato', 4, 0, 12, 12)).blocks).toEqual([]);
    expect(standAt(pot, { plantId: 'potato', w: 12, l: 12 }, 4, 0)).toEqual([4, 0]);
  });
});

describe('out of season', () => {
  const said = (id: string, month: number, d: number) => {
    const p = at(id, 0, 0, 18, 18);
    const s = siteOf(garden([bed()], [{ ...p, anchor: { kind: 'pinned', bedIn: `${YEAR}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}` } }]));
    return offSeason(s.planted.get(p.id)!, s.garden);
  };
  it('says frost to the person who plants tomatoes in April', () => expect(said('tomato', 4, 10)).toMatch(/^That is early\. Frost kills tomatoes/));
  it('says heat to the one who sows lettuce in June', () => expect(said('lettuce', 6, 25)).toMatch(/bitter/));
  it('has nothing to say about the day it chose itself', () => {
    for (const id of ['tomato', 'lettuce', 'pea', 'carrot', 'zucchini', 'broccoli']) {
      const p = at(id, 0, 0, 18, 18), s = siteOf(garden([bed()], [p]));
      expect([id, offSeason(s.planted.get(p.id)!, s.garden)]).toEqual([id, null]);
    }
  });
});

describe('what grew here last year', () => {
  afterEach(() => setLastYear(null));
  const last = garden([bed()], [at('tomato', 0, 0, 24, 24)]);

  it('warns about the same family in the same bed, without refusing it', () => {
    setLastYear(last);
    const next = { ...garden([bed()]), year: YEAR + 1 };
    const pepper = newPlanting('pepper', 'b1', 0, 0, 18, 18, YEAR + 1);
    const v = judge(siteOf(next), pepper);
    expect(v.ok).toBe(true);
    expect(v.cautions.find((c) => c.code === 'rotation')?.text).toMatch(/Tomatoes grew here in 2027, and sweet peppers are the same family/);
  });
  it('leaves other families and other beds alone', () => {
    setLastYear(last);
    expect(repeats(bed(), at('carrot', 0, 0, 18, 18))).toBeNull();
    expect(repeats(bed('b2', { name: 'Front bed' }), at('tomato', 0, 0, 24, 24))).toBeNull();
  });
  it('knows a pot only needs new mix', () => {
    const pot = bedFromPreset(presetById('bucket'), 0, { x: 0, y: 0 }, 'b1', 'Bucket');
    setLastYear(garden([pot], [at('tomato', 0, 0, 24, 24)]));
    expect(repeats(pot, at('tomato', 0, 0, 24, 24))).toMatch(/fresh potting mix/);
  });
  it('says nothing in a first year', () => expect(repeats(bed(), at('tomato', 0, 0, 24, 24))).toBeNull());
});

it('seed potatoes, cloves and onion sets show nothing above the soil on the first day, store tomatoes do', () => {
  const tall = (id: string, more: Partial<Planting> = {}) => { const p = at(id, 0, 0, 12, 12, more); const s = siteOf(garden([bed()], [p])); return s.planted.get(p.id)!.life.asPlant; };
  expect([tall('potato'), tall('garlic'), tall('onion', { method: 'plant' })]).toEqual([false, false, false]);
  expect([tall('tomato', { method: 'bought' }), crop('onion') !== undefined && tall('onion', { method: 'bought' })]).toEqual([true, true]);
  expect(partsFromDay(dayFromParts(YEAR, 5, 1)).month).toBe(5);
});
