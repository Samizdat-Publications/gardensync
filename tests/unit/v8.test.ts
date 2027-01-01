// The fixtures are real v8 documents, made with 8.4's own code: the first-run starters and 8.0's
// importer run over a 7.x test garden.
import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { eastCanton } from '../../src/garden/home';
import { GardenSchema } from '../../src/garden/model';
import { inside, outline, toGarden } from '../../src/garden/shapes';
import { siteOf } from '../../src/garden/site';
import { fromV8, readV8, V8_KEY, type Brought } from '../../src/platform/v8';

// Only as much of the v8 shape as the tests read or damage.
interface OldBed { id: string; form?: string; cols: number; rows: number; diameterCm: number; x: number; y: number; rotation: number }
interface OldPlanting {
  id?: string; containerId?: string; plantId: string; count: number; notes?: string;
  cells?: { col: number; row: number; w: number; h: number };
  actual?: object; anchor?: object;
}
interface OldClimate { source: string; lastFrost?: object }
interface OldGarden {
  name: string; cellCm: number; containers: OldBed[]; plantings: OldPlanting[];
  customPlants?: object[]; harvests?: object[]; journal?: object[]; climate: OldClimate;
}
interface OldDoc { schemaVersion: number; gardens: OldGarden[] }
interface Envelope { schemaVersion: number; savedAt: string; doc: OldDoc }
const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../fixtures/v8/${name}`, import.meta.url), 'utf8')) as T;

const FIXTURES = [
  ['first-bed.storage.json', (f: unknown) => (f as Envelope).doc],
  ['patio.export.json', (f: unknown) => (f as Envelope).doc],
  ['from-v7.doc.json', (f: unknown) => f as OldDoc],
] as const;

function convert(raw: unknown): Brought {
  const out = fromV8(raw);
  expect(out).not.toBeNull();
  v.parse(GardenSchema, out!.garden);
  return out!;
}

function expectInside(b: Brought) {
  for (const p of b.garden.plantings) {
    const bed = b.garden.beds.find((x) => x.id === p.bedId)!;
    const poly = outline(bed);
    // Step a hair in from each corner: a corner exactly on an edge is neither in nor out.
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = p.x + sx * (p.w / 2 - 0.05);
        const y = p.y + sy * (p.l / 2 - 0.05);
        expect(inside(poly, x, y), `${p.plantId} in ${bed.name} at ${x}, ${y}`).toBe(true);
      }
    }
  }
}

describe.each(FIXTURES)('v8 %s', (name, docOf) => {
  const file = load<unknown>(name);
  const old = docOf(file).gardens[0]!;
  const out = () => convert(file);

  it('brings every bed and planting', () => {
    const b = out();
    expect(b.beds).toBe(old.containers.length);
    expect(b.plantings).toBe(old.plantings.length);
    expect(b.garden.beds).toHaveLength(old.containers.length);
    expect(b.garden.plantings).toHaveLength(old.plantings.length);
    expect(b.garden.name).toBe(old.name);
    // The site maths sees every planting, so v9 can draw them all.
    expect(siteOf(b.garden).planted.size).toBe(old.plantings.length);
  });

  it('keeps outside sizes to a quarter inch', () => {
    const b = out();
    old.containers.forEach((c, i) => {
      const bed = b.garden.beds[i]!;
      const [w, l] = c.form === 'grid' ? [c.cols * old.cellCm, c.rows * old.cellCm] : [c.diameterCm, c.diameterCm];
      expect(Math.abs(bed.w - w / 2.54)).toBeLessThanOrEqual(0.25);
      expect(Math.abs(bed.l - l / 2.54)).toBeLessThanOrEqual(0.25);
    });
  });

  it('puts every planting inside its bed', () => expectInside(out()));

  it('keeps the gardener’s plant counts where a pot or bed can show them', () => {
    const b = out();
    const site = siteOf(b.garden);
    const short = old.plantings.filter((p) => site.planted.get(p.id!)!.spots.length !== p.count);
    // Anything that differs must be said out loud.
    expect(short.length).toBe(b.left.filter((s) => s.includes('now shows')).length);
    expect(short.length).toBe(0);
  });
});

describe('fromV8', () => {
  const first = load<Envelope>('first-bed.storage.json');
  const garden = (e: Envelope) => e.doc.gardens[0]!;

  it('accepts the envelope, the bare document and a download', () => {
    const a = convert(first);
    const b = convert(first.doc);
    const c = convert({ format: 'gardensync', schemaVersion: 1, exportedAt: first.savedAt, doc: first.doc });
    expect(b.garden).toEqual(a.garden);
    expect(c.garden).toEqual(a.garden);
    expect(a.garden.year).toBe(2027);
  });

  it('places a turned bed and its corner square where v8 drew them', () => {
    const raw = structuredClone(first);
    const g = garden(raw);
    const c = g.containers[0]!;
    c.rotation = 90;
    c.x = 100;
    c.y = 50;
    // Column 0, row 0 of a bed turned a quarter clockwise is the top right of its footprint.
    g.plantings = [{ ...g.plantings[0]!, cells: { col: 0, row: 0, w: 2, h: 1 }, count: 2 }];
    const b = convert(raw);
    const bed = b.garden.beds[0]!;
    const cell = g.cellCm / 2.54;
    expect(bed.rot).toBe(90);
    expect(Math.abs(bed.x - (100 / 2.54 + (c.rows * cell) / 2))).toBeLessThanOrEqual(0.125);
    expect(Math.abs(bed.y - (50 / 2.54 + (c.cols * cell) / 2))).toBeLessThanOrEqual(0.125);
    const p = b.garden.plantings[0]!;
    const [x, y] = toGarden(bed, p.x, p.y);
    // v8: that patch covers footprint square column rows-1, rows 0 and 1. Walls trim under 2 in.
    expect(Math.abs(x - (100 / 2.54 + (c.rows - 0.5) * cell))).toBeLessThanOrEqual(1);
    expect(Math.abs(y - (50 / 2.54 + cell))).toBeLessThanOrEqual(1);
    expectInside(b);
  });

  it('carries dates, notes, harvests and a variety of a library plant', () => {
    const raw = structuredClone(first);
    const g = garden(raw);
    g.customPlants = [{ id: 'mine', name: 'Grandpa’s tomato', parent: 'tomato', category: 'Vegetable', frost: 'tender', maturity: { days: 95, from: 'transplant' } }];
    g.plantings[0] = { ...g.plantings[0]!, plantId: 'mine', notes: 'x'.repeat(2500), actual: { bedIn: '2027-05-20' }, anchor: { kind: 'pinned', bedIn: '2027-05-18' } };
    g.harvests = [{ id: 'h1', plantId: 'mine', date: '2027-08-01', grams: 283.49523125, count: 3 }];
    g.name = 'N'.repeat(80);
    const b = convert(raw);
    const p = b.garden.plantings[0]!;
    expect(p).toMatchObject({ plantId: 'tomato', variety: 'Grandpa’s tomato', actual: { bedIn: '2027-05-20' }, anchor: { kind: 'pinned', bedIn: '2027-05-18' } });
    expect(p.note).toHaveLength(2000);
    expect(b.garden.name).toHaveLength(60);
    expect(b.garden.picked).toEqual([{ id: 'h1', plantId: 'tomato', on: '2027-08-01', oz: 10, count: 3 }]);
  });

  it('reports an unknown plant and leaves it out', () => {
    const raw = structuredClone(first);
    const g = garden(raw);
    const before = g.plantings.length;
    g.customPlants = [{ id: 'odd', name: 'Moon melon', category: 'Vegetable', frost: 'tender', maturity: { days: 90, from: 'sow' } }];
    g.plantings[0]!.plantId = 'odd';
    const b = convert(raw);
    expect(b.plantings).toBe(before - 1);
    expect(b.garden.plantings.some((p) => p.plantId === 'odd')).toBe(false);
    expect(b.left.join(' ')).toContain('Moon melon');
    for (const s of b.left) expect(s).not.toContain('\u2014');
  });

  it('replaces ids v9 cannot take and keeps plantings with their bed', () => {
    const raw = structuredClone(first);
    const g = garden(raw);
    g.containers[0]!.id = 'bad id!';
    for (const p of g.plantings) p.containerId = 'bad id!';
    const b = convert(raw);
    expect(b.plantings).toBe(g.plantings.length);
    expect(b.garden.plantings.every((p) => p.bedId === b.garden.beds[0]!.id)).toBe(true);
  });

  it('uses the built-in town near home and keeps a far one', () => {
    expect(convert(first).garden.climate).toEqual(eastCanton());
    const far = convert(load<Envelope>('patio.export.json')).garden.climate;
    expect(far.place?.name).toBe('Edinburgh');
    expect(far.daily).toBeUndefined();
    const moved = structuredClone(first);
    garden(moved).climate.source = 'manual';
    garden(moved).climate.lastFrost = { p50: '05-01', p90: '05-20' };
    const kept = convert(moved).garden.climate;
    expect(kept.lastFrost.p90).toBe('05-20');
    expect(kept.daily).toBeDefined();
  });

  it('gives null for things that are not a v8 garden', () => {
    const v7 = JSON.parse(readFileSync(new URL('../fixtures/v7/beginner-starter.export.json', import.meta.url), 'utf8')) as unknown;
    for (const junk of [null, undefined, 3, 'hello', [], {}, { doc: null }, v7, { schemaVersion: 2, gardens: [] }, { schemaVersion: 1, gardens: [] }, { ...first, schemaVersion: 2 }]) {
      expect(fromV8(junk)).toBeNull();
    }
  });

  it('keeps what it can of a damaged document', () => {
    const raw = structuredClone(first);
    const g = garden(raw);
    (g.containers as unknown[]).push({ id: 'half', form: 'grid' }, null);
    (g.plantings as unknown[]).push({ plantId: 'tomato' }, 7);
    g.plantings[0]!.anchor = { kind: 'au' };
    g.climate = { source: 'computed' };
    delete g.harvests;
    delete g.journal;
    const b = convert(raw);
    expect(b.beds).toBe(1);
    expect(b.plantings).toBe(garden(first).plantings.length);
    expect(b.left.length).toBeGreaterThanOrEqual(3);

    const cutShort = structuredClone(first);
    delete (garden(cutShort) as Partial<OldGarden>).plantings;
    expect(convert(cutShort).plantings).toBe(0);
    expect(fromV8({ schemaVersion: 1, gardens: [null] })).toBeNull();
  });

  it('never throws on hostile input', () => {
    const trap = {
      get doc(): never {
        throw new Error('no');
      },
    };
    expect(fromV8(trap)).toBeNull();
  });
});

describe('readV8', () => {
  const text = readFileSync(new URL('../fixtures/v8/first-bed.storage.json', import.meta.url), 'utf8');
  const kv = (value: string | null) => ({ getItem: (k: string) => (k === V8_KEY ? value : null) });

  it('reads the v8 save', () => {
    expect(readV8(kv(text))?.beds).toBe(1);
  });

  it('gives null when there is nothing, or the text is cut off, or storage is blocked', () => {
    expect(readV8(kv(null))).toBeNull();
    expect(readV8(kv(text.slice(0, text.length / 2)))).toBeNull();
    expect(
      readV8({
        getItem: () => {
          throw new Error('SecurityError');
        },
      }),
    ).toBeNull();
  });
});
