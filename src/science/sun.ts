// Where the sun is. Standard declination and hour angle formulas, good to a fraction of a degree,
// which is far finer than anything a garden can notice.
const RAD = Math.PI / 180;

export interface SunPos {
  /** Degrees above the horizon. */
  alt: number;
  /** Compass bearing the light comes from, degrees clockwise from north. */
  az: number;
}

export function declination(doy: number): number {
  const g = (2 * Math.PI * (doy - 1)) / 365;
  return (0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)) / RAD;
}

/** `hour` is solar time: 12 is when the sun is highest. */
export function sunAt(lat: number, doy: number, hour: number): SunPos {
  const d = declination(doy) * RAD;
  const p = lat * RAD;
  const H = (hour - 12) * 15 * RAD;
  const sinAlt = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(H));
  return { alt: alt / RAD, az: (az / RAD + 360) % 360 };
}

export function dayLength(lat: number, doy: number): number {
  const d = declination(doy) * RAD;
  const c = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(d)) / (Math.cos(lat * RAD) * Math.cos(d));
  if (c <= -1) return 24;
  if (c >= 1) return 0;
  return (2 * Math.acos(c)) / RAD / 15;
}

/** Equation of time, minutes: clock noon and sun noon drift apart over the year. */
function equationOfTime(doy: number): number {
  const b = (2 * Math.PI * (doy - 81)) / 364;
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
}
/** Solar hour from a clock hour. `utcOffset` is hours east of Greenwich, as the clock is set. */
export function solarHour(clock: number, lon: number, utcOffset: number, doy: number): number {
  return clock + (4 * (lon - utcOffset * 15) + equationOfTime(doy)) / 60;
}

export interface SunRay {
  /** Unit vector toward the sun on the plan: +x right, +y down, plus height. */
  x: number;
  y: number;
  z: number;
  /** Hours this sample stands for, with strong noon sun counted for more than weak evening sun. */
  hours: number;
}

/**
 * The day's sun as rays in plan coordinates. Light below 6 degrees is ignored: it is weak, and every
 * hedge and house on the horizon blocks it.
 *
 * A level leaf catches light in proportion to the sine of the sun's height, so losing the two hours
 * round noon costs a plant far more than losing two in the evening. Each sample's hours are weighted
 * that way and then scaled so that open ground still adds up to the real length of the day.
 */
export function sunRays(lat: number, doy: number, north: number, step = 0.5): SunRay[] {
  const out: SunRay[] = [];
  for (let h = 4 + step / 2; h < 20; h += step) {
    const s = sunAt(lat, doy, h);
    if (s.alt < 6) continue;
    const a = (s.az - north) * RAD; // bearing measured from the top of the plan
    const c = Math.cos(s.alt * RAD);
    out.push({ x: Math.sin(a) * c, y: -Math.cos(a) * c, z: Math.sin(s.alt * RAD), hours: step });
  }
  const mean = out.reduce((sum, r) => sum + r.z, 0) / Math.max(1, out.length);
  for (const r of out) r.hours *= r.z / mean;
  return out;
}
