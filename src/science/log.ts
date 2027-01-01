// What really came out of the garden, as the gardener wrote it down.
import type { Garden } from '../garden/model';
import { amountWords, type HarvestUnit } from './harvest';

export type Entry = Garden['picked'][number];
export type LogUnit = 'lb' | 'oz' | 'count';

/** A typed amount as an entry, or null when it is not one. Weights are kept in ounces. */
export function entryOf(id: string, plantId: string, text: string, unit: LogUnit, on: string, bedId?: string): Entry | null {
  const n = Number(text.trim().replace(',', '.'));
  if (!text.trim() || !Number.isFinite(n) || n <= 0 || n > 9999) return null;
  const amount = unit === 'count' ? { count: Math.max(1, Math.round(n)) } : { oz: Math.round((unit === 'lb' ? n * 16 : n) * 10) / 10 };
  return { id, plantId, on, ...amount, ...(bedId ? { bedId } : {}) };
}

export interface Total { oz: number; count: number; times: number }
const add = (m: Map<string, Total>, k: string, e: Entry) => { const t = m.get(k) ?? { oz: 0, count: 0, times: 0 }; m.set(k, { oz: t.oz + (e.oz ?? 0), count: t.count + (e.count ?? 0), times: t.times + 1 }); };
/** Totals by crop, and by crop in each bed under `plantId|bedId`. */
export function totals(g: Pick<Garden, 'picked'>): Map<string, Total> {
  const m = new Map<string, Total>();
  for (const e of g.picked) { add(m, e.plantId, e); if (e.bedId) add(m, `${e.plantId}|${e.bedId}`, e); }
  return m;
}
/** "4.5 lb", "12 cucumbers", or both when some was weighed and some was counted. */
export function totalWords(plantId: string, t: Pick<Total, 'oz' | 'count'>): string {
  const say = (n: number, unit: HarvestUnit) => amountWords(plantId, n, unit);
  return [t.oz > 0 ? say(t.oz / 16, 'lb') : '', t.count > 0 ? say(t.count, 'count') : ''].filter(Boolean).join(' and ');
}
