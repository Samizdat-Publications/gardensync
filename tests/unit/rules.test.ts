// The promises the planner makes while you plant: what it refuses, what it lets you do, and why.
// North is up (-y), so something at a larger y stands to the south and throws its shade north.
import { describe, expect, it } from 'vitest';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, exampleGarden, newPlanting } from '../../src/garden/home';
import type { Bed, Garden, Planting } from '../../src/garden/model';
import { siteOf } from '../../src/garden/site';
import { crop } from '../../src/science/body';
import { judge, nearestGood, troubles, type FitCode } from '../../src/science/fit';
import { linksOf } from '../../src/science/friends';

const YEAR = 2027;
const bed = (preset: string, w: number, l: number, h: number, at = { x: 0, y: 0 }, id = 'b1'): Bed => ({ ...bedFromPreset(presetById(preset), 0, at, id, 'Bed'), w, l, h });
const garden = (beds: Bed[], plantings: Planting[] = [], more: Partial<Garden> = {}): Garden => ({ ...emptyGarden(YEAR), beds, plantings, ...more });
/** One plant, or a block of them, at the library's own spacing. */
const at = (id: string, x: number, y: number, nx = 1, ny = 1, bedId = 'b1', more: Partial<Planting> = {}) => {
  const s = crop(id)!.body.spacingIn;
  return newPlanting(id, bedId, x, y, s * nx, s * ny, YEAR, more);
};
const blocks = (g: Garden, p: Planting): FitCode[] => judge(siteOf(g), p).blocks.map((b) => b.code);
const big = bed('wood-bed', 96, 96, 17);

describe('shade', () => {
  it('refuses a pepper where a row of tomatoes will stand over it, and names the tomato', () => {
    const g = garden([big], [at('tomato', 0, 18, 4, 1)]);
    const v = judge(siteOf(g), at('pepper', 0, 0));
    const shade = v.blocks.find((b) => b.code === 'shaded');
    expect(shade?.text).toMatch(/tomato/);
    expect(shade?.who).toEqual([g.plantings[0]!.id]);
  });
  it('refuses the tomatoes too, when the pepper was there first', () => {
    const pepper = at('pepper', 0, 0);
    const v = judge(siteOf(garden([big], [pepper])), at('tomato', 0, 18, 4, 1));
    const shade = v.blocks.find((b) => b.code === 'shades');
    expect(shade?.text).toMatch(/peppers/);
    expect(shade?.who).toEqual([pepper.id]);
  });
  it('warns, with the month, when the shade only arrives late in the season', () => {
    const g = garden([big], [at('tomato', 0, 26, 4, 1)]);
    const v = judge(siteOf(g), at('pepper', 0, 0));
    expect(v.ok).toBe(true);
    expect(v.cautions.find((c) => c.code === 'later-shade')?.text).toMatch(/By September the tomato/);
    expect(judge(siteOf(garden([big], [at('pepper', 0, 0)])), at('tomato', 0, 26, 4, 1)).cautions.map((c) => c.code)).toContain('later-shades');
  });
  it('says nothing once they are a yard apart', () => {
    const v = judge(siteOf(garden([big], [at('tomato', 0, 36, 4, 1)])), at('pepper', 0, 0));
    expect([v.blocks, v.cautions]).toEqual([[], []]);
  });
  it('allows the same row on the north side, where the shade falls away', () => {
    expect(blocks(garden([big], [at('pepper', 0, 0)]), at('tomato', 0, -18, 4, 1))).toEqual([]);
  });
  it('turns with the compass: with the garden facing south, the good side swaps', () => {
    const turned = { north: 180 };
    expect(blocks(garden([big], [at('pepper', 0, 0)], turned), at('tomato', 0, 18, 4, 1))).toEqual([]);
    expect(blocks(garden([big], [at('pepper', 0, 0)], turned), at('tomato', 0, -18, 4, 1))).toContain('shades');
  });
  it('lets spring lettuce have the sun before the tomatoes are tall', () => {
    const v = judge(siteOf(garden([big], [at('tomato', 0, 18, 4, 1)])), at('lettuce', 0, 0, 3, 1));
    expect(v.blocks.filter((b) => b.code === 'shaded')).toEqual([]);
  });
});

describe('room', () => {
  it('refuses a second tomato a foot from the first and says how far apart they go', () => {
    const v = judge(siteOf(garden([big], [at('tomato', 0, 0)])), at('tomato', 12, 0));
    const crowd = v.blocks.find((b) => b.code === 'crowd');
    expect(crowd?.text).toMatch(/stems of these two \d+ inches apart/);
  });
  it('accepts tomatoes at their own spacing', () => {
    expect(blocks(garden([big], [at('tomato', -12, 0)]), at('tomato', 12, 0))).not.toContain('crowd');
  });
  it('lets a fall crop follow where a spring crop has come out', () => {
    const spring = at('radish', 0, 0, 3, 3);
    const fall = at('kale', 0, 0, 1, 1, 'b1', { anchor: { kind: 'auto', window: 'fall', season: YEAR, offsetDays: 0 } });
    expect(blocks(garden([big], [spring]), fall)).not.toContain('crowd');
  });
  it('keeps stems off the boards', () => {
    expect(blocks(garden([big]), at('tomato', 47, 0))).toEqual(['outside']);
  });
});

describe('soil', () => {
  const bucket = bed('bucket', 12, 12, 14.5);
  it('fits one pepper in a five gallon bucket, and not a second', () => {
    expect(blocks(garden([bucket]), at('pepper', 0, 0))).toEqual([]);
    expect(judge(siteOf(garden([bucket], [at('pepper', -2, 0)])), at('pepper', 2, 0)).ok).toBe(false);
  });
  it('refuses a winter squash in a bucket, and says how much soil it wants', () => {
    const v = judge(siteOf(garden([bucket])), at('winter-squash', 0, 0));
    expect(v.blocks.some((b) => b.code === 'volume' && /gallons/.test(b.text))).toBe(true);
  });
  it('refuses a deep root in a window box', () => {
    const box = bed('window-box', 30, 8, 7);
    expect(judge(siteOf(garden([box])), at('tomato', 0, 0)).ok).toBe(false);
  });
});

describe('a better place', () => {
  it('finds somewhere that really works when a spot is refused', () => {
    const g = garden([big], [at('pepper', 0, 0)]);
    const hit = nearestGood(siteOf(g), at('tomato', 4, 4), 4000)!;
    expect(hit).not.toBeNull();
    expect(judge(siteOf(g), hit.planting).ok).toBe(true);
    expect(hit.moved).toBeLessThan(48);
  });
});

describe('the example garden', () => {
  const s = siteOf(exampleGarden(YEAR));
  it('breaks none of its own rules', () => {
    expect(troubles(s).filter((t) => !t.verdict.ok).map((t) => s.planted.get(t.planting)!.crop.id)).toEqual([]);
  });
  it('has friendships to show', () => {
    expect(linksOf(s).filter((l) => l.good).length).toBeGreaterThan(5);
  });
});
