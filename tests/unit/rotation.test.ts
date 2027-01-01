import { describe, expect, it } from 'vitest';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, newPlanting } from '../../src/garden/home';
import type { Garden } from '../../src/garden/model';
import { rotationWarnings } from '../../src/science/rotation';

function garden(year: number, plants: string[], preset = 'wood-bed', bedId = 'b', name = 'Back bed'): Garden {
  const g = emptyGarden(year);
  g.beds.push(bedFromPreset(presetById(preset), 0, { x: 0, y: 0 }, bedId, name));
  plants.forEach((id, i) => g.plantings.push(newPlanting(id, bedId, i * 12, 0, 12, 12, year, { id: `${year}-${i}` })));
  return g;
}

describe('rotation', () => {
  it('has nothing to say in the first year', () => expect(rotationWarnings(null, garden(2027, ['tomato']))).toEqual([]));
  it('warns when a relative goes back in, in one line that names both', () => {
    const [w, ...more] = rotationWarnings(garden(2026, ['tomato']), garden(2027, ['pepper']));
    expect(more).toEqual([]);
    expect(w).toMatchObject({ bedId: 'b', family: 'Solanaceae', last: ['tomato'], now: ['pepper'] });
    expect(w!.text).toMatch(/^Tomatoes grew in Back bed last year, and sweet peppers are the same family\./);
  });
  it('is quiet about other families, flowers and a real move', () => {
    expect(rotationWarnings(garden(2026, ['tomato']), garden(2027, ['carrot', 'lettuce', 'bush-bean']))).toEqual([]);
    expect(rotationWarnings(garden(2026, ['lettuce']), garden(2027, ['lettuce']))).toEqual([]);
    expect(rotationWarnings(garden(2026, ['kale']), garden(2027, ['sweet-alyssum']))).toEqual([]);
    expect(rotationWarnings(garden(2026, ['tomato'], 'wood-bed', 'x', 'Other')!, garden(2027, ['tomato']))).toEqual([]);
  });
  it('covers all five families', () => {
    const pairs: [string, string][] = [['tomato', 'potato'], ['kale', 'broccoli'], ['zucchini', 'cucumber'], ['onion', 'garlic'], ['pea', 'bush-bean']];
    for (const [a, b] of pairs) expect(rotationWarnings(garden(2026, [a]), garden(2027, [b])), `${a} ${b}`).toHaveLength(1);
  });
  it('matches a redrawn bed by name, and tells pots to change the mix', () => {
    const [w] = rotationWarnings(garden(2026, ['tomato'], 'bucket', 'old', 'Bucket'), garden(2027, ['tomato'], 'bucket', 'new', 'bucket '));
    expect(w!.text).toContain('fresh potting mix');
  });
  it('does not call garlic that is still in the ground a repeat', () => {
    const last = garden(2026, ['garlic']), now = garden(2027, []);
    now.plantings.push(last.plantings[0]!);
    expect(rotationWarnings(last, now)).toEqual([]);
  });
});
