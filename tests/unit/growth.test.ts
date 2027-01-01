import { describe, expect, it } from 'vitest';
import { dayFromParts } from '../../src/domain/dates';
import { allCrops, crop } from '../../src/science/body';
import { sizeOn, type Life } from '../../src/science/growth';

const IN = dayFromParts(2027, 5, 15);
const life = (more: Partial<Life> = {}): Life => ({ in: IN, out: null, pick: null, perennial: true, asPlant: true, ...more });

describe('plants that take years', () => {
  it('a potted lavender is a small bush its first July and half grown by fall', () => {
    const b = crop('lavender')!.body;
    expect(sizeOn(b, life({ potted: true }), IN).h).toBeGreaterThan(6);
    expect(sizeOn(b, life({ potted: true }), IN + 70).h).toBeGreaterThan(8);
    const fall = sizeOn(b, life({ potted: true }), IN + 140).h;
    expect(fall).toBeGreaterThan(b.heightIn * 0.4);
    expect(fall).toBeLessThan(b.heightIn * 0.65);
  });
  it('the same plant from seed is smaller, and both end up the same', () => {
    const b = crop('lavender')!.body;
    expect(sizeOn(b, life(), IN + 70).h).toBeLessThan(sizeOn(b, life({ potted: true }), IN + 70).h);
    const july = dayFromParts(2030, 7, 1);
    expect(sizeOn(b, life(), july).h).toBeCloseTo(b.heightIn, 1);
    expect(sizeOn(b, life({ potted: true }), july).h).toBeCloseTo(b.heightIn, 1);
  });
  it('nothing ever shrinks in its first summer, or outgrows its full size', () => {
    for (const c of allCrops()) {
      if (c.plant.lifecycle !== 'perennial') continue;
      let last = 0;
      for (let d = 0; d <= 150; d += 5) {
        const { h } = sizeOn(c.body, life({ potted: true }), IN + d);
        expect(h, `${c.id} after ${d} days`).toBeGreaterThanOrEqual(last - 1e-9);
        expect(h, c.id).toBeLessThanOrEqual(c.body.heightIn + 1e-9);
        last = h;
      }
    }
  });
});
