// Has the gardener moved a plant out of its season? The schedule knows the good windows; this puts
// the trouble with any other date into words.
import { dayFromParts, type DayNum } from '../domain/dates';
import { scheduleMethod } from '../domain/schedule/project';
import { plantSchedule, type ScheduleWindow } from '../domain/schedule/windows';
import type { Garden } from '../garden/model';
import type { Planted } from '../garden/site';
import { cap, dayWords, plural, verbFor } from './words';

const memo = new WeakMap<object, Map<string, ScheduleWindow[]>>();
function windowsOf(one: Planted, g: Garden, season: number): ScheduleWindow[] {
  let m = memo.get(g.climate);
  if (!m) memo.set(g.climate, (m = new Map()));
  const method = scheduleMethod(one.planting.method);
  const key = `${one.crop.id}|${season}|${method}`;
  let w = m.get(key);
  if (!w) m.set(key, (w = plantSchedule(one.crop.plant, g.climate, season).windows.filter((x) => x.method === method)));
  return w;
}

/** What heat does to the crops that hate it. Sources: docs/v9/research/extension-numbers.md. */
const HEAT: Record<string, string> = {
  lettuce: 'Several days above 75°F turn lettuce bitter and send it to seed',
  spinach: 'Spinach goes to seed at about 80°F and in the long days of June',
  pea: 'Peas stop flowering and setting pods above 85°F',
  broccoli: 'In days of 86°F and warm nights, broccoli makes no head, or a loose bitter one',
  cauliflower: 'In days of 86°F and warm nights, cauliflower makes no head, or a loose bitter one',
  radish: 'In summer heat radishes turn hot and woody, or go to seed',
  cilantro: 'Cilantro goes to seed within weeks in summer heat',
};
const SLIP = 3;

/** The trouble with this planting's date, or null when it is in season. */
export function offSeason(one: Planted, g: Garden): string | null {
  const ph = one.phases;
  // Things in the ground already, and ones that live for years, are past arguing with.
  if (!ph || one.life.perennial || one.planting.actual?.bedIn || ph.kind === 'overwinter' || !g.climate.lastFrost.p50) return null;
  const windows = windowsOf(one, g, ph.season).filter((w) => w.kind !== 'overwinter').sort((a, b) => a.bedIn.start - b.bedIn.start);
  if (!windows.length) return null;
  const d = ph.bedIn, name = one.crop.plant.name, many = cap(plural(name));
  if (windows.some((w) => d >= w.bedIn.start - SLIP && d <= w.bedIn.end + SLIP)) return null;
  const next = windows.find((w) => w.bedIn.start > d), before = windows.some((w) => w.bedIn.end < d);
  if (!before && next) {
    const late = g.climate.lastFrost.p90 ?? g.climate.lastFrost.p50;
    return one.crop.plant.frost === 'tender'
      ? `That is early. Frost kills ${plural(name)}, and it is only over by ${md(late)} in nine years out of ten. ${dayWords(next.bedIn.start)} is safer.`
      : `That is early. The ground is still cold, and ${plural(name)} will sit and do nothing. ${dayWords(next.bedIn.start)} is better.`;
  }
  const heat = HEAT[one.crop.id] ?? (one.crop.plant.temp.maxC <= 24 && one.crop.plant.frost !== 'tender' ? `${many} ${verbFor(name, 'does', 'do')} badly in summer heat` : null);
  const summer = d < dayFromParts(ph.season, 8, 20);
  if (next) return `${heat ?? `${many} would come ready at a bad time`}. ${dayWords(next.bedIn.start)} is a better day: then they finish in the cool of fall.`;
  if (!ph.harvest || ph.harvest.end - ph.harvest.start < 7) return `Too late to finish. The freeze would come before there is anything to pick.`;
  if (heat && summer) return `${heat}, and this would grow straight into it.`;
  return `That is late. There will be less to pick before the freeze.`;
}
function md(s: string): string {
  const d: DayNum = dayFromParts(2001, +s.slice(0, 2), +s.slice(3));
  return dayWords(d);
}
