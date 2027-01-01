// The jobs between planting and picking: that each comes at its moment, comes round when it should,
// and stays away from people it would only confuse.
import { describe, expect, it } from 'vitest';
import { dayFromParts, toDay, toIso } from '../../src/domain/dates';
import { bedFromPreset, presetById } from '../../src/garden/catalog';
import { emptyGarden, newPlanting } from '../../src/garden/home';
import type { Garden, Planting } from '../../src/garden/model';
import { siteOf } from '../../src/garden/site';
import { careJobs, comesRound, inNorthAmerica } from '../../src/science/care';
import { planJobs } from '../../src/science/plan';

const YEAR = 2027;
const open = bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, 'b1', 'Back bed');
const bag = bedFromPreset(presetById('grow-bag'), 0, { x: 90, y: 0 }, 'b2', 'Bag');
const at = (id: string, x = 0, bedId = 'b1', more: Partial<Planting> = {}) => newPlanting(id, bedId, x, 0, 18, 18, YEAR, more);
const make = (plantings: Planting[], more: Partial<Garden> = {}): Garden => ({ ...emptyGarden(YEAR), beds: [open, bag], plantings, ...more });
const jobs = (g: Garden) => careJobs(siteOf(g), toDay);
const kinds = (g: Garden) => jobs(g).map((j) => j.kind);

describe('care through the season', () => {
  it('hills potatoes twice, after they come up and before they bloom', () => {
    const p = at('potato'), g = make([p]), life = siteOf(g).planted.get(p.id)!.life;
    const [a, b] = jobs(g).filter((j) => j.kind === 'hill' || j.kind === 'hill2');
    expect(a!.day).toBeGreaterThan(life.in + 14);
    expect(b!.day).toBeGreaterThan(a!.day + 7);
    expect(b!.day).toBeLessThan(life.out!);
  });
  it('covers broccoli the day it goes in, and reminds only those who covered the squash to let the bees in', () => {
    const b = at('broccoli', -30), z = at('zucchini', 30), g = make([b, z]), s = siteOf(g);
    expect(jobs(g).find((j) => j.kind === 'guard' && j.plantings.includes(b.id))!.day).toBe(s.planted.get(b.id)!.life.in);
    const off = (x: Garden) => jobs(x).find((j) => j.kind === 'uncover' && j.plantings.includes(z.id));
    expect(off(g)).toBeUndefined();
    const covered = off({ ...g, done: { [`${z.id}:guard`]: toIso(s.planted.get(z.id)!.life.in) } })!;
    expect(covered.day).toBeGreaterThan(s.planted.get(z.id)!.life.in + 14);
    expect(covered.day).toBeLessThan(s.planted.get(z.id)!.life.pick!.start);
  });
  it('does not send anyone outside North America looking for its insects', () => {
    const far = { ...emptyGarden(YEAR).climate, place: { name: 'Leeds', lat: 53.8, lon: -1.55 } } as Garden['climate'];
    expect(inNorthAmerica(siteOf(make([at('zucchini')])))).toBe(true);
    expect(inNorthAmerica(siteOf(make([at('zucchini')], { climate: far })))).toBe(false);
  });
  it('snaps scapes only on garlic that is growing toward this summer', () => {
    expect(kinds(make([at('garlic', 0, 'b1', { anchor: { kind: 'auto', window: 'overwinter', season: YEAR, offsetDays: 0 } })]))).toContain('scapes');
  });
  it('never dates a job after its plant has come out', () => {
    const g = make(['tomato', 'potato', 'onion', 'zucchini', 'broccoli', 'sweet-corn', 'basil', 'cucumber'].map((id, i) => at(id, i * 2)));
    const s = siteOf(g);
    for (const j of jobs(g)) for (const id of j.plantings) expect([j.title, j.day <= (s.planted.get(id)!.life.out ?? Infinity)]).toEqual([j.title, true]);
  });
});

describe('jobs that come round', () => {
  const day = dayFromParts(YEAR, 6, 1), every = { days: 7, until: day + 30 };
  it('waits for the first day, moves on a week each time, and ends', () => {
    expect(comesRound(day, every, null)).toEqual({ day, done: false });
    expect(comesRound(day, every, day + 2)).toEqual({ day: day + 9, done: false });
    expect(comesRound(day, every, day + 28)).toEqual({ day, done: true });
  });
  it('a tick in the garden moves the job in the list instead of crossing it out', () => {
    const p = at('tomato'), g = make([p]);
    const j = planJobs(siteOf(g)).find((x) => x.every && x.plantings.includes(p.id))!;
    expect(j).toBeDefined();
    const again = planJobs(siteOf({ ...g, done: { [`${p.id}:${j.kind}`]: toIso(j.day) } })).find((x) => x.id === j.id)!;
    expect(again.done).toBe(false);
    expect(again.day).toBe(j.day + j.every!.days);
  });
});

it('a plan never has two jobs with the same id, so a tick only ever ticks one', () => {
  const g = make([at('tomato', -36), at('pepper', -12), at('pea', 12), at('lettuce', 30), at('potato', 0, 'b2'), at('broccoli', 42)]);
  const ids = planJobs(siteOf(g)).map((j) => j.id);
  expect(ids.length).toBe(new Set(ids).size);
});
