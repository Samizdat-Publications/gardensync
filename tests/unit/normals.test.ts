// Day-by-day town normals: smoothing, frost risk, soil temperature, and the built-in East Canton file.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { circularDoy, toDay, toIso } from '../../src/domain/dates';
import { computeClimateProfile } from '../../src/domain/climate/compute';
import {
  buildTownNormals,
  eastCantonNormals,
  estimateSoilF,
  loadTownNormals,
  morningSoilC,
  smoothedByDay,
  SOIL_FLOOR_F,
} from '../../src/domain/climate/normals';

const place = { name: 'Testville', lat: 40.8, lon: -81.3 };
const asOf = '2027-01-01';
const dates = (from: string, to: string) => Array.from({ length: toDay(to) - toDay(from) + 1 }, (_, i) => toIso(toDay(from) + i));
const at = (md: string) => circularDoy(md);

/** Two full years: warm from April 11 to October 20 (10 to 25 C), freezing otherwise (-5 to 2 C). */
function synthetic() {
  const time = dates('2001-01-01', '2003-12-31');
  const warm = (d: string) => d.slice(5) > '04-10' && d.slice(5) <= '10-20';
  const all = (x: number) => time.map(() => x);
  return {
    daily: {
      time,
      temperature_2m_min: time.map((d) => (warm(d) ? 10 : -5) as number),
      temperature_2m_max: time.map((d) => (warm(d) ? 25 : 2) as number),
      precipitation_sum: all(2.54),
      rain_sum: all(2.54),
      et0_fao_evapotranspiration: all(5.08),
      sunshine_duration: all(7200),
    },
  };
}

describe('smoothedByDay', () => {
  it('averages 15 days centred on each day and goes round the new year', () => {
    // 1 on January 1, 0 every other day of 2001.
    const values = dates('2001-01-01', '2001-12-31').map((_, i) => (i === 0 ? 1 : 0));
    const out = smoothedByDay('2001-01-01', values);
    expect(out).toHaveLength(365);
    expect(out[0]).toBeCloseTo(1 / 15);
    expect(out[7]).toBeCloseTo(1 / 15);
    expect(out[8]).toBe(0);
    expect(out[364]).toBeCloseTo(1 / 15);
    expect(out[357]).toBe(0);
  });

  it('skips missing values and folds February 29 into February 28', () => {
    const time = dates('2004-01-01', '2004-12-31');
    const leap = smoothedByDay('2004-01-01', time.map((d) => (d === '2004-02-29' ? 16 : 0)), 0);
    expect(leap[at('02-28')]).toBe(8);
    const gap = smoothedByDay('2004-01-01', time.map((d) => (d === '2004-03-01' ? null : 4)));
    expect(gap[at('03-01')]).toBe(4);
    expect(() => smoothedByDay('2004-01-01', time.map(() => null))).toThrow(/No data/);
  });
});

describe('soil temperature', () => {
  it('takes the mean of the 06, 07 and 08 o clock hours', () => {
    const time = ['05', '06', '07', '08', '09'].map((h) => `2001-01-01T${h}:00`);
    expect(morningSoilC(['2001-01-01', '2001-01-02'], time, [99, 1, 2, 3, 99])).toEqual([2, null]);
  });

  it('is estimated from air temperature with a lag and a winter floor', () => {
    const [first, second, cold] = estimateSoilF([60, 70, -40]);
    expect(first).toBeCloseTo(56.2);
    expect(second!).toBeGreaterThan(first!);
    expect(second!).toBeLessThan(65.6);
    expect(estimateSoilF([-10, -10])[1]).toBe(SOIL_FLOOR_F);
    expect(cold!).toBeGreaterThanOrEqual(SOIL_FLOOR_F);
  });
});

describe('buildTownNormals', () => {
  const town = buildTownNormals(synthetic(), { place, asOf });

  it('gives Fahrenheit, inches and hours, and passes its own schema', () => {
    const july = at('07-15');
    expect(town.daily.tMin[july]).toBe(50);
    expect(town.daily.tMax[july]).toBe(77);
    expect(town.daily.rainIn[july]).toBe(0.1);
    expect(town.daily.et0In[july]).toBe(0.2);
    expect(town.daily.sunHours[july]).toBe(2);
    expect(() => loadTownNormals(JSON.parse(JSON.stringify(town)))).not.toThrow();
  });

  it('reads the frost risk from the same seasons as the profile', () => {
    expect(town.lastFrost.p50).toBe('04-10');
    expect(town.firstFrost.p50).toBe('10-21');
    expect([town.daily.pFrost32[at('04-10')], town.daily.pFrost32[at('04-11')]]).toEqual([1, 0]);
    expect([town.daily.pFrost32[at('10-20')], town.daily.pFrost32[at('10-21')]]).toEqual([0, 1]);
    // -5 C is below 28 F too.
    expect(town.daily.pFrost28).toEqual(town.daily.pFrost32);
  });

  it('counts a light frost at 32 F but not at 28 F', () => {
    const light = synthetic();
    light.daily.temperature_2m_min = light.daily.temperature_2m_min.map((t) => (t < 0 ? -1 : t));
    const out = buildTownNormals(light, { place, asOf });
    expect(out.daily.pFrost32[at('01-15')]).toBe(1);
    expect(Math.max(...out.daily.pFrost28)).toBe(0);
  });

  it('uses measured soil temperature when the response has hourly values', () => {
    const base = synthetic();
    const time = base.daily.time.flatMap((d) => [`${d}T07:00`]);
    const out = buildTownNormals({ ...base, hourly: { time, soil_temperature_0_to_7cm: time.map(() => 20) } }, { place, asOf });
    expect(out.daily.soilF[at('01-15')]).toBe(68);
  });

  it('refuses a response it cannot use', () => {
    expect(() => buildTownNormals({}, { place, asOf })).toThrow();
    const gappy = synthetic();
    gappy.daily.temperature_2m_max = gappy.daily.temperature_2m_max.map(() => null) as unknown as number[];
    expect(() => buildTownNormals(gappy, { place, asOf })).toThrow(/gaps/);
  });

  it('matches the ordinary climate profile on real temperatures', () => {
    const fx = JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/climate/canton-oh.json.gz', import.meta.url))).toString('utf8')) as {
      start: string;
      tmin: (number | null)[];
      tmax: (number | null)[];
    };
    const time = fx.tmin.map((_, i) => toIso(toDay(fx.start) + i));
    const zeros = time.map(() => 0);
    const out = buildTownNormals(
      {
        daily: {
          time,
          temperature_2m_min: fx.tmin,
          temperature_2m_max: fx.tmax,
          precipitation_sum: zeros,
          et0_fao_evapotranspiration: zeros,
          sunshine_duration: zeros,
        },
      },
      { place, asOf },
    );
    const { daily, ...profile } = out;
    expect(profile).toEqual(computeClimateProfile({ start: fx.start, tmin: fx.tmin, tmax: fx.tmax, place, asOf }));
    // No soil data in this response, so it is estimated: coldest in winter, warmest in summer.
    expect(daily.soilF[at('07-20')]!).toBeGreaterThan(65);
    expect(daily.soilF[at('01-20')]!).toBeLessThan(33);
  });
});

describe('the built-in East Canton profile', () => {
  const town = eastCantonNormals();

  it('is small and covers 30 full years', () => {
    const file = readFileSync(new URL('../../src/domain/climate/east-canton.json', import.meta.url));
    expect(file.byteLength).toBeLessThan(30 * 1024);
    expect(town.place?.name).toBe('East Canton');
    expect(town.years![1] - town.years![0]).toBe(29);
  });

  it('has frost risk that agrees with its frost dates', () => {
    const { pFrost32, pFrost28 } = town.daily;
    for (const [md, share] of [[town.lastFrost.p50!, 0.5], [town.firstFrost.p50!, 0.5]] as const) {
      expect(Math.abs(pFrost32[at(md)]! - share)).toBeLessThan(0.1);
    }
    expect(pFrost32[at('07-16')]).toBe(0);
    expect(pFrost32[at('01-14')]).toBe(1);
    pFrost28.forEach((p, i) => expect(p).toBeLessThanOrEqual(pFrost32[i]!));
    for (let d = at('03-01'); d < at('06-01'); d++) expect(pFrost32[d + 1]!).toBeLessThanOrEqual(pFrost32[d]!);
    for (let d = at('09-01'); d < at('12-01'); d++) expect(pFrost32[d + 1]!).toBeGreaterThanOrEqual(pFrost32[d]!);
  });

  it('has a believable Ohio year', () => {
    const { tMin, tMax, soilF, et0In, rainIn } = town.daily;
    tMin.forEach((lo, i) => expect(lo).toBeLessThan(tMax[i]!));
    const july = at('07-15');
    expect(tMax[july]!).toBeGreaterThan(78);
    expect(tMax[july]!).toBeLessThan(90);
    expect(soilF[july]!).toBeGreaterThan(63);
    expect(et0In[july]!).toBeGreaterThan(rainIn[july]!);
  });
});
