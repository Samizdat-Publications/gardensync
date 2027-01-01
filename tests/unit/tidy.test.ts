import { describe, expect, it } from 'vitest';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, newPlanting } from '../../src/garden/home';
import type { Garden } from '../../src/garden/model';
import { siteOf } from '../../src/garden/site';
import { troubles } from '../../src/science/fit';
import { tidy } from '../../src/science/tidy';

function yard(size = 0): Garden {
  const g = emptyGarden(2027);
  g.beds.push(bedFromPreset(presetById('wood-bed'), size, { x: 0, y: 0 }, 'bed', 'Bed'));
  return g;
}
const add = (g: Garden, id: string, x: number, y: number, more = {}) => { const p = newPlanting(id, 'bed', x, y, 24, 24, 2027, more); g.plantings.push(p); return p.id; };

describe('sorting out a crowded garden', () => {
  it('leaves a garden with no trouble exactly as it is', async () => {
    const g = yard();
    add(g, 'tomato', -30, 0); add(g, 'tomato', 30, 0);
    const r = await tidy(g);
    expect(r).toEqual({ garden: g, moved: [], stuck: [] });
  });
  it('moves one of two tomatoes that stand too close, and only that one', async () => {
    const g = yard();
    add(g, 'tomato', -6, 0); add(g, 'tomato', 6, 0);
    expect(troubles(siteOf(g))).toHaveLength(2);
    const r = await tidy(g);
    expect(r.moved).toHaveLength(1);
    expect(r.stuck).toEqual([]);
    expect(troubles(siteOf(r.garden))).toEqual([]);
    expect(r.garden.plantings.map((p) => p.id)).toEqual(g.plantings.map((p) => p.id));
  });
  it('never takes a plant out: what has no room stays where it was and is named', async () => {
    const g = yard(5);
    for (const [x, y] of [[-10, -10], [10, -10], [-10, 10], [10, 10], [0, 0]] as const) add(g, 'zucchini', x, y);
    const r = await tidy(g);
    expect(r.garden.plantings).toHaveLength(5);
    expect(r.stuck.length).toBeGreaterThan(0);
    for (const id of r.stuck) expect(r.garden.plantings.find((p) => p.id === id)).toEqual(g.plantings.find((p) => p.id === id));
  });
  it('leaves alone what the gardener insisted on', async () => {
    const g = yard();
    const mine = add(g, 'tomato', -6, 0, { forced: true });
    add(g, 'tomato', 6, 0);
    const r = await tidy(g);
    expect(r.moved).not.toContain(mine);
    expect(troubles(siteOf(r.garden))).toEqual([]);
  });
});
