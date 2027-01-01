// The year's jobs as a calendar file (RFC 5545) that Apple, Google and Outlook calendars all open.
// Pure: no clock and no network, so the same plan always gives the same file.
import { dayFromParts, partsFromDay, type DayNum } from '../domain/dates';
import type { Job } from '../science/plan';
import { dayWords } from '../science/words';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function stamp(d: DayNum): string {
  const p = partsFromDay(d);
  return `${pad(p.year, 4)}${pad(p.month)}${pad(p.day)}`;
}

/** Text values: backslash, semicolon, comma and newline are escaped; other control characters go. */
function text(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[\\;,]/g, (c) => `\\${c}`)
    .replace(/\n/g, '\\n');
}

const bytes = new TextEncoder();
/** Lines may be at most 75 octets; the rest continues on lines that start with a space. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = '', size = 0;
  for (const ch of line) {
    const n = bytes.encode(ch).length;
    if (size + n > 75) {
      out.push(cur);
      cur = ' ';
      size = 1;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

/**
 * The same job keeps its id when its date moves, so importing again updates it rather than adding a
 * second one. Plant jobs are known by their kind and first planting, garden jobs by their own id.
 */
function uid(j: Job, year: number): string {
  const raw = j.plantings.length ? `${j.kind}-${[...j.plantings].sort()[0]}` : j.id;
  return `${raw.replace(/[^A-Za-z0-9-]+/g, '-')}-${year}@gardensync`;
}

/** Jobs not yet done, each on its first good day; the last day it still works is in the notes. */
export function toIcs(jobs: readonly Job[], gardenName: string, year: number): string {
  const made = `${stamp(dayFromParts(year, 1, 1))}T000000Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GardenSync//GardenSync 9//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${text(`${gardenName} ${year}`)}`];
  const used = new Map<string, number>();
  for (const j of jobs) {
    if (j.done || j.idea) continue;
    let id = uid(j, year);
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    if (n) id = `${n + 1}-${id}`;
    const notes = [
      j.every ? '' : j.until > j.day ? `Any time from ${dayWords(j.day)} to ${dayWords(j.until)}.` : '',
      j.where ? `Where: ${j.where}` : '',
      j.steps.map((s, i) => (j.steps.length > 1 ? `${i + 1}. ${s}` : s)).join('\n'),
      j.why ? `Why: ${j.why}` : '',
    ].filter(Boolean).join('\n\n');
    lines.push('BEGIN:VEVENT', `UID:${id}`, `DTSTAMP:${made}`, `DTSTART;VALUE=DATE:${stamp(j.day)}`, `DTEND;VALUE=DATE:${stamp(j.day + 1)}`, `SUMMARY:${text(j.title)}`);
    if (j.every) lines.push(`RRULE:FREQ=WEEKLY;INTERVAL=${Math.round(j.every.days / 7)};UNTIL=${stamp(j.every.until)}`);
    if (j.where) lines.push(`LOCATION:${text(j.where)}`);
    if (notes) lines.push(`DESCRIPTION:${text(notes)}`);
    lines.push('TRANSP:TRANSPARENT');
    // All-day events start at midnight, so six hours before is 6 in the evening the day before.
    if (j.kind === 'cover') lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(j.title)}`, 'TRIGGER:-PT6H', 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
