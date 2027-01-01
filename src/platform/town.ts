// Any town's weather, from 30 years of daily records: frost dates, warmth, rain and thirst by day.
import { buildTownNormals, NORMALS_DAILY_VARS } from '../domain/climate/normals';
import type { ClimatePlace } from '../domain/climate/compute';
import type { IsoDate } from '../domain/dates';
import type { Town } from '../garden/model';
import { ARCHIVE_URL, lastCompleteYears, OpenMeteoError, type FetchLike } from './openmeteo';

export async function fetchTown(place: ClimatePlace, today: IsoDate, signal?: AbortSignal, fetchFn: FetchLike = (u, i) => globalThis.fetch(u, i)): Promise<Town> {
  const [from, to] = lastCompleteYears(today);
  const q = new URLSearchParams({
    latitude: place.lat.toFixed(2), longitude: place.lon.toFixed(2), start_date: `${from}-01-01`, end_date: `${to}-12-31`, daily: NORMALS_DAILY_VARS.join(','), timezone: 'auto',
  });
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    // A stalled line gives up after 45 seconds instead of saying "reading" for ever.
    res = await fetchFn(`${ARCHIVE_URL}?${q}`, { signal: AbortSignal.any([AbortSignal.timeout(45_000), ...(signal ? [signal] : [])]) });
  } catch (e) {
    throw new OpenMeteoError(signal?.aborted ? 'aborted' : 'network', 'No answer from the weather archive.', undefined, { cause: e });
  }
  if (!res.ok) throw new OpenMeteoError('http', 'The weather archive is busy.', res.status);
  try {
    return buildTownNormals(await res.json(), { place, asOf: today });
  } catch (e) {
    throw new OpenMeteoError('bad-data', 'The weather records for this place could not be read.', undefined, { cause: e });
  }
}
