import { describe, expect, it } from 'vitest';
import { weekday } from '../../src/domain/dates';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, exampleGarden, newPlanting } from '../../src/garden/home';
import { siteOf } from '../../src/garden/site';
import { crop } from '../../src/science/body';
import { amountWords, gaps, harvestOf, peopleMeals } from '../../src/science/harvest';

const ex = siteOf(exampleGarden(2027));
const h = harvestOf(ex);
const of = (id: string) => h.crops.find((c) => c.plantId === id)!;

describe('the harvest', () => {
  it('multiplies per plant crops by plants: 4 tomatoes give 20 to 60 lb', () => {
    const y = crop('tomato')!.plant.yield;
    expect(y.per).toBe('plant');
    expect(of('tomato').amount).toBeLessThanOrEqual((4 * y.amount) / 453.592 + 0.01);
    expect(of('tomato').amount).toBeGreaterThan(20);
    expect(of('tomato').amount).toBeLessThan(60);
  });
  it('multiplies per square crops by square feet, not by plants', () => {
    const y = crop('carrot')!.plant.yield;
    expect(y.per).toBe('square');
    const p = [...ex.planted.values()].find((q) => q.crop.id === 'carrot')!;
    expect(of('carrot').amount).toBeCloseTo(((p.planting.w * p.planting.l) / 144) * (y.amount / 453.592), 1);
  });
  it('never counts sun above good as extra, and cuts a shaded crop', () => {
    for (const p of h.plantings) { expect(p.light).toBeGreaterThanOrEqual(0); expect(p.light).toBeLessThanOrEqual(1); }
    const g = exampleGarden(2027);
    // A tall wall along the south side.
    g.props.push({ id: 'w', what: 'shed', name: 'Barn', x: 60, y: 110, w: 700, l: 40, h: 260, rot: 0 } as (typeof g.props)[number]);
    const dark = harvestOf(siteOf(g));
    expect(dark.pounds).toBeLessThan(h.pounds);
  });
  it('spreads each crop over its own picking weeks and loses nothing', () => {
    for (const p of h.plantings) {
      expect(p.weeks.reduce((n, w) => n + w.amount, 0)).toBeCloseTo(p.amount, 5);
      for (const w of p.weeks) { expect(weekday(w.week)).toBe(0); expect(w.week).toBeGreaterThan(p.start - 7); expect(w.week).toBeLessThanOrEqual(p.end); }
    }
    expect(h.weeks.reduce((n, w) => n + w.pounds, 0)).toBeCloseTo(h.pounds, 5);
  });
  it('compares with what people eat', () => {
    const two = peopleMeals(ex, 2).find((p) => p.plantId === 'tomato')!;
    expect(two).toMatchObject({ want: 40, enough: 'enough' });
    expect(peopleMeals(ex, 6).find((p) => p.plantId === 'tomato')!.enough).toBe('little');
    expect(peopleMeals(ex, 1).find((p) => p.plantId === 'tomato')!.enough).toBe('much');
    expect(amountWords('sweet-corn', 1, 'count')).toBe('1 ear');
    expect(amountWords('tomato', 40.2, 'lb')).toBe('40 lb');
    expect(amountWords('basil', 0.5, 'lb')).toBe('8 oz');
  });
});

describe('empty soil', () => {
  const all = gaps(ex);
  it('is a month or more, a square foot or more, in season, with something that finishes', () => {
    expect(all.length).toBeGreaterThan(3);
    for (const g of all) {
      expect(g.to - g.from + 1).toBeGreaterThanOrEqual(30);
      expect(g.area).toBeGreaterThanOrEqual(1);
      expect(g.ideas.length).toBeGreaterThan(0);
      expect(g.ideas.length).toBeLessThanOrEqual(3);
      for (const i of g.ideas) {
        expect(i.plantOn).toBeGreaterThanOrEqual(g.from);
        if (g.nextIn) expect(i.pickTo).toBeLessThanOrEqual(g.to);
      }
    }
  });
  it('finds the lettuce patch in June when nothing follows it', () => {
    // The example sows beets after the lettuce; without them that soil stands empty.
    const g = exampleGarden(2027);
    const bare = siteOf({ ...g, plantings: g.plantings.filter((p) => p.plantId !== 'beet') });
    const lettuce = [...bare.planted.values()].find((p) => p.crop.id === 'lettuce')!;
    expect(gaps(bare).some((g) => g.bedId === lettuce.bed.id && g.from === lettuce.life.out)).toBe(true);
  });
  it('sees a whole empty bed as one gap, and stops at what comes next', () => {
    const g = emptyGarden(2027);
    const bed = bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, 'b', 'Bed');
    g.beds.push(bed);
    const [only, ...more] = gaps(siteOf(g));
    expect(more).toEqual([]);
    expect(only!.area).toBeGreaterThan(27);
    expect(only!.area).toBeLessThanOrEqual(32.5);
    g.plantings.push(newPlanting('tomato', 'b', 0, 0, bed.w, bed.l, 2027));
    const s = siteOf({ ...g });
    const tomato = [...s.planted.values()][0]!;
    const spring = gaps(s);
    expect(spring).toHaveLength(1);
    expect(spring[0]).toMatchObject({ nextIn: true, to: tomato.life.in - 1 });
    expect(spring[0]!.ideas.map((i) => i.plantId)).toContain('radish');
  });
});
