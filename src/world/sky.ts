// What the yard looks like on a day of the year in this town: snow, sleeping grass, fallen leaves.
import { dayOfYear, monthDayOf, type DayNum } from '../domain/dates';
import { tempOn } from '../domain/climate/tempCurve';
import type { Town } from '../garden/model';
import type { Weather } from './world';

const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
export function skyOn(town: Town, day: DayNum): Weather {
  const meanC = tempOn(town, monthDayOf(day), 'mean') ?? 15;
  const f = meanC * 1.8 + 32;
  const doy = dayOfYear(day);
  const south = (town.place?.lat ?? 40) < 0;
  const fall = south ? doy < 182 : doy > 182;
  // Grass wakes slower in spring than it fades in fall.
  return {
    // A cold month is painted as a snowy one, even where real snow comes and goes.
    snow: ease((33 - f) / 3.6) * 0.85,
    dormant: ease(((fall ? 46 : 48) - f) / 12),
    leaves: fall ? ease((56 - f) / 8) * ease((f - 33) / 6) : 0,
    wet: 0,
  };
}
