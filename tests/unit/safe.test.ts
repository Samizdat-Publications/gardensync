import { describe, expect, it } from 'vitest';
import { exampleGarden } from '../../src/garden/home';
import type { Garden } from '../../src/garden/model';
import { MOST, readGarden, rescue, tooBig } from '../../src/garden/safe';

const copy = (): Garden => JSON.parse(JSON.stringify(exampleGarden(2027))) as Garden;

describe('reading a garden from outside', () => {
  it('takes our own', () => { const g = copy(); expect(readGarden(g)).toEqual(g); expect(tooBig(g)).toBe(false); });
  it('refuses a small file that asks for millions of plants', () => {
    const g = copy(), p = g.plantings[0]!;
    g.plantings = Array.from({ length: 40 }, (_, i) => ({ ...p, id: `p${i}`, w: 2400, l: 2400, spacing: 0.5 }));
    expect(readGarden(g)).toBeNull();
  });
  it('refuses more beds than could be read back', () => {
    const g = copy(), b = g.beds[0]!;
    g.beds = Array.from({ length: MOST.beds + 1 }, (_, i) => ({ ...b, id: `b${i}` }));
    expect(tooBig(g)).toBe(true);
    expect(readGarden(g)).toBeNull();
  });
  it('keeps a big vegetable plot', () => {
    const g = copy(), p = { ...g.plantings[0]!, plantId: 'carrot' };
    g.plantings = Array.from({ length: 4 }, (_, i) => ({ ...p, id: `p${i}`, w: 240, l: 120 }));
    expect(tooBig(g)).toBe(false);
  });
});

describe('a damaged save', () => {
  it('gives back everything that can still be read', () => {
    const g = copy() as unknown as { beds: unknown[]; plantings: Record<string, unknown>[]; picked: unknown };
    const beds = g.beds.length, plants = g.plantings.length;
    g.beds.push({ id: 'x' }); g.plantings[2]!.x = 'left'; g.picked = 'none';
    const r = rescue(g)!;
    expect([r.beds.length, r.plantings.length, r.picked]).toEqual([beds, plants - 1, []]);
    expect(readGarden(r)).toEqual(r);
  });
  it('is not a garden when nothing is left', () => { for (const x of [null, 3, 'x', [], {}, { beds: 'no' }]) expect(rescue(x)).toBeNull(); });
});
