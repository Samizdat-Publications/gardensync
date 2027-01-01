import { describe, expect, it } from 'vitest';
import { dayLength, sunAt, sunRays } from '../../src/science/sun';
import { shadeBlame, sunHoursAt, type Caster } from '../../src/science/shade';

const LAT = 40.787;
describe('the sun over East Canton', () => {
  it('stands at the right height at noon', () => {
    expect(sunAt(LAT, 172, 12).alt).toBeCloseTo(90 - LAT + 23.44, 0);
    expect(sunAt(LAT, 355, 12).alt).toBeCloseTo(90 - LAT - 23.44, 0);
  });
  it('rises in the east, is south at noon and sets in the west', () => {
    expect(sunAt(LAT, 80, 7).az).toBeGreaterThan(80);
    expect(sunAt(LAT, 80, 7).az).toBeLessThan(110);
    expect(sunAt(LAT, 80, 12).az).toBeCloseTo(180, 0);
    expect(sunAt(LAT, 80, 17).az).toBeGreaterThan(250);
  });
  it('has about 15 hours of day in June and 9.3 in December', () => {
    expect(dayLength(LAT, 172)).toBeCloseTo(15.1, 0);
    expect(dayLength(LAT, 355)).toBeCloseTo(9.25, 0);
  });
});

const tomato: Caster = { id: 'tomato', x: 0, y: 0, base: 11, h: 66, r: 12, density: 0.75 };
describe('shade', () => {
  const july = sunRays(LAT, 196, 0);
  it('open ground gets a long July day', () => {
    expect(sunHoursAt(0, 0, 11, july, [])).toBeGreaterThan(12);
  });
  it('a row of tomatoes shades its north side more than its south side', () => {
    const row = [-48, -24, 0, 24, 48].map((x, i) => ({ ...tomato, id: `t${i}`, x }));
    const north = sunHoursAt(0, -18, 14, july, row);
    const south = sunHoursAt(0, 18, 14, july, row);
    expect(north).toBeLessThan(south - 1);
  });
  it('turning the garden around swaps the sides', () => {
    const row = [-48, -24, 0, 24, 48].map((x, i) => ({ ...tomato, id: `t${i}`, x }));
    const turned = sunRays(LAT, 196, 180);
    expect(sunHoursAt(0, -18, 14, turned, row)).toBeGreaterThan(sunHoursAt(0, 18, 14, turned, row) + 1);
  });
  it('names the plant that takes the light', () => {
    const far = { ...tomato, id: 'far', x: 200 };
    expect(shadeBlame(0, -16, 14, july, [far, tomato])[0]?.id).toBe('tomato');
  });
  it('a fence on the south side darkens the soil behind it in spring', () => {
    const fence: Caster = { id: 'fence', x: 0, y: 20, base: 0, h: 72, r: 0, density: 1, box: { hx: 100, hy: 2, rot: 0 } };
    const april = sunRays(LAT, 105, 0);
    expect(sunHoursAt(0, 0, 4, april, [fence])).toBeLessThan(sunHoursAt(0, 0, 4, april, []) * 0.6);
  });
});
