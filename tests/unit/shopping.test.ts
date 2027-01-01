import { describe, expect, it } from 'vitest';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, exampleGarden, newPlanting } from '../../src/garden/home';
import { siteOf } from '../../src/garden/site';
import { PRICES_NOTE, shoppingList } from '../../src/science/shopping';

const ex = siteOf(exampleGarden(2027));
const find = (list: ReturnType<typeof shoppingList>, id: string) => list.lines.find((l) => l.id.startsWith(id));

describe('the shopping list', () => {
  const list = shoppingList(ex);
  it('counts young plants one by one and seeds by the packet', () => {
    expect(find(list, 'plants:tomato')).toMatchObject({ many: 4, unit: 'plants' });
    expect(find(list, 'plants:pepper')).toMatchObject({ many: 3, beds: expect.arrayContaining([expect.any(String)]) });
    expect(find(list, 'seeds:carrot')).toMatchObject({ many: 1, unit: 'packet' });
    expect(find(list, 'sets:onion')).toMatchObject({ many: 1, unit: 'bag of 80 sets' });
  });
  it('sizes the soil: two 4x8 beds 11 inches deep take about 2 cubic yards', () => {
    const bed = find(list, 'soil:bed')!;
    expect(bed.cubicFeet).toBeGreaterThan(45);
    expect(bed.cubicFeet).toBeLessThan(66);
    expect(bed.cubicYards).toBe(2);
    expect(bed.bags).toBe(Math.ceil(bed.cubicFeet! / 1.5));
    const pot = find(list, 'soil:pot')!;
    expect(pot.what).toBe('Potting mix');
    expect(pot.beds).toHaveLength(5);
  });
  it('buys soil only for new beds, and compost for the rest', () => {
    const none = shoppingList(ex, new Set());
    expect(none.lines.some((l) => l.group === 'soil')).toBe(false);
    expect(find(none, 'compost')!.beds).toHaveLength(7);
    expect(find(list, 'compost')).toBeUndefined();
    const one = shoppingList(ex, new Set([ex.garden.beds[0]!.id]));
    expect(find(one, 'soil:bed')!.beds).toEqual([ex.garden.beds[0]!.id]);
    expect(find(one, 'soil:bed')!.cubicYards).toBeUndefined();
  });
  it('counts stakes per plant and trellis by the foot', () => {
    expect(find(list, 'stake:tall')).toMatchObject({ many: 4 });
    expect(find(list, 'trellis')!.many).toBeGreaterThanOrEqual(6);
    expect(find(list, 'trellis')!.many).toBeLessThanOrEqual(8);
  });
  it('adds up, and says the prices are guesses', () => {
    expect(list.total).toBeCloseTo(list.lines.reduce((n, l) => n + (l.cost ?? 0), 0), 2);
    expect(list.total).toBeGreaterThan(250);
    expect(list.total).toBeLessThan(900);
    expect(list.prices).toBe(PRICES_NOTE);
    expect(PRICES_NOTE).toContain('2027');
  });
  it('merges one crop across beds, needs trays for indoor seed, and skips what is already in', () => {
    const g = emptyGarden(2027);
    g.beds.push(bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, 'a', 'A'), bedFromPreset(presetById('wood-bed'), 0, { x: 120, y: 0 }, 'b', 'B'));
    const p = [newPlanting('tomato', 'a', 0, 0, 24, 24, 2027, { method: 'indoor' }), newPlanting('tomato', 'b', 0, 0, 24, 24, 2027, { method: 'indoor' }), newPlanting('garlic', 'b', 30, 0, 24, 24, 2027)];
    g.plantings.push(...p);
    const l = shoppingList(siteOf(g));
    expect(l.lines.filter((x) => x.id.startsWith('seeds:tomato'))).toHaveLength(1);
    expect(find(l, 'seeds:tomato')!.beds).toEqual(['a', 'b']);
    expect(find(l, 'trays')).toMatchObject({ many: 1 });
    const cloves = siteOf(g).planted.get(p[2]!.id)!.at.length;
    expect(find(l, 'sets:garlic')!.many).toBe(Math.ceil(cloves / 8));
    for (const q of g.plantings) q.actual = { bedIn: '2027-05-20' };
    const after = shoppingList(siteOf({ ...g }));
    expect(after.lines.filter((x) => ['seeds', 'plants', 'sets', 'trays', 'supports'].includes(x.group))).toEqual([]);
  });
});
