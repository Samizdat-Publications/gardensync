import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allCrops } from '../../src/science/body';
import rows from '../../src/world/sprites.json';

describe('the plant paintings', () => {
  it('every plant has its own: in the garden, on the shelf and in the kitchen', () => {
    const ids = allCrops().map((c) => c.id).sort();
    for (const dir of ['plants', 'shelf', 'harvest']) {
      const there = new Set(readdirSync(`public/art/${dir}`));
      expect(ids.filter((id) => !there.has(`${id}.webp`)), dir).toEqual([]);
    }
    expect(ids.filter((id) => !(id in rows))).toEqual([]);
  });
  it('four figures each, with sensible measurements', () => {
    for (const [id, row] of Object.entries(rows as Record<string, number[]>)) {
      expect(row, id).toHaveLength(16);
      for (let i = 0; i < 16; i += 4) {
        expect(row[i]!, id).toBeGreaterThan(20);
        expect(row[i + 1]!, id).toBeGreaterThan(20);
        expect(row[i + 2]!, id).toBeGreaterThan(50);
        expect(row[i + 2]!, id).toBeLessThan(950);
      }
    }
  });
});
