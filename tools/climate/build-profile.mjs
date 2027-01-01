#!/usr/bin/env node
// Download 30 full years of daily weather for a town from the free Open-Meteo archive and write its
// climate profile with day-by-day normals. The maths is src/domain/climate/normals.ts, the same code
// the app runs in the browser.
//
//   node tools/climate/build-profile.mjs                    # East Canton, Ohio
//   node tools/climate/build-profile.mjs --lat 41.08 --lon -81.52 --name Akron --region Ohio --country "United States" --out akron.json
//
// Only the coordinates go into the requests. Raw answers are cached outside the repo, in
// D:\AI\projects\gardensync\climate-raw (or CLIMATE_RAW_DIR, or the temp folder without a D: drive),
// and reused; delete a file there to download it again.

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const { values: args } = parseArgs({
  options: {
    lat: { type: 'string', default: '40.787' },
    lon: { type: 'string', default: '-81.283' },
    name: { type: 'string', default: 'East Canton' },
    region: { type: 'string', default: 'Ohio' },
    country: { type: 'string', default: 'United States' },
    out: { type: 'string', default: join(root, 'src', 'domain', 'climate', 'east-canton.json') },
  },
});
const lat = Number(args.lat);
const lon = Number(args.lon);
if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('--lat and --lon must be numbers');

const rawDir = process.env.CLIMATE_RAW_DIR ?? (existsSync('D:\\AI') ? 'D:\\AI\\projects\\gardensync\\climate-raw' : join(tmpdir(), 'climate-raw'));

const { module: normals } = await runnerImport(join(root, 'src', 'domain', 'climate', 'normals.ts'), { configFile: false, root });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One archive request, answered from the cache when it has been made before. */
async function archive(kind, from, to) {
  const file = join(rawDir, `${lat.toFixed(4)}_${lon.toFixed(4)}_${from}-${to}_${kind}.json.gz`);
  if (existsSync(file)) return JSON.parse(gunzipSync(await readFile(file)).toString('utf8'));
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    start_date: `${from}-01-01`,
    end_date: `${to}-12-31`,
    [kind]: (kind === 'daily' ? normals.NORMALS_DAILY_VARS : normals.NORMALS_HOURLY_VARS).join(','),
    timezone: 'auto',
  });
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${ARCHIVE}?${params}`, { headers: { 'user-agent': 'GardenSync climate profile builder' } });
    if (res.ok) {
      const text = await res.text();
      await mkdir(rawDir, { recursive: true });
      await writeFile(file, gzipSync(text));
      return JSON.parse(text);
    }
    if (res.status !== 429 || attempt >= 4) throw new Error(`Open-Meteo HTTP ${res.status}: ${await res.text()}`);
    console.warn(`rate limited, waiting ${attempt} minute(s)`);
    await sleep(60_000 * attempt);
  }
}

/** Whether the last day of the run has its values: then the year is complete in the archive. */
const complete = (body) =>
  ['temperature_2m_min', 'temperature_2m_max', 'precipitation_sum', 'et0_fao_evapotranspiration', 'sunshine_duration'].every(
    (k) => typeof body.daily[k]?.at(-1) === 'number',
  );

const lastYear = new Date().getFullYear() - 1;
let years = [lastYear - 29, lastYear];
let daily = await archive('daily', ...years);
if (!complete(daily)) {
  years = [lastYear - 30, lastYear - 1];
  daily = await archive('daily', ...years);
}
const hourly = await archive('hourly', ...years);

const town = normals.buildTownNormals(
  { ...daily, hourly: hourly.hourly },
  { place: { name: args.name, region: args.region, country: args.country, lat, lon }, asOf: new Date().toLocaleDateString('en-CA') },
);

// One line per daily series keeps the file small and its diffs readable.
const { daily: series, ...profile } = normals.loadTownNormals(town);
const head = JSON.stringify(profile, null, 1).slice(0, -2);
const body = Object.entries(series)
  .map(([k, xs]) => `  "${k}": ${JSON.stringify(xs)}`)
  .join(',\n');
const out = resolve(args.out);
const json = `${head},\n "daily": {\n${body}\n }\n}\n`;
await writeFile(out, json);
console.log(`${out}: ${years[0]}-${years[1]}, ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB, grid ${daily.latitude}, ${daily.longitude}, ${daily.elevation} m`);
console.log(JSON.stringify(profile, null, 1));
