import { describe, expect, it } from 'vitest';
import { dayFromParts } from '../../src/domain/dates';
import { exampleGarden } from '../../src/garden/home';
import { siteOf } from '../../src/garden/site';
import { toIcs } from '../../src/platform/ics';
import { planJobs, type Job } from '../../src/science/plan';

const job = (more: Partial<Job>): Job => ({ id: 'j', kind: 'sow', plantId: 'carrot', plantings: ['p1'], beds: ['b'], day: dayFromParts(2027, 4, 3), until: dayFromParts(2027, 4, 24), title: 'Sow carrots', where: 'Bed', steps: ['Sow.'], why: 'Cool soil.', done: false, key: false, ...more }) as Job;
/** What a calendar app reads: folded lines joined up again. */
const unfold = (s: string) => s.replace(/\r\n /g, '').split('\r\n');

describe('the calendar file', () => {
  const all = planJobs(siteOf(exampleGarden(2027)));
  const file = toIcs(all, 'Example backyard', 2027);
  it('is well formed', () => {
    expect(file.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:')).toBe(true);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(file.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const l of file.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    const lines = unfold(file);
    const n = all.filter((j) => !j.done).length;
    for (const k of ['BEGIN:VEVENT', 'END:VEVENT']) expect(lines.filter((l) => l === k)).toHaveLength(n);
    const ids = lines.filter((l) => l.startsWith('UID:'));
    expect(new Set(ids).size).toBe(n);
  });
  it('makes one all-day event that ends the next day, with the last good day in the notes', () => {
    const l = unfold(toIcs([job({})], 'G', 2027));
    expect(l).toContain('DTSTART;VALUE=DATE:20270403');
    expect(l).toContain('DTEND;VALUE=DATE:20270404');
    expect(l.find((x) => x.startsWith('DESCRIPTION'))).toContain('Any time from April 3 to April 24.');
  });
  it('escapes text and folds without splitting a letter', () => {
    const title = `Peppers, hot; and \\ sweet\nEND:VEVENT ${'jalapeño '.repeat(20)}`;
    const out = toIcs([job({ title })], 'A, B', 2027);
    for (const l of out.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    const l = unfold(out);
    expect(l).toContain('X-WR-CALNAME:A\\, B 2027');
    expect(l.find((x) => x.startsWith('SUMMARY'))).toBe(`SUMMARY:Peppers\\, hot\\; and \\\\ sweet\\nEND:VEVENT ${'jalapeño '.repeat(20)}`);
    expect(l.filter((x) => x === 'END:VEVENT')).toHaveLength(1);
  });
  it('keeps the id when the date moves, rings the evening before a frost job only, and skips done jobs', () => {
    const uid = (s: string) => unfold(s).find((l) => l.startsWith('UID:'));
    expect(uid(toIcs([job({})], 'G', 2027))).toBe(uid(toIcs([job({ day: job({}).day + 5, id: 'other' })], 'G', 2027)));
    expect(toIcs([job({})], 'G', 2027)).not.toContain('VALARM');
    expect(toIcs([job({ kind: 'cover', plantings: [] })], 'G', 2027)).toContain('TRIGGER:-PT6H');
    expect(toIcs([job({ done: true })], 'G', 2027)).not.toContain('VEVENT');
  });
});
