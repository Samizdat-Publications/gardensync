// Day-by-day normals for a town: the climate profile plus 365 smoothed values of temperature, rain,
// evaporation, soil temperature, sunshine and frost risk. The build script (tools/climate) and the
// browser both come through buildTownNormals, so a downloaded town is worked out exactly like the
// built-in one. Pure: no network, no clock.
//
// Units in `daily` are the ones a gardener in Ohio reads: degrees F, inches, hours. (The profile's
// own monthly normals stay in degrees C.) Index 0 is January 1; February 29 is folded into February
// 28, the same rule as circularDoy.
//
// Smoothing: each day is the mean of every value within 7 days of it, in every year (a 15 day
// centred window over 30 years, about 450 samples), going round the new year.
//
// Frost risk: from the same frost seasons as the profile (compute.ts). In the spring half of a season
// pFrost32[d] is the share of years whose last frost fell on or after d. In the autumn half it is the
// share whose first frost had come on or before d. The halves change over 182 days after the middle
// of the warmest month (mid-January in Ohio, where both are about 1). "32" means a low at or below
// 0 C, "28" a low at or below 28 F (-2.22 C).
//
// Soil temperature: the morning (06:00 to 08:59 local) mean of the reanalysis 0 to 7 cm layer, which
// is centred near 1.4 in, close to the 2 in depth gardeners measure. When a response has no hourly
// soil temperature it is estimated from air temperature, see estimateSoilF.
import * as v from 'valibot';
import { circularDoy, monthDayOf, toDay, type IsoDate } from '../dates';
import { analyzeClimate, type ClimatePlace, type SeasonStats } from './compute';
import { ClimateProfileSchema, type ClimateProfile } from './types';
import eastCanton from './east-canton.json';

export const NORMALS_WINDOW_HALF_DAYS = 7;
/** The 28 F threshold in C: 28 F is -2.222 C. */
const HARD_FROST_28F_C = (28 - 32) / 1.8;

/** What to ask the Open-Meteo archive for (`daily=` and `hourly=`), with timezone=auto and metric units. */
export const NORMALS_DAILY_VARS = [
  'temperature_2m_max',
  'temperature_2m_min',
  'temperature_2m_mean',
  'precipitation_sum',
  'rain_sum',
  'snowfall_sum',
  'et0_fao_evapotranspiration',
  'shortwave_radiation_sum',
  'sunshine_duration',
  'wind_speed_10m_max',
] as const;
export const NORMALS_HOURLY_VARS = ['soil_temperature_0_to_7cm'] as const;

const year365 = (digits: 'temperature' | 'depth' | 'hours' | 'share') => {
  const [lo, hi] = { temperature: [-100, 160], depth: [0, 20], hours: [0, 24], share: [0, 1] }[digits] as [number, number];
  return v.pipe(v.array(v.pipe(v.number(), v.minValue(lo), v.maxValue(hi))), v.length(365));
};

export const DailyNormalsSchema = v.object({
  /** Mean overnight low and daytime high, F. */
  tMin: year365('temperature'),
  tMax: year365('temperature'),
  /** Mean rain per day, inches (liquid only; snow is left out). */
  rainIn: year365('depth'),
  /** Mean FAO-56 reference evapotranspiration per day, inches. */
  et0In: year365('depth'),
  /** Mean morning soil temperature near 2 in, F. */
  soilF: year365('temperature'),
  /** Mean hours of sunshine per day. */
  sunHours: year365('hours'),
  pFrost32: year365('share'),
  pFrost28: year365('share'),
});

export const TownNormalsSchema = v.object({
  ...ClimateProfileSchema.entries,
  daily: DailyNormalsSchema,
});

export type DailyNormals = v.InferOutput<typeof DailyNormalsSchema>;
export type TownNormals = ClimateProfile & { daily: DailyNormals };

/** Validates stored or shared data. Throws when it is not a town's normals. */
export function loadTownNormals(data: unknown): TownNormals {
  return v.parse(TownNormalsSchema, data);
}

/** The built-in profile for East Canton, Ohio: works offline. */
export function eastCantonNormals(): TownNormals {
  return loadTownNormals(eastCanton);
}

const Series = v.array(v.nullable(v.number()));

/** The parts of an Open-Meteo archive response the normals need. */
export const NormalsArchiveSchema = v.object({
  elevation: v.optional(v.nullable(v.number())),
  daily: v.object({
    time: v.array(v.string()),
    temperature_2m_min: Series,
    temperature_2m_max: Series,
    precipitation_sum: Series,
    rain_sum: v.optional(Series),
    et0_fao_evapotranspiration: Series,
    sunshine_duration: Series,
  }),
  hourly: v.optional(
    v.object({
      time: v.array(v.string()),
      soil_temperature_0_to_7cm: Series,
    }),
  ),
});

export type NormalsArchive = v.InferOutput<typeof NormalsArchiveSchema>;

type Maybe = number | null | undefined;

const cToF = (c: number) => (c * 9) / 5 + 32;
const MM_PER_INCH = 25.4;
const roundTo = (x: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(x * f) / f + 0; // + 0 turns -0 into 0
};
const mod365 = (x: number) => ((x % 365) + 365) % 365;

/** 365 centred-window means of a daily series that starts on `start`. */
export function smoothedByDay(start: IsoDate, values: readonly Maybe[], halfWindow = NORMALS_WINDOW_HALF_DAYS): number[] {
  const sum = new Array<number>(365).fill(0);
  const count = new Array<number>(365).fill(0);
  const first = toDay(start);
  values.forEach((x, i) => {
    if (typeof x !== 'number') return;
    const d = circularDoy(monthDayOf(first + i));
    sum[d]! += x;
    count[d]!++;
  });
  return sum.map((_, d) => {
    let total = 0;
    let n = 0;
    for (let k = -halfWindow; k <= halfWindow; k++) {
      total += sum[mod365(d + k)]!;
      n += count[mod365(d + k)]!;
    }
    if (n === 0) throw new RangeError(`No data near day ${d + 1} of the year`);
    return total / n;
  });
}

/** One morning soil temperature (C) per date in `dates`: the mean of the 06, 07 and 08 o'clock hours. */
export function morningSoilC(dates: readonly string[], hourlyTime: readonly string[], soilC: readonly Maybe[]): (number | null)[] {
  const byDate = new Map<string, { sum: number; n: number }>();
  hourlyTime.forEach((t, i) => {
    const hour = Number(t.slice(11, 13));
    const x = soilC[i];
    if (hour < 6 || hour > 8 || typeof x !== 'number') return;
    const key = t.slice(0, 10);
    const a = byDate.get(key) ?? { sum: 0, n: 0 };
    a.sum += x;
    a.n++;
    byDate.set(key, a);
  });
  return dates.map((d) => {
    const a = byDate.get(d);
    return a ? a.sum / a.n : null;
  });
}

/**
 * Morning soil temperature near 2 in (F) from daily mean air temperature (F), for responses without
 * soil data. Soil follows air with a lag: an exponentially weighted mean of the air temperature
 * (each day counts for SOIL_ALPHA of the new value) is scaled and offset, and held at freezing or a
 * little under in winter. The three constants are a least-squares fit to the East Canton reanalysis
 * soil temperatures; docs/v9/research/east-canton.md gives the error. Elsewhere, above all in dry or
 * very snowy places, treat it as a rough guide.
 */
export const SOIL_ALPHA = 0.49;
export const SOIL_SLOPE = 0.94;
export const SOIL_OFFSET_F = -0.2;
export const SOIL_FLOOR_F = 30;

export function estimateSoilF(meanAirF: readonly Maybe[]): (number | null)[] {
  let ewma: number | null = null;
  return meanAirF.map((t) => {
    if (typeof t === 'number') ewma = ewma === null ? t : ewma + SOIL_ALPHA * (t - ewma);
    return ewma === null ? null : Math.max(SOIL_FLOOR_F, SOIL_OFFSET_F + SOIL_SLOPE * ewma);
  });
}

/** Share of seasons in which a frost has (autumn half) or may still (spring half) come, per calendar day. */
function frostRisk(seasons: readonly SeasonStats[]): number[] {
  const origin = circularDoy(monthDayOf(seasons[0]!.start));
  const offset = (day: number) => mod365(circularDoy(monthDayOf(day)) - origin);
  const first = seasons.map((s) => (s.firstFrost === null ? null : offset(s.firstFrost)));
  const last = seasons.map((s) => (s.lastFrost === null ? null : offset(s.lastFrost)));
  return Array.from({ length: 365 }, (_, doy) => {
    const o = mod365(doy - origin);
    const hit = o < 182 ? first.filter((f) => f !== null && f <= o) : last.filter((l) => l !== null && l >= o);
    return hit.length / seasons.length;
  });
}

export interface TownNormalsOptions {
  place: ClimatePlace;
  /** ISO date the profile is being computed. */
  asOf: IsoDate;
}

/**
 * The profile and daily normals from an archive response asked for with NORMALS_DAILY_VARS (and, if
 * wanted, NORMALS_HOURLY_VARS). Throws on a response it cannot read or with too few data.
 */
export function buildTownNormals(response: unknown, opts: TownNormalsOptions): TownNormals {
  const parsed = v.parse(NormalsArchiveSchema, response);
  const d = parsed.daily;
  const start = d.time[0];
  if (start === undefined) throw new RangeError('no days in the archive response');
  const n = d.time.length;
  if (toDay(d.time[n - 1]!) - toDay(start) + 1 !== n) throw new RangeError('the archive days are not consecutive');
  for (const series of [d.temperature_2m_min, d.temperature_2m_max, d.precipitation_sum, d.et0_fao_evapotranspiration, d.sunshine_duration]) {
    if (series.length !== n) throw new RangeError('the archive series differ in length');
    if (series.filter((x) => x !== null).length < n * 0.9) throw new RangeError('the archive has too many gaps for this place');
  }

  // Rounded to 0.1 C first, as the profile download does, so both routes give the same frost dates.
  const tmin = d.temperature_2m_min.map((x) => (x === null ? null : roundTo(x, 1)));
  const tmax = d.temperature_2m_max.map((x) => (x === null ? null : roundTo(x, 1)));
  const elevation = opts.place.elevationM ?? parsed.elevation ?? undefined;
  const input = {
    start,
    tmin,
    tmax,
    place: { ...opts.place, ...(elevation !== undefined ? { elevationM: elevation } : {}) },
    asOf: opts.asOf,
  };
  const { profile, seasons } = analyzeClimate(input);
  // The same season logic with the threshold moved: shift the lows so that 28 F reads as 0 C.
  const hard = analyzeClimate({ ...input, tmin: tmin.map((x) => (x === null ? null : x - HARD_FROST_28F_C)) }).seasons;

  const minF = tmin.map((x) => (x === null ? null : cToF(x)));
  const maxF = tmax.map((x) => (x === null ? null : cToF(x)));
  const inches = (xs: readonly Maybe[]) => xs.map((x) => (typeof x === 'number' ? x / MM_PER_INCH : null));
  const measured = parsed.hourly
    ? morningSoilC(d.time, parsed.hourly.time, parsed.hourly.soil_temperature_0_to_7cm).map((x) => (x === null ? null : cToF(x)))
    : null;
  const soil =
    measured && measured.filter((x) => x !== null).length >= n * 0.9
      ? measured
      : estimateSoilF(minF.map((lo, i) => (lo === null || maxF[i] === null ? null : (lo + maxF[i]!) / 2)));

  const daily = (values: readonly Maybe[], digits: number) => smoothedByDay(start, values).map((x) => roundTo(x, digits));

  return {
    ...profile,
    daily: {
      tMin: daily(minF, 1),
      tMax: daily(maxF, 1),
      rainIn: daily(inches(d.rain_sum ?? d.precipitation_sum), 3),
      et0In: daily(inches(d.et0_fao_evapotranspiration), 3),
      soilF: daily(soil, 1),
      sunHours: daily(d.sunshine_duration.map((s) => (s === null ? null : s / 3600)), 1),
      pFrost32: frostRisk(seasons).map((x) => roundTo(x, 2)),
      pFrost28: frostRisk(hard).map((x) => roundTo(x, 2)),
    },
  };
}
