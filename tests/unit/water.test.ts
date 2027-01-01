import { describe, expect, it } from 'vitest';
import { dayFromParts, toIso } from '../../src/domain/dates';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, exampleGarden, newPlanting } from '../../src/garden/home';
import { siteOf } from '../../src/garden/site';
import { fetchWeather } from '../../src/platform/weather';
import { rainBarrelDays, seasonGallons, waterBeds, weekPlan, type Weather } from '../../src/science/water';

const JUL15 = dayFromParts(2027, 7, 15);
const week = (et0In: number, rainIn = 0): Weather[] => Array.from({ length: 7 }, (_, i) => ({ day: JUL15 + i, rainIn, et0In, minF: 68, maxF: 90 }));

function tomatoBed() {
  const g = emptyGarden(2027);
  g.beds.push(bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, 'b', 'Tomatoes'));
  for (const x of [-36, -12, 12, 36]) for (const y of [-11, 11]) g.plantings.push(newPlanting('tomato', 'b', x, y, 20, 20, 2027));
  return siteOf(g);
}
function pot(preset: string, plant: string) {
  const g = emptyGarden(2027);
  const b = bedFromPreset(presetById(preset), 0, { x: 0, y: 0 }, 'p', 'Pot');
  g.beds.push(b);
  g.plantings.push(newPlanting(plant, 'p', 0, 0, 10, 10, 2027));
  return siteOf(g);
}

describe('watering', () => {
  it('gives a 4x8 bed of full-grown tomatoes 20 to 30 gallons in a hot dry week', () => {
    const [b] = waterBeds(tomatoBed(), JUL15, week(0.2));
    expect(b!.gallons).toBeGreaterThanOrEqual(20);
    expect(b!.gallons).toBeLessThanOrEqual(30);
    expect(b!.inches).toBeGreaterThanOrEqual(1);
    expect(b!.inches).toBeLessThanOrEqual(1.6);
    expect(b!.text).toMatch(/^(Once|Twice) a week, about \d+ gallons/);
  });
  it('gives a pepper in a 5 gallon bucket half a gallon to a gallon a day in heat, every day', () => {
    const [b] = waterBeds(pot('bucket', 'pepper'), JUL15, week(0.24));
    expect(b!.gallons / 7).toBeGreaterThanOrEqual(0.5);
    expect(b!.gallons / 7).toBeLessThanOrEqual(1);
    expect(b!.howOften).toBe('every day');
  });
  it('takes real rain off, and a soaking week needs nothing in an open bed', () => {
    const s = tomatoBed();
    const dry = waterBeds(s, JUL15, week(0.2))[0]!.gallons;
    const some = waterBeds(s, JUL15, week(0.2, 0.12))[0]!.gallons;
    expect(some).toBeLessThan(dry);
    expect(waterBeds(s, JUL15, week(0.2, 0.5))[0]).toMatchObject({ gallons: 0, howOften: 'not this week', days: [] });
  });
  it('knows pots catch little rain: a wet week waters the bed but not the bucket', () => {
    const b = waterBeds(pot('bucket', 'pepper'), JUL15, week(0.2, 0.15))[0]!;
    expect(b.gallons).toBeGreaterThan(1.5);
  });
  it('asks for nothing in winter', () => {
    for (const b of waterBeds(siteOf(exampleGarden(2027)), dayFromParts(2027, 1, 10))) expect(b.gallons).toBe(0);
  });
  it('makes the week add up to the beds', () => {
    const s = siteOf(exampleGarden(2027));
    const beds = waterBeds(s, JUL15), days = weekPlan(s, JUL15);
    expect(days.map((d) => d.day)).toEqual(Array.from({ length: 7 }, (_, i) => JUL15 + i));
    for (const b of beds) expect(b.days.length > 0).toBe(b.gallons > 0);
    const total = beds.reduce((n, b) => n + b.gallons, 0);
    expect(Math.abs(days.reduce((n, d) => n + d.gallons, 0) - total)).toBeLessThan(total * 0.1 + 1);
  });
  it('peaks in July, and a 55 gallon barrel lasts days, not weeks', () => {
    const s = siteOf(exampleGarden(2027));
    const months = seasonGallons(s);
    expect(months).toHaveLength(12);
    expect(months.reduce((a, b) => (b.gallons > a.gallons ? b : a)).month).toBe(7);
    expect(months[0]!.gallons).toBe(0);
    const d = rainBarrelDays(s, 55, JUL15);
    expect(d).toBeGreaterThanOrEqual(3);
    expect(d).toBeLessThanOrEqual(20);
    expect(rainBarrelDays(s, 110, JUL15)).toBeGreaterThan(d);
  });
});

describe('the live weather', () => {
  const daily = { time: ['2027-07-15', '2027-07-16'], temperature_2m_min: [60, 61], temperature_2m_max: [85, 86], precipitation_sum: [0, 0.4], et0_fao_evapotranspiration: [0.2, null] };
  const box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('asks for a rounded spot in US units and leaves out days with holes', async () => {
    let asked = '';
    const days = await fetchWeather(40.123456, -80.98765, { fetch: async (u) => { asked = String(u); return reply({ daily }); }, storage: null });
    const q = new URL(asked).searchParams;
    expect([q.get('latitude'), q.get('longitude'), q.get('timezone'), q.get('temperature_unit'), q.get('precipitation_unit')]).toEqual(['40.12', '-80.99', 'auto', 'fahrenheit', 'inch']);
    expect(days!.map((d) => toIso(d.day))).toEqual(['2027-07-15']);
    expect(days![0]).toMatchObject({ rainIn: 0, et0In: 0.2, minF: 60, maxF: 85 });
  });
  it('keeps the answer 3 hours, for that place only', async () => {
    let calls = 0;
    const o = { fetch: async () => { calls++; return reply({ daily }); }, storage: box() };
    const H = 3_600_000;
    await fetchWeather(40, -80, { ...o, now: 0 });
    await fetchWeather(40, -80, { ...o, now: 2.9 * H });
    expect(calls).toBe(1);
    await fetchWeather(41, -80, { ...o, now: 2.9 * H });
    expect(calls).toBe(2);
    await fetchWeather(41, -80, { ...o, now: 6 * H });
    expect(calls).toBe(3);
  });
  it('never throws', async () => {
    const bad = [async () => { throw new Error('offline'); }, async () => reply({}, 500), async () => reply({ daily: { time: 'x' } }), async () => new Response('<html>')];
    for (const fetch of bad) expect(await fetchWeather(40, -80, { fetch, storage: null })).toBeNull();
    expect(await fetchWeather(NaN, 0, { storage: null })).toBeNull();
  });
});
