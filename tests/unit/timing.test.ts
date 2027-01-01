import { afterEach, describe, expect, it } from 'vitest';
import { dayFromParts, partsFromDay } from '../../src/domain/dates';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, newPlanting, setYearNow } from '../../src/garden/home';
import type { Bed, Garden } from '../../src/garden/model';
import { lifeOf, siteOf } from '../../src/garden/site';
import { soilGallons, soilThick } from '../../src/garden/shapes';
import { allCrops, crop } from '../../src/science/body';
import { judge } from '../../src/science/fit';
import { planJobs, nextJob } from '../../src/science/plan';
import { bestSpot, trial } from '../../src/science/suggest';
import { lateStart, setToday, timed, tooLate } from '../../src/science/timing';

const Y = 2027;
const on = (m: number, d: number) => { setToday(dayFromParts(Y, m, d)); setYearNow(Y); return dayFromParts(Y, m, d); };
const withBeds = (...list: [string, number][]): { g: Garden; beds: Bed[] } => {
  const beds = list.map(([id, size], i) => bedFromPreset(presetById(id), size, { x: i * 140, y: 0 }, `b${i}`, `Bed ${i + 1}`));
  return { g: { ...emptyGarden(Y), beds }, beds };
};
afterEach(() => { setToday(null); setYearNow(0); });

describe('planting from today on', () => {
  it('never gives a new planting a job that is already in the past, on any day of the year', () => {
    const { g, beds } = withBeds(['wood-bed', 0]);
    for (const [m, d] of [[1, 2], [3, 1], [4, 10], [5, 8], [6, 15], [7, 20], [8, 25], [10, 5]] as const) {
      const t = on(m, d);
      for (const c of allCrops()) {
        const p = trial(c, beds[0]!, 0, 0, g);
        if (tooLate(p, g) !== null) continue;
        const ph = lifeOf(p, c, g).phases;
        expect(ph, `${c.id} on ${m}/${d}`).not.toBeNull();
        const first = ph!.indoor ? ph!.indoor.end : ph!.bedIn;
        expect(first, `${c.id} on ${m}/${d}`).toBeGreaterThanOrEqual(t);
      }
    }
  });
  it('leaves the best day alone when it is still to come', () => {
    const { g } = withBeds(['wood-bed', 0]);
    on(1, 2);
    const p = newPlanting('tomato', 'b0', 0, 0, 20, 20, Y);
    expect(timed(p, g)).toBe(p);
  });
  it('in May: mint goes in today, lettuce still can, peas wait for another year or fall', () => {
    const t = on(5, 8);
    const { g, beds } = withBeds(['wood-bed', 0]);
    const at = (id: string) => lifeOf(trial(crop(id)!, beds[0]!, 0, 0, g), crop(id)!, g).life.in;
    expect(at('mint')).toBe(t);
    expect(at('lettuce')).toBe(t);
    expect(at('tomato')).toBeGreaterThan(t);
    expect(at('radish')).toBeGreaterThanOrEqual(t);
  });
  it('says it is too late, and when to come back, instead of planning the impossible', () => {
    on(10, 5);
    const { g, beds } = withBeds(['wood-bed', 0]);
    const v = judge(siteOf(g), trial(crop('tomato')!, beds[0]!, 0, 0, g));
    expect(v.ok).toBe(false);
    expect(v.blocks[0]!.code).toBe('late');
    expect(v.blocks[0]!.text).toMatch(/^It is too late to start tomatoes here this year\. The next good day is (April|May)/);
  });
  it('the first job for somebody starting in May is soil, then planting, never picking', () => {
    const t = on(5, 8);
    const { g, beds } = withBeds(['clay-pot', 0], ['bucket', 0]);
    const plantings = [trial(crop('mint')!, beds[0]!, 0, 0, g), trial(crop('tomato')!, beds[1]!, 0, 0, g)];
    const jobs = planJobs(siteOf({ ...g, plantings }));
    expect(nextJob(jobs, t)!.title).toBe('Fill your pots with soil');
    const mint = jobs.filter((j) => j.plantId === 'mint');
    expect(mint[0]!.kind).toMatch(/plant/);
    expect(mint[0]!.day).toBe(t);
    for (const j of jobs) expect(j.until, j.title).toBeGreaterThanOrEqual(t);
  });
  it('a packet started a week late still goes in, a week later; a month late means plants from the store', () => {
    const { g } = withBeds(['wood-bed', 0]);
    const p = { ...newPlanting('tomato', 'b0', 0, 0, 20, 20, Y), method: 'indoor' as const };
    const best = lifeOf(p, crop('tomato')!, g).phases!;
    const week = best.indoor!.end + 7;
    setToday(week);
    const soon = timed(p, g);
    expect(soon.method).toBe('indoor');
    const ph = lifeOf(soon, crop('tomato')!, g).phases!;
    expect(ph.indoor!.end).toBeGreaterThanOrEqual(week);
    expect(ph.bedIn - best.bedIn).toBeGreaterThan(0);
    expect(ph.bedIn - best.bedIn).toBeLessThanOrEqual(14);
    setToday(best.indoor!.end + 30);
    expect(timed(p, g).method).toBe('bought');
  });
  it('late June is still in time for a tomato, and late July is not', () => {
    const { g, beds } = withBeds(['wood-bed', 0]);
    const t = on(6, 25);
    for (const id of ['tomato', 'okra', 'tomatillo']) {
      const p = newPlanting(id, beds[0]!.id, 0, 0, 24, 24, Y);
      expect(tooLate(p, g), id).toBeNull();
      const q = timed(p, g), ph = lifeOf(q, crop(id)!, g).phases!;
      expect(ph.bedIn, id).toBe(t);
      expect(ph.harvest!.end - ph.harvest!.start, id).toBeGreaterThanOrEqual(20);
      expect(lateStart(q, g), id).toContain('still time');
    }
    on(7, 28);
    expect(tooLate(newPlanting('tomato', beds[0]!.id, 0, 0, 24, 24, Y), g)).not.toBeNull();
  });
  it('something already growing keeps its own day', () => {
    on(5, 8);
    const { g } = withBeds(['wood-bed', 0]);
    const p = { ...newPlanting('pea', 'b0', 0, 0, 12, 12, Y), actual: { bedIn: `${Y}-04-02` } };
    expect(timed(p, g)).toBe(p);
    expect(partsFromDay(lifeOf(p, crop('pea')!, g).life.in)).toMatchObject({ month: 4, day: 2 });
  });
});

describe('pots', () => {
  const reason = (preset: string, size: number, id: string) => {
    const { g, beds } = withBeds([preset, size]);
    return judge(siteOf(g), trial(crop(id)!, beds[0]!, 0, 0, g));
  };
  it('a tomato in an 8 inch pot is refused for the pot, not for the edge', () => {
    const v = reason('clay-pot', 1, 'tomato');
    expect(v.ok).toBe(false);
    expect(v.blocks.map((b) => b.code)).toContain('volume');
    expect(v.blocks.map((b) => b.code)).not.toContain('outside');
    expect(v.blocks.find((b) => b.code === 'volume')!.text).toMatch(/^Too small\. Tomatoes need at least 4 gallons/);
    expect(v.sun).toBeGreaterThan(8);
  });
  it('a zucchini in a bucket is allowed with a word about water; a pepper needs none', () => {
    const z = reason('bucket', 0, 'zucchini');
    expect(z.ok).toBe(true);
    expect(z.cautions.map((c) => c.code)).toContain('small-pot');
    expect(reason('bucket', 0, 'pepper').cautions.map((c) => c.code)).not.toContain('small-pot');
  });
  it('mint belongs in a pot of its own, and the best spot knows it', () => {
    expect(reason('clay-pot', 0, 'mint').ok).toBe(true);
    const { g } = withBeds(['wood-bed', 0], ['clay-pot', 0]);
    expect(bestSpot(siteOf(g), crop('mint')!)!.planting.bedId).toBe('b1');
    expect(reason('wood-bed', 0, 'mint').cautions.map((c) => c.code)).toContain('spreads');
  });
  it('a bed on legs holds a shallow box of soil, not a column of it', () => {
    const { beds } = withBeds(['table-bed', 0]);
    expect(soilThick(beds[0]!)).toBe(9);
    expect(soilGallons(beds[0]!) / 7.48).toBeLessThan(6.5);
  });
});
