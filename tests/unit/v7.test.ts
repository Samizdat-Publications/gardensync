// The fixtures are real v7 saves: the templates that shipped with 7.x, as export files and as browser storage.
import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { GardenSchema } from '../../src/garden/model';
import { inside, outline } from '../../src/garden/shapes';
import { siteOf } from '../../src/garden/site';
import { crop } from '../../src/science/body';
import { fromV7, readV7 } from '../../src/platform/v7';
import { fromOld } from '../../src/platform/old';

interface OldPlant { plantId: string; x: number; y: number }
interface OldBox { type: string; name: string; w: number | null; h: number | null; diameter: number | null; vertical?: boolean; plants: OldPlant[] }
const load = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/v7/${name}`, import.meta.url), 'utf8')) as Record<string, unknown>;
const NAMES = ['beginner-starter', 'container-showcase', 'easy-start', 'full-research-plan', 'kitchen-herb-patio', 'max-storage', 'salsa-pizza', 'three-sisters'];
const kv = (o: Record<string, unknown>) => ({ getItem: (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : null) });
const box = (more: Partial<OldBox> = {}) => ({ id: 'b1', type: 'raised-bed', name: 'BED', canvasX: 0, canvasY: 0, w: 4, h: 8, diameter: null, plants: [], ...more });
const only = (more: Partial<OldBox>) => fromV7({ state: { containers: [box(more)] } }, 2027)!;

describe.each(NAMES)('v7 %s', (name) => {
  const file = load(`${name}.export.json`);
  const old = (file.state as { containers: OldBox[] }).containers;
  const b = fromV7(file, 2027)!;
  it('opens as a valid garden with every bed at its own size', () => {
    v.parse(GardenSchema, b.garden);
    expect(b.garden.beds).toHaveLength(old.length);
    old.forEach((o, i) => {
      const bed = b.garden.beds[i]!;
      const sides = o.diameter ? [o.diameter * 12, o.diameter * 12] : [o.w! * 12, o.h! * 12];
      expect([bed.w, bed.l].sort()).toEqual(sides.sort());
      expect(bed.name).toBe(o.name.trim());
    });
  });
  it('keeps every plant in its own bed, inside the walls', () => {
    for (const p of b.garden.plantings) {
      const bed = b.garden.beds.find((x) => x.id === p.bedId)!;
      expect(inside(outline(bed), p.x, p.y), `${p.plantId} in ${bed.name}`).toBe(true);
      if (crop(p.plantId)!.body.spacingIn <= 6) for (const sx of [-1, 1]) for (const sy of [-1, 1]) expect(inside(outline(bed), p.x + sx * (p.w / 2 - 0.1), p.y + sy * (p.l / 2 - 0.1)), `${p.plantId} in ${bed.name}`).toBe(true);
    }
    if (!b.left.some((s) => s.includes('not in this version'))) old.forEach((o, i) => {
      const there = b.garden.plantings.some((p) => p.bedId === b.garden.beds[i]!.id);
      expect(there, o.name).toBe(o.plants.length > 0);
    });
    expect(siteOf(b.garden).planted.size).toBe(b.garden.plantings.length);
  });
  it('reads the same from the browser as from the file', () => {
    const s = readV7(kv(load(`${name}.storage.json`)), 2027)!;
    expect(s.garden.beds.map((x) => [x.name, x.w, x.l])).toEqual(b.garden.beds.map((x) => [x.name, x.w, x.l]));
    expect(s.garden.plantings.length).toBe(b.garden.plantings.length);
  });
});

describe('v7 details', () => {
  it('sows small crops over the squares that were marked, and keeps big plants one by one', () => {
    const at = (plantId: string, x: number, y: number) => ({ plantId, x, y });
    const b = only({ plants: [at('carrot-chantenay', 0, 0), at('carrot-chantenay', 20, 0), at('carrot-chantenay', 0, 20), at('carrot-chantenay', 20, 20), at('tomato-roma', 100, 40), at('tomato-roma', 200, 40)] });
    const carrots = b.garden.plantings.filter((p) => p.plantId === 'carrot');
    expect(carrots).toHaveLength(1);
    expect([carrots[0]!.w, carrots[0]!.l, carrots[0]!.variety, carrots[0]!.days]).toEqual([12, 12, 'Chantenay', 70]);
    expect(b.garden.plantings.filter((p) => p.plantId === 'tomato')).toHaveLength(2);
    // 100 px on the old canvas is 30 inches.
    const [a, c] = b.garden.plantings.filter((p) => p.plantId === 'tomato');
    expect(c!.x - a!.x).toBe(30);
  });
  it('keeps an upright bed upright, with its plants where they were', () => {
    const plants = [{ plantId: 'tomato', x: 40, y: 0 }, { plantId: 'tomato', x: 40, y: 260 }];
    for (const vertical of [true, undefined]) {
      const g = only({ vertical, plants }).garden, b = g.beds[0]!;
      expect([b.w, b.l, b.rot, b.x, b.y]).toEqual([48, 96, 0, 0, 0]);
      expect(g.plantings[1]!.y - g.plantings[0]!.y).toBe(78);
    }
    expect(only({ vertical: false, w: 4, h: 8 }).garden.beds[0]).toMatchObject({ w: 96, l: 48 });
  });
  it('stands a lone plant in the middle of its pot', () => {
    const b = only({ type: 'grow-bag', w: null, h: null, diameter: 1.5, plants: [{ plantId: 'tomato-roma', x: 12, y: 12 }] });
    expect([b.garden.plantings[0]!.x, b.garden.plantings[0]!.y]).toEqual([0, 0]);
  });
  it('opens the very first saves, which had four beds and no containers', () => {
    const b = readV7(kv(load('max-storage.storage-v1.json')), 2027)!;
    expect(b.garden.beds.map((x) => x.name)).toEqual(['POTATO BED A', 'POTATO BED B', 'ALLIUM FORTRESS', 'SQUASH & BEANS']);
    expect(b.garden.plantings.length).toBeGreaterThan(10);
  });
  it('brings harvests, and knows a seed by its name', () => {
    const b = fromV7({
      state: { containers: [box({ plants: [{ plantId: 'custom-1', x: 0, y: 0 }, { plantId: 'custom-2', x: 60, y: 0 }] })] },
      customSeeds: [{ id: 'custom-1', name: 'Tomato - Sungold', daysToHarvest: 57 }, { id: 'custom-2', name: 'Moon flower' }],
      harvests: [{ plantId: 'custom-1', weight: 1.5, date: '2026-08-02' }, { plantId: 'tomato', weight: 1, date: 'never' }],
    }, 2027)!;
    expect(b.garden.plantings).toMatchObject([{ plantId: 'tomato', variety: 'Sungold', days: 57 }]);
    expect(b.garden.picked).toMatchObject([{ plantId: 'tomato', on: '2026-08-02', oz: 24 }]);
    expect(b.left.join(' ')).toContain('Moon flower');
  });
  it('never carries a key, and never throws on junk', () => {
    const b = fromV7({ geminiKey: 'SECRET-VALUE', state: { containers: [box()] } }, 2027)!;
    expect(JSON.stringify(b)).not.toContain('SECRET-VALUE');
    for (const junk of [null, 3, 'x', [], {}, { state: 4 }, { containers: 'no' }, { beds: [1] }]) expect(fromV7(junk, 2027)).toBeNull();
    expect(fromV7({ containers: [null, 5, { type: 'ufo' }, box({ plants: [null as never, { plantId: 7 } as never, { plantId: 'tomato', x: 1e99, y: -5 }] })] }, 2027)!.garden.plantings).toHaveLength(1);
    for (const at of [{ x: 1e99, y: 0 }, { x: 0, y: 1e99 }, { x: 1e99, y: 1e99 }]) expect(fromV7({ containers: [box({ plants: [{ plantId: 'carrot', ...at }] })] }, 2027)!.garden.plantings).toHaveLength(1);
    expect(fromOld({ schema: 'something else' }, 2027)).toBeNull();
  });
});
