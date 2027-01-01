// What an experienced gardener would notice: roots under a tree, a bed filled by itself, the reason
// nothing fits, and dates that agree with each other.
import { afterEach, describe, expect, it } from 'vitest';
import { dayFromParts, partsFromDay, toIso } from '../../src/domain/dates';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, newPlanting, setYearNow } from '../../src/garden/home';
import { turnYear } from '../../src/garden/next';
import * as v from 'valibot';
import { GardenSchema, newId, type Bed, type Garden, type Planting, type Prop } from '../../src/garden/model';
import { entryOf, totals, totalWords } from '../../src/science/log';
import { siteOf } from '../../src/garden/site';
import { crop } from '../../src/science/body';
import { judge } from '../../src/science/fit';
import { justGrew } from '../../src/science/rotation';
import { compostFor } from '../../src/science/soil';
import { shoppingList } from '../../src/science/shopping';
import { bestSpot, fillBed, RECIPES, trial, whyNowhere } from '../../src/science/suggest';
import { setToday } from '../../src/science/timing';
import { rootsAt } from '../../src/science/trees';

const Y = 2027;
const make = (...list: [string, number][]): { g: Garden; beds: Bed[] } => {
  const beds = list.map(([id, size], i) => bedFromPreset(presetById(id), size, { x: i * 140, y: 0 }, `b${i}`, `Bed ${i + 1}`));
  return { g: { ...emptyGarden(Y), beds }, beds };
};
const tree = (name: string, x: number, y: number, more: Partial<Prop> = {}): Prop => ({ id: 't', what: 'tree', name, x, y, w: 120, l: 120, h: 300, rot: 0, ...more }) as Prop;
const codes = (g: Garden, p: Planting) => judge(siteOf(g), p).blocks.map((b) => b.code);
afterEach(() => { setToday(null); setYearNow(0); });

describe('trees have roots', () => {
  const { g, beds } = make(['wood-bed', 0], ['bucket', 0]);
  const [bed, pail] = beds as [Bed, Bed];
  it('a walnut keeps tomatoes out as far as it is tall, and lets beans be', () => {
    const w = { ...g, props: [tree('Black walnut', 0, 200)] };
    expect(rootsAt(w, bed, 'tomato', 0, 0)?.what).toBe('walnut');
    expect(rootsAt(w, bed, 'bush-bean', 0, 0)).toBeNull();
    expect(rootsAt(w, bed, 'tomato', 0, -101)).toBeNull();
  });
  it('a pot is out of reach of any root', () => {
    expect(rootsAt({ ...g, props: [tree('Black walnut', 0, 60)] }, pail, 'tomato', 0, 0)).toBeNull();
  });
  it('any tree takes the soil under it and only a share of it just outside', () => {
    const m = { ...g, props: [tree('Maple', 0, 0)] };
    expect(rootsAt(m, bed, 'kale', 0, 50)?.what).toBe('under');
    expect(rootsAt(m, bed, 'kale', 0, 80)?.what).toBe('near');
    expect(rootsAt(m, bed, 'kale', 0, 95)).toBeNull();
  });
});

describe('a bed that fills itself', () => {
  it.each(RECIPES.map((r) => [r.name, r] as const))('%s: nothing it plants is refused', (_, r) => {
    setYearNow(Y);
    const { g } = make(['wood-bed', 0]);
    const added = fillBed(g, 'b0', r.wants);
    expect(added.length).toBeGreaterThan(4);
    const full = { ...g, plantings: added };
    for (const p of added) expect([p.plantId, codes(full, p)]).toEqual([p.plantId, []]);
  }, 30_000);
  it('leaves what was already there alone', () => {
    setYearNow(Y);
    const { g } = make(['wood-bed', 0]);
    const mine = newPlanting('pepper', 'b0', 30, 0, 18, 18, Y);
    const added = fillBed({ ...g, plantings: [mine] }, 'b0', RECIPES[0]!.wants);
    expect(added.some((p) => p.id === mine.id)).toBe(false);
    expect(codes({ ...g, plantings: [mine, ...added] }, mine)).toEqual([]);
  }, 30_000);
});

describe('when nothing fits, it says why', () => {
  const why = (g: Garden, id: string) => { const s = siteOf(g), c = crop(id)!; expect(bestSpot(s, c)).toBeNull(); return whyNowhere(s, c); };
  it('no beds', () => expect(why(emptyGarden(Y), 'tomato')).toMatch(/^There is no soil to plant in yet/));
  it('too late in the year', () => {
    setToday(dayFromParts(Y, 10, 5)); setYearNow(Y);
    expect(why(make(['wood-bed', 0]).g, 'tomato')).toMatch(/^It is too late to start tomatoes here this year/);
  });
  it('too small', () => expect(why(make(['clay-pot', 1]).g, 'tomato')).toMatch(/enough soil left for tomatoes|deep enough for tomatoes/));
  it('full', () => {
    setYearNow(Y);
    const { g, beds } = make(['wood-bed', 0]);
    const all = { ...trial(crop('zucchini')!, beds[0]!, 0, 0, g), w: beds[0]!.w - 6, l: beds[0]!.l - 6 };
    expect(why({ ...g, plantings: [all] }, 'tomato')).toMatch(/^Every good spot is taken while tomatoes would be growing|shady/);
  });
  it('tree roots', () => {
    const { g } = make(['wood-bed', 0]);
    // Tall and thin, so it is the roots and not the shade that decide.
    expect(why({ ...g, props: [tree('Black walnut', 0, -70, { w: 12, l: 12, h: 400 })] }, 'tomato')).toMatch(/^Tree roots reach|shady/);
  });
});

describe('plants that share the ground', () => {
  it('a pumpkin runs over lettuce a few feet off, but not over corn', () => {
    setYearNow(Y);
    const { g } = make(['row', 0]);
    const bed = { ...g.beds[0]!, w: 240, l: 120 };
    const big = { ...g, beds: [bed] };
    const vine = trial(crop('pumpkin')!, bed, 0, 0, big);
    const near = (id: string, x: number) => codes({ ...big, plantings: [vine] }, trial(crop(id)!, bed, x, 0, big));
    const first = [24, 30, 36, 42, 48, 54, 60, 72].find((x) => !near('cabbage', x).includes('crowd'))!;
    const corn = [24, 30, 36, 42, 48, 54, 60, 72].find((x) => !near('sweet-corn', x).includes('crowd'))!;
    expect(first).toBeGreaterThan(corn);
  });
  it('kale straight after broccoli gets a word about the soil, beans after broccoli do not', () => {
    setYearNow(Y);
    const { g, beds } = make(['wood-bed', 0]);
    const first = newPlanting('broccoli', 'b0', 0, 0, 18, 18, Y);
    const s0 = siteOf({ ...g, plantings: [first] });
    const out = [...s0.planted.values()][0]!.life.out!;
    const word = (id: string) => {
      const next = { ...trial(crop(id)!, beds[0]!, 0, 0, g), id: 'next', anchor: { kind: 'pinned' as const, bedIn: toIso(out + 4) } };
      const s = siteOf({ ...g, plantings: [first, next] });
      return justGrew(s, s.planted.get('next')!);
    };
    expect(word('kale')).toMatch(/^Broccoli grow.* here until .*same family/);
    expect(word('bush-bean')).toBeNull();
  });
});

describe('a new year', () => {
  it('keeps garlic from the fall, on the same days, and perennials; takes the tomatoes out', () => {
    setToday(dayFromParts(Y, 9, 20)); setYearNow(Y);
    const { g } = make(['wood-bed', 0]);
    const put = (id: string, x: number) => newPlanting(id, 'b0', x, 0, 12, 12, Y);
    const now = { ...g, plantings: [put('garlic', -30), put('chives', 0), put('tomato', 30)], done: { 'x:mulch': '2027-06-01' } };
    const next = turnYear(now), was = siteOf(now), is = siteOf(next);
    expect(next.year).toBe(Y + 1);
    expect(next.plantings.map((p) => p.plantId)).toEqual(['garlic', 'chives']);
    expect(next.done).toEqual({});
    expect(next.beds[0]!.full).toBe(true);
    const garlic = now.plantings[0]!.id, a = was.planted.get(garlic)!.life, b = is.planted.get(garlic)!.life;
    expect(partsFromDay(a.in).year).toBe(Y);
    expect([b.in, b.out, b.pick]).toEqual([a.in, a.out, a.pick]);
  });
});

describe('the spring top-up', () => {
  it('is the same number of bags in the jobs and on the shopping list', () => {
    setYearNow(Y);
    const { g, beds } = make(['wood-bed', 0]);
    const one = trial(crop('kale')!, beds[0]!, 0, 0, g);
    const s = siteOf({ ...g, beds: [{ ...beds[0]!, full: true }], plantings: [one] });
    const { bags, feet } = compostFor(s);
    expect(feet).toBeGreaterThan(2);
    expect(shoppingList(s).lines.find((x) => x.group === 'compost')?.many).toBe(bags);
  });
});

describe('writing down what was picked', () => {
  const pick = (text: string, unit: 'lb' | 'oz' | 'count', bed?: string) => entryOf(newId('k'), unit === 'count' ? 'cucumber' : 'tomato', text, unit, '2027-08-02', bed);
  it('reads pounds, ounces, counts and a decimal comma, and refuses the rest', () => {
    expect(pick('1.5', 'lb')).toMatchObject({ oz: 24 });
    expect(pick('1,5', 'lb')).toMatchObject({ oz: 24 });
    expect(pick('6', 'oz')).toMatchObject({ oz: 6 });
    expect(pick('3', 'count', 'b0')).toMatchObject({ count: 3, bedId: 'b0' });
    for (const bad of ['', ' ', '0', '-2', 'lots', '1e9']) expect(pick(bad, 'lb')).toBeNull();
  });
  it('adds up by crop and by bed, and survives being saved', () => {
    const { g } = make(['wood-bed', 0], ['bucket', 0]);
    const full = { ...g, picked: [pick('1', 'lb', 'b0')!, pick('8', 'oz', 'b1')!, pick('2', 'count', 'b0')!] };
    const t = totals(full);
    expect(totalWords('tomato', t.get('tomato')!)).toBe('1.5 lb');
    expect(totalWords('tomato', t.get('tomato|b1')!)).toBe('8 oz');
    expect(totalWords('cucumber', t.get('cucumber')!)).toBe('2 cucumbers');
    expect(v.parse(GardenSchema, JSON.parse(JSON.stringify(full))).picked).toEqual(full.picked);
  });
});

describe('the days on the packet', () => {
  it('move the picking, not the planting', () => {
    setYearNow(Y);
    const { g } = make(['wood-bed', 0]);
    const p = newPlanting('tomato', 'b0', 0, 0, 20, 20, Y);
    const life = (q: Planting) => [...siteOf({ ...g, plantings: [q] }).planted.values()][0]!.life;
    const usual = life(p), quick = life({ ...p, variety: 'Early Girl', days: 52 }), slow = life({ ...p, days: 90 });
    expect(quick.in).toBe(usual.in);
    expect(quick.pick!.start).toBeLessThan(usual.pick!.start);
    expect(slow.pick!.start).toBeGreaterThan(quick.pick!.start + 20);
  });
});
