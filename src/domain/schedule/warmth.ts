// Plants count warmth, not days. "60 days to harvest" on a packet is 60 days of good growing weather;
// peas sown in the middle of March stand nearly still until April. Each calendar day is worth the share
// of a good growing day that its normal temperature gives: none at or below the base temperature, all
// of one from the temperature the packet's figure was measured at. This is the growing degree day sum
// (daily mean, with the night held at the base) turned back into days, so it only ever slows things.
import type { DayNum } from '../dates';
import { yearOf } from '../dates';
import type { Plant } from '../plants/schema';
import { circularDayOf, type DailyTemps } from './seasons';

/** Degrees C. The usual bases: 40 F for crops that take frost, 50 F for the ones it kills. */
const COOL = { base: 4.4, full: 15 } as const;
const WARM = { base: 10, full: 19 } as const;
/**
 * However cold the place, a crop takes no more than this many times its packet days. Crops that take
 * frost really do sit for weeks in a March bed. Ones it kills go in after that, and where summers stay
 * cool (Edinburgh) long days make up part of the difference.
 */
const MOST = { cool: 2.4, warm: 1.6 } as const;
/** And never more than this many days late, which is about what a cool summer costs a March sowing. */
const MOST_DAYS = 45;

const sums = new WeakMap<DailyTemps, { cool: Float64Array; warm: Float64Array }>();
function sumsOf(t: DailyTemps): { cool: Float64Array; warm: Float64Array } {
  let s = sums.get(t);
  if (s) return s;
  const run = ({ base, full }: { base: number; full: number }) => {
    const out = new Float64Array(366);
    for (let i = 0; i < 365; i++) {
      const mean = (Math.max(t.max[i]!, base) + Math.max(t.min[i]!, base)) / 2;
      out[i + 1] = out[i]! + Math.min(1, (mean - base) / (full - base));
    }
    return out;
  };
  sums.set(t, (s = { cool: run(COOL), warm: run(WARM) }));
  return s;
}

/** Good growing days between two dates (the second not counted). */
export function goodDays(plant: Plant, temps: DailyTemps, from: DayNum, to: DayNum): number {
  if (to <= from) return 0;
  const s = plant.frost === 'tender' ? sumsOf(temps).warm : sumsOf(temps).cool;
  return (yearOf(to) - yearOf(from)) * s[365]! + s[circularDayOf(to)]! - s[circularDayOf(from)]!;
}

/** The day a plant put in on `from` has had `days` good growing days. */
export function afterGoodDays(plant: Plant, temps: DailyTemps | null, from: DayNum, days: number): DayNum {
  if (!temps || days <= 0) return from + Math.max(0, days);
  let lo = from + Math.floor(days), hi = from + Math.ceil(Math.min(days + MOST_DAYS, days * (plant.frost === 'tender' ? MOST.warm : MOST.cool)));
  if (goodDays(plant, temps, from, hi) < days) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (goodDays(plant, temps, from, mid) >= days - 0.01) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
