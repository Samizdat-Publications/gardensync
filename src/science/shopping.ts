// Everything to buy for the plan, in the units a store sells. Seed and plant prices come from each
// plant's body record; the rest are the typical garden center figures in PRICE below. All are
// rounded guesses to plan with, not quotes.
import { dayFromParts } from '../domain/dates';
import type { Bed, Prop } from '../garden/model';
import { soilCubicFeet, soilThick, toGarden } from '../garden/shapes';
import type { Planted, Site } from '../garden/site';
import { planJobs, seedsToStart } from './plan';
import { compostFor } from './soil';
import { cap, listWords, plural } from './words';

export const PRICES_NOTE = 'Prices are rough US estimates for 2027, before tax and shipping. Your store will differ.';

export type ShopGroup = 'seeds' | 'plants' | 'sets' | 'soil' | 'compost' | 'supports' | 'trays' | 'care';
export const SHOP_GROUP_NAMES: Record<ShopGroup, string> = {
  seeds: 'Seed packets', plants: 'Young plants', sets: 'Bulbs, sets and roots', soil: 'Soil for new beds and pots', compost: 'Compost top-up', supports: 'Stakes, cages and trellis', trays: 'For starting seeds indoors', care: 'For looking after them',
};
export interface ShopLine {
  id: string;
  group: ShopGroup;
  what: string;
  many: number;
  unit: string;
  /** Estimated dollars, or null when there is no sensible guess. */
  cost: number | null;
  beds: string[];
  note?: string;
  /** Soil only. Both ways to buy it; `many` and `unit` are the cheaper one. */
  cubicFeet?: number;
  bags?: number;
  cubicYards?: number;
}
export interface Shopping {
  lines: ShopLine[];
  total: number;
  /** Lines with no price in the total. */
  unpriced: number;
  prices: string;
}

const PRICE = {
  raisedBag: 11, pottingBag: 16, raisedYard: 55, pottingYard: 90, delivery: 60, compostBag: 6,
  tallStake: 4, stake: 2.5, cage: 9, trellisFoot: 4, tray: 8, seedMix: 7, fertilizer: 12, potFood: 10, rowCover: 14, straw: 9,
};
const BAG_CUFT = 1.5;
/** Fresh mix sinks about a tenth in the first weeks. */
const SETTLES = 1.1;

/** Things not sold one by one: how many plants one pack covers, and what a pack costs. */
const PACKS: Record<string, { per: number; unit: [string, string]; usd: number; note: string }> = {
  garlic: { per: 8, unit: ['bulb', 'bulbs'], usd: 3.5, note: 'Each bulb breaks into about 8 cloves, and each clove is a plant. Order in late summer for fall planting.' },
  onion: { per: 80, unit: ['bag of 80 sets', 'bags of 80 sets'], usd: 5, note: 'Pick small, firm sets, about the size of a dime. Big ones tend to flower.' },
  potato: { per: 6, unit: ['pound', 'pounds'], usd: 3, note: 'Seed potatoes, not grocery ones. A pound cuts into about 6 pieces.' },
  'sweet-potato': { per: 12, unit: ['bunch of 12 slips', 'bunches of 12 slips'], usd: 18, note: 'Slips are rooted shoots. Order early, they ship when nights are warm.' },
  strawberry: { per: 10, unit: ['bundle of 10 roots', 'bundles of 10 roots'], usd: 12, note: 'Sold bare root in early spring. Later in the year, garden centers have them in pots.' },
  asparagus: { per: 10, unit: ['bundle of 10 crowns', 'bundles of 10 crowns'], usd: 20, note: 'Sold bare root in early spring, and gone by June.' },
};
const tidy = (x: number) => Math.round(x * 100) / 100;
const s = (k: number, one: string, many = `${one}s`) => (k === 1 ? one : many);

export function shoppingList(site: Site, newBeds: ReadonlySet<string> = new Set([...site.beds.values()].filter((b) => !b.full).map((b) => b.id))): Shopping {
  const lines: ShopLine[] = [];
  const jan1 = dayFromParts(site.garden.year, 1, 1);
  const need = [...site.planted.values()].filter((p) => {
    const a = p.planting.actual;
    // Already growing: planted last year or before, or marked as in.
    const old = p.life.perennial && p.planting.anchor.kind === 'pinned' && p.life.in < jan1;
    return p.at.length > 0 && !old && !a?.failed && !a?.bedIn && !a?.startedIndoors;
  });

  const groups = new Map<string, Planted[]>();
  for (const p of need) {
    const m = p.planting.method;
    const c = p.crop;
    const group: ShopGroup = m === 'plant' ? 'sets' : m === 'direct' || ((m === 'indoor' || m === 'transplant') && c.plant.methods.indoor) ? 'seeds' : 'plants';
    const key = `${group}:${c.id}:${p.planting.variety?.trim().toLowerCase() ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  let cells = 0;
  const trayBeds = new Set<string>();
  for (const [id, list] of groups) {
    const group = id.slice(0, id.indexOf(':')) as ShopGroup;
    const c = list[0]!.crop;
    const from = c.body.startFrom;
    const count = list.reduce((n, p) => n + p.at.length, 0);
    const variety = list[0]!.planting.variety?.trim();
    const name = variety ? `${cap(c.plant.name.toLowerCase())}, ${variety}` : cap(c.plant.name.toLowerCase());
    const beds = [...new Set(list.map((p) => p.bed.id))];
    const line = (many: number, unit: string, each: number | null, note?: string) => lines.push({ id, group, what: name, many, unit, cost: each ? tidy(many * each) : null, beds, ...(note ? { note } : {}) });
    if (group === 'seeds') {
      let seeds = 0;
      for (const p of list) {
        const n = p.at.length;
        if (p.planting.method === 'direct') {
          // Tiny seed is sown thick and thinned; big seed is placed one by one with a few spares.
          seeds += p.spacing <= 4 ? n * 2 : seedsToStart(n);
        } else {
          seeds += seedsToStart(n);
          cells += seedsToStart(n);
          p.bed && trayBeds.add(p.bed.id);
        }
      }
      const packets = from.seedsPerPacket > 0 ? Math.ceil(seeds / from.seedsPerPacket) : 1;
      line(packets, s(packets, 'packet'), from.seedPacketUsd || null, from.seedsPerPacket > seeds * 3 ? `You need about ${seeds} seeds. A packet has around ${from.seedsPerPacket}, so save the rest for next year.` : `About ${seeds} seeds for ${count} ${s(count, 'plant')}.`);
    } else if (group === 'sets' && PACKS[c.id]) {
      const pack = PACKS[c.id]!;
      const many = Math.ceil(count / pack.per);
      line(many, s(many, ...pack.unit), pack.usd, `For ${count} ${s(count, 'plant')}. ${pack.note}`);
    } else {
      const packed = from.storePlantUsd > 0 && from.storePlantUsd <= 1.25 && count >= 4;
      line(count, s(count, group === 'sets' && c.plant.methods.plant?.what === 'dormant crowns' ? 'crown' : 'plant'), from.storePlantUsd || null, packed ? 'Usually cheaper in packs of 4 or 6.' : undefined);
    }
  }

  lines.push(...soilLines(site, newBeds), ...supportLines(site, need), ...careLines(site));
  if (cells > 0) {
    const trays = Math.ceil(cells / 72);
    // A 72 cell tray takes about 4 quarts of mix, and moving up to 4 inch pots a pint each.
    const quarts = cells / 18 + cells * 0.5;
    const bags = Math.ceil(quarts / 16);
    const beds = [...trayBeds];
    lines.push({ id: 'trays', group: 'trays', what: 'Seed tray with cells and a clear lid', many: trays, unit: s(trays, 'tray'), cost: trays * PRICE.tray, beds, note: `You are starting ${cells} ${s(cells, 'seed')}. A tray has 72 cells. Yogurt cups with a hole in the bottom work too.` });
    lines.push({ id: 'seedmix', group: 'trays', what: 'Seed-starting mix', many: bags, unit: `${s(bags, 'bag')} of 16 quarts`, cost: bags * PRICE.seedMix, beds, note: 'Enough for the tray and for moving seedlings up to 4 inch pots.' });
  }
  const order: ShopGroup[] = ['seeds', 'plants', 'sets', 'soil', 'compost', 'supports', 'trays', 'care'];
  lines.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.what.localeCompare(b.what));
  return { lines, total: tidy(lines.reduce((n, l) => n + (l.cost ?? 0), 0)), unpriced: lines.filter((l) => l.cost === null).length, prices: PRICES_NOTE };
}

/** What the jobs between planting and picking use up. */
function careLines(site: Site): ShopLine[] {
  const jobs = planJobs(site), out: ShopLine[] = [];
  const beds = (pick: (id: string, kind: string) => boolean) => [...new Set(jobs.filter((j) => pick(j.id, j.kind)).flatMap((j) => j.beds))].map((id) => site.beds.get(id)).filter((b): b is Bed => !!b);
  const feet = (list: Bed[]) => list.reduce((n, b) => n + (b.w * b.l) / 144, 0);
  const add = (id: string, what: string, list: Bed[], many: number, unit: string, each: number, note: string) => {
    if (list.length) out.push({ id, group: 'care', what, many, unit, cost: many * each, beds: list.map((b) => b.id), note });
  };
  const fed = beds((id, kind) => kind === 'feed' && !id.startsWith('garden:'));
  add('fertilizer', 'Vegetable fertilizer', fed, 1, 'bag of 4 pounds', PRICE.fertilizer, 'For the feeding jobs in your list. One bag lasts most gardens all year.');
  add('potfood', 'Plant food that dissolves in water', beds((id) => id.startsWith('garden:feedpots')), 1, 'tub', PRICE.potFood, 'For everything in pots, every two weeks in summer.');
  const guarded = beds((_, kind) => kind === 'guard'), covers = Math.max(1, Math.ceil(feet(guarded) / 80));
  add('rowcover', 'Light row cover', guarded, covers, s(covers, 'sheet of 6 by 20 feet', 'sheets of 6 by 20 feet'), PRICE.rowCover, 'A thin white cloth that keeps beetles and caterpillars off young plants. It lasts two or three years.');
  const covered = beds((_, kind) => kind === 'mulch').filter((b) => b.open), bales = Math.max(1, Math.ceil(feet(covered) / 80));
  add('straw', 'Straw', covered, bales, s(bales, 'bale'), PRICE.straw, 'To cover the soil in June. Ask for straw, not hay: hay is full of weed seeds. Shredded leaves are free and do the same job.');
  return out;
}

function soilLines(site: Site, newBeds: ReadonlySet<string>): ShopLine[] {
  const out: ShopLine[] = [];
  const all = [...site.beds.values()];
  // A plot in the ground already has its soil.
  const inGround = (b: Bed) => b.open && b.material === 'mound';
  let truck = false;
  const mix = (id: string, what: string, beds: Bed[], bagUsd: number, yardUsd: number, notes: string[]) => {
    const feet = beds.reduce((n, b) => n + soilCubicFeet(b), 0) * SETTLES;
    if (feet <= 0) return;
    const bags = Math.ceil(feet / BAG_CUFT - 0.01);
    const yards = Math.ceil((feet / 27) * 2 - 0.02) / 2;
    const bagCost = bags * bagUsd, yardCost = yards * yardUsd + (truck ? 0 : PRICE.delivery);
    const bulk = feet > 27 && yardCost < bagCost;
    const other = feet <= 27 ? '' : bulk ? `Or ${bags} bags of 1.5 cubic feet, about $${Math.round(bagCost)}.` : `Or ${yards} cubic yards in bulk, about $${Math.round(yardCost)} with delivery.`;
    out.push({
      id, group: 'soil', what, many: bulk ? yards : bags, unit: bulk ? s(yards, 'cubic yard') : `${s(bags, 'bag')} of 1.5 cubic feet`, cost: bulk ? yardCost : bagCost, beds: beds.map((b) => b.id),
      note: [bulk ? (truck ? 'Have it come with the other load and pay for one delivery.' : `Price includes about $${PRICE.delivery} for delivery.`) : '', other, 'Includes a tenth extra, because new soil settles.', ...notes].filter(Boolean).join(' '),
      cubicFeet: Math.round(feet * 10) / 10, bags, ...(feet > 27 ? { cubicYards: yards } : {}),
    });
    truck ||= bulk;
  };
  const fresh = all.filter((b) => newBeds.has(b.id) && !inGround(b));
  const pots = fresh.filter((b) => !b.open);
  mix('soil:bed', 'Raised bed mix', fresh.filter((b) => b.open), PRICE.raisedBag, PRICE.raisedYard, []);
  mix('soil:pot', 'Potting mix', pots, PRICE.pottingBag, PRICE.pottingYard, [
    'Garden soil packs down hard in a pot, so do not use it there.',
    ...(pots.some((b) => soilThick(b) >= 20) ? ['In a deep tank you can fill the bottom third with sticks and leaves and buy less.'] : []),
  ]);
  const { beds: old, feet, bags } = compostFor(site, (b) => newBeds.has(b.id));
  if (feet > 0) {
    out.push({ id: 'compost', group: 'compost', what: 'Compost', many: bags, unit: `${s(bags, 'bag')} of 1 cubic foot`, cost: bags * PRICE.compostBag, beds: old.map((b) => b.id), note: 'One inch spread on top every spring. Free if you make your own.', cubicFeet: Math.round(feet * 10) / 10 });
  }
  return out;
}

const CLIMBING: Prop['what'][] = ['trellis', 'aframe', 'arch'];
function supportLines(site: Site, need: Planted[]): ShopLine[] {
  const out = new Map<string, ShopLine & { who: Set<string> }>();
  const add = (id: string, what: string, many: number, unit: [string, string], each: number, p: Planted) => {
    const l = out.get(id) ?? { id, group: 'supports' as const, what, many: 0, unit: '', cost: 0, beds: [], who: new Set<string>() };
    l.many += many;
    l.unit = s(l.many, ...unit);
    l.cost = tidy(l.many * each);
    if (!l.beds.includes(p.bed.id)) l.beds.push(p.bed.id);
    l.who.add(plural(p.crop.plant.name));
    out.set(id, l);
  };
  const nearTrellis = (p: Planted) => {
    const [x, y] = toGarden(p.bed, p.planting.x, p.planting.y);
    return site.garden.props.some((q) => CLIMBING.includes(q.what) && Math.hypot(q.x - x, q.y - y) < (Math.max(q.w, q.l) + Math.max(p.planting.w, p.planting.l)) / 2 + 12);
  };
  for (const p of need) {
    const kind = p.crop.plant.support;
    if (kind === 'stake') {
      const tall = p.crop.body.heightIn >= 48;
      add(tall ? 'stake:tall' : 'stake', tall ? 'Tall stakes, 7 or 8 feet' : 'Stakes, 4 feet', p.at.length, ['stake', 'stakes'], tall ? PRICE.tallStake : PRICE.stake, p);
    } else if (kind === 'cage') add('cage', 'Sturdy wire cages', p.at.length, ['cage', 'cages'], PRICE.cage, p);
    else if (kind === 'trellis' && !nearTrellis(p)) add('trellis', 'Trellis or netting, 6 feet tall', Math.max(1, Math.ceil(Math.max(p.planting.w, p.planting.l) / 12)), ['foot', 'feet'], PRICE.trellisFoot, p);
  }
  return [...out.values()].map(({ who, ...l }) => ({ ...l, note: `For the ${listWords([...who])}.` }));
}
