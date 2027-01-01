// The last week and the next week of weather for the garden's own spot, from Open-Meteo (free, no
// key). Used for watering and frost warnings. It never throws: offline, blocked or garbled is null,
// and the app carries on with the town's normal weather.
import * as v from 'valibot';
import { isIsoDate, toDay } from '../domain/dates';
import type { Weather } from '../science/water';
import { FORECAST_URL, type FetchLike } from './openmeteo';

const KEEP_MS = 3 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;
const KEY = 'gardensync9:weather';

const Series = v.array(v.nullable(v.number()));
const Response = v.object({
  daily: v.object({
    time: v.array(v.pipe(v.string(), v.check(isIsoDate, 'expected YYYY-MM-DD'))),
    temperature_2m_min: Series,
    temperature_2m_max: Series,
    precipitation_sum: Series,
    et0_fao_evapotranspiration: Series,
  }),
  daily_units: v.optional(v.object({ et0_fao_evapotranspiration: v.optional(v.string()) })),
});
const Num = v.pipe(v.number(), v.finite());
const Saved = v.object({
  at: Num,
  where: v.string(),
  days: v.pipe(v.array(v.object({ day: v.pipe(v.number(), v.integer()), rainIn: Num, et0In: Num, minF: Num, maxF: Num })), v.minLength(1), v.maxLength(31)),
});

export interface WeatherOptions {
  fetch?: FetchLike;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Milliseconds, as Date.now(). */
  now?: number;
}

function store(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // blocked by the browser
  }
}

export async function fetchWeather(lat: number, lon: number, opts: WeatherOptions = {}): Promise<Weather[] | null> {
  try {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    // About half a mile: enough for weather, and nobody's exact address leaves the house.
    const where = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const now = opts.now ?? Date.now();
    const box = opts.storage === undefined ? store() : opts.storage;
    try {
      const hit = v.safeParse(Saved, JSON.parse(box?.getItem(KEY) ?? 'null'));
      if (hit.success && hit.output.where === where && now >= hit.output.at && now - hit.output.at < KEEP_MS) return hit.output.days;
    } catch { /* unreadable: fetch again */ }

    const params = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      daily: 'temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration',
      temperature_unit: 'fahrenheit',
      precipitation_unit: 'inch',
      timezone: 'auto',
      past_days: '7',
      forecast_days: '7',
    });
    const get: FetchLike = opts.fetch ?? ((url, init) => globalThis.fetch(url, init));
    const res = await get(`${FORECAST_URL}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const parsed = v.safeParse(Response, await res.json());
    if (!parsed.success) return null;
    const d = parsed.output.daily;
    // It answers in inches when asked for inches; if that ever changes the unit says so.
    const et0 = parsed.output.daily_units?.et0_fao_evapotranspiration === 'mm' ? 1 / 25.4 : 1;
    const days: Weather[] = [];
    d.time.forEach((date, i) => {
      const minF = d.temperature_2m_min[i], maxF = d.temperature_2m_max[i], rainIn = d.precipitation_sum[i], e = d.et0_fao_evapotranspiration[i];
      // A day with a hole in it is left out, and the town's normals fill in for it.
      if (typeof minF === 'number' && typeof maxF === 'number' && typeof rainIn === 'number' && typeof e === 'number') days.push({ day: toDay(date), rainIn, et0In: e * et0, minF, maxF });
    });
    if (!days.length) return null;
    try {
      box?.setItem(KEY, JSON.stringify({ at: now, where, days }));
    } catch { /* full or blocked: fine */ }
    return days;
  } catch {
    return null;
  }
}
