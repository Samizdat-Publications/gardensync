// Small helpers for saying things plainly.
import { partsFromDay, type DayNum } from '../domain/dates';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dayWords(d: DayNum): string {
  const p = partsFromDay(d);
  return `${MONTHS[p.month - 1]} ${p.day}`;
}
export function dayShort(d: DayNum): string {
  const p = partsFromDay(d);
  return `${MONTHS[p.month - 1]!.slice(0, 3)} ${p.day}`;
}
export function monthWords(d: DayNum): string {
  return MONTHS[partsFromDay(d).month - 1]!;
}
/** 66 becomes "5 and a half feet"; 14 becomes "14 inches". */
export function heightWords(inches: number): string {
  if (inches < 23) return `${Math.round(inches)} inches`;
  const half = Math.round(inches / 6) / 2;
  const whole = Math.floor(half);
  return `${whole}${half > whole ? ' and a half' : ''} ${half <= 1 ? 'foot' : 'feet'}`;
}
export function ftIn(inches: number): string {
  const r = Math.round(inches * 2) / 2;
  const f = Math.floor(r / 12);
  const i = r - f * 12;
  return f === 0 ? `${i} in` : i === 0 ? `${f} ft` : `${f} ft ${i} in`;
}
/** Hours of sun are told to the half hour, and compared that way too. */
export const half = (h: number): number => Math.round(h * 2) / 2;
export function hoursWords(h: number): string {
  const r = half(h);
  return r === 1 ? '1 hour' : `${r} hours`;
}
const IRREGULAR: Record<string, string> = {
  garlic: 'garlic', basil: 'basil', lettuce: 'lettuce', spinach: 'spinach', kale: 'kale', corn: 'corn', 'sweet corn': 'sweet corn', okra: 'okra', dill: 'dill', cilantro: 'cilantro', parsley: 'parsley', thyme: 'thyme', oregano: 'oregano', rosemary: 'rosemary', sage: 'sage', mint: 'mint', chives: 'chives', borage: 'borage', arugula: 'arugula', asparagus: 'asparagus', broccoli: 'broccoli', cauliflower: 'cauliflower', 'bok choy': 'bok choy', 'swiss chard': 'Swiss chard', collards: 'collards', 'brussels sprouts': 'Brussels sprouts', rhubarb: 'rhubarb', cosmos: 'cosmos', 'sweet alyssum': 'sweet alyssum', calendula: 'calendula', lavender: 'lavender', yarrow: 'yarrow', echinacea: 'echinacea', phacelia: 'phacelia', buckwheat: 'buckwheat', fennel: 'fennel', hyssop: 'hyssop', catnip: 'catnip', chamomile: 'chamomile', 'lemon balm': 'lemon balm', 'bee balm': 'bee balm', celery: 'celery', 'crimson clover': 'crimson clover', 'winter squash': 'winter squash', zucchini: 'zucchini',
  'french marigold': 'French marigolds', 'cilantro / coriander': 'cilantro', 'collard greens': 'collard greens', 'black-eyed susan': 'black-eyed Susans',
};
export function plural(name: string): string {
  const k = name.toLowerCase();
  if (IRREGULAR[k]) return IRREGULAR[k]!;
  if (/(to|sh|ch|s)$/.test(k)) return `${k}es`;
  if (/[^aeiou]y$/.test(k)) return `${k.slice(0, -1)}ies`;
  return `${k}s`;
}
export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function listWords(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const PROPER = /\b(swiss|brussels|french|susan)\b/g;
/** A plant's name inside a sentence: "sweet pepper", "Swiss chard". */
export function lower(name: string): string {
  return name.toLowerCase().replace(/ \/ .*$/, '').replace(PROPER, (w) => cap(w));
}
/** Basil does, peppers do. */
export function verbFor(name: string, one: string, more: string): string {
  return plural(name).toLowerCase() === lower(name).toLowerCase() ? one : more;
}
