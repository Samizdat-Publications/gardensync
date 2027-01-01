// The built-in town, and the gardens a person can start from.
import { eastCantonNormals } from '../domain/climate/normals';
import { bedFromPreset, presetById, PROP_PRESETS, propFromPreset } from './catalog';
import { newId, SCHEMA, type Bed, type Garden, type Planting, type Prop, type Town } from './model';
import { BODIES } from '../science/body';
import { PLANTS_BY_ID } from '../domain/plants/library';

/**
 * East Canton. The weather grid averages away the still, clear nights when open ground cools fastest.
 * The nearest long-running station (Akron-Canton) freezes a week later in spring and almost two weeks
 * earlier in fall, so the frost dates come from its daily lows, 1991 to 2020, and the frost odds move
 * with them. docs/v9/research/east-canton.md has the comparison.
 */
let home: Town | null = null;
export function eastCanton(): Town {
  if (home) return home;
  const t = eastCantonNormals();
  const shift = (a: readonly number[]) => a.map((_, i) => a[i < 196 ? Math.max(0, i - 7) : Math.min(364, i + 13)]!);
  home = {
    ...t,
    lastFrost: { p50: '04-26', p90: '05-15' },
    firstFrost: { p50: '10-21', p10: '10-08' },
    zone: '6b',
    daily: { ...t.daily, pFrost32: shift(t.daily.pFrost32), pFrost28: shift(t.daily.pFrost28) },
  };
  return home;
}

export function emptyGarden(year: number, climate: Town = eastCanton()): Garden {
  return { schema: SCHEMA, id: newId('g'), name: 'My garden', north: 0, year, climate, beds: [], props: [], plantings: [], done: {}, picked: [], people: 2 };
}

/** The way most people would start this plant, as a planting method. */
export function usualMethod(plantId: string): Planting['method'] {
  const p = PLANTS_BY_ID.get(plantId);
  const b = BODIES[plantId];
  const m = p?.methods;
  if (!m) return 'direct';
  const way = b?.startFrom.beginner ?? 'seed-outdoors';
  if (way === 'seed-outdoors' && m.direct) return 'direct';
  if (way === 'division-or-set' && m.plant) return 'plant';
  if (way === 'seed-indoors' && m.indoor && m.transplant) return 'indoor';
  if (way === 'store-plant' && m.transplant) return 'bought';
  return m.transplant ? 'bought' : m.direct ? 'direct' : m.plant ? 'plant' : 'direct';
}

export function usualWindow(plantId: string): 'spring' | 'fall' | 'overwinter' | 'perennial' {
  const p = PLANTS_BY_ID.get(plantId);
  if (!p) return 'spring';
  if (p.lifecycle === 'perennial' || p.perennial) return 'perennial';
  if (plantId === 'garlic') return 'overwinter';
  return 'spring';
}

/** The calendar year it is now. Garlic for a year that has begun can only go in this fall, for next summer. */
let yearNow = 0;
export function setYearNow(y: number): void { yearNow = y; }

export function newPlanting(plantId: string, bedId: string, x: number, y: number, w: number, l: number, year: number, more: Partial<Planting> = {}): Planting {
  const window = usualWindow(plantId);
  return {
    id: newId('p'), bedId, plantId, x, y, w, l, method: usualMethod(plantId),
    anchor: { kind: 'auto', window, season: window === 'overwinter' && yearNow >= year ? year + 1 : year, offsetDays: 0 }, ...more,
  };
}

/** A believable backyard to look at, for anyone who wants to see the thing working first. */
export function exampleGarden(year: number, climate: Town = eastCanton()): Garden {
  const g = emptyGarden(year, climate);
  g.name = 'Example backyard';
  const bed = (preset: string, size: number, x: number, y: number, name: string, more: Partial<Bed> = {}): Bed => {
    const b = { ...bedFromPreset(presetById(preset), size, { x, y }, newId('b'), name), ...more };
    g.beds.push(b);
    return b;
  };
  const plant = (b: Bed, id: string, x: number, y: number, w: number, l: number, more: Partial<Planting> = {}) => g.plantings.push(newPlanting(id, b.id, x, y, w, l, year, more));

  const prop = (what: string, x: number, y: number, more: Partial<Prop> = {}) => g.props.push({ ...propFromPreset(PROP_PRESETS.find((p) => p.what === what)!, { x, y }, newId('o')), ...more });
  const fall = { anchor: { kind: 'auto' as const, window: 'fall' as const, season: year, offsetDays: 0 } };

  // Tall things along the north, so nobody stands in their shade.
  const a = bed('wood-bed', 0, -66, -44, 'Salsa bed');
  for (const x of [-36, -12, 12, 36]) plant(a, 'tomato', x, -12, 20, 20);
  for (const x of [-38, -20]) plant(a, 'pepper', x, 13, 16, 16);
  plant(a, 'basil', -1, 13, 18, 12);
  plant(a, 'marigold', 13, 15, 10, 10);
  plant(a, 'onion', 33, 13, 24, 16);

  const c = bed('wood-bed', 0, 66, -44, 'Greens & roots');
  plant(c, 'pole-bean', -4, -16, 84, 8);
  plant(c, 'carrot', -33, 8, 24, 24);
  plant(c, 'kale', -33, 8, 24, 16, { method: 'bought', ...fall });
  plant(c, 'lettuce', -7, 8, 24, 20);
  plant(c, 'beet', -7, 8, 24, 20, fall);
  plant(c, 'bush-bean', 19, 7, 18, 22);
  plant(c, 'sweet-alyssum', 38, 7, 12, 24);

  const t = bed('stock-tank', 1, -84, 40, 'Squash tank');
  plant(t, 'zucchini', 10, 0, 30, 20);
  plant(t, 'nasturtium', -24, 0, 12, 12);
  const p1 = bed('clay-pot', 2, -28, 36, 'Basil pot');
  plant(p1, 'basil', 0, 0, 10, 10);
  const p2 = bed('bucket', 0, 2, 38, 'Pepper bucket');
  plant(p2, 'pepper', 0, 0, 9, 9);
  const p3 = bed('grow-bag', 2, 32, 36, 'Borage bag');
  plant(p3, 'borage', 0, 0, 12, 12);
  const r = bed('round-tank', 0, 84, 40, 'Flowers');
  plant(r, 'zinnia', -3, -5, 20, 12);
  plant(r, 'marigold', 3, 9, 20, 9);

  prop('fence', 0, -108, { w: 300, h: 42 });
  prop('shed', 206, -84);
  prop('barrel', 158, -28);
  prop('tree', -262, -150, { w: 200, l: 200, h: 290 });
  prop('bench', 154, 44, { rot: 270 });
  prop('path', 0, 76, { w: 120 });
  return g;
}
