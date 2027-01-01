import { describe, expect, it } from 'vitest';
import { readInches } from '../../src/ui/parts';

describe('a size somebody typed', () => {
  it('reads feet and inches however they are written', () => {
    for (const t of ['4 ft 6', "4'6\"", '4.5 ft', '54 in', '4 feet 6 inches']) expect(readInches(t), t).toBe(54);
    expect(readInches('about six')).toBeNull();
  });
  it('takes a bare number as the unit nearer to what was there', () => {
    expect(readInches('20', 96)).toBe(240);
    expect(readInches('10', 96)).toBe(120);
    expect(readInches('24', 48)).toBe(24);
    expect(readInches('3', 48)).toBe(36);
    expect(readInches('20', 18)).toBe(20);
    expect(readInches('40', 300)).toBe(480);
    expect(readInches('17', 11)).toBe(17);
  });
});
