import { describe, expect, it } from 'vitest';
import { bedFromPreset, presetById, propFromPreset, PROP_PRESETS } from '../../src/garden/catalog';
import { emptyGarden, exampleGarden, newPlanting } from '../../src/garden/home';
import { siteOf } from '../../src/garden/site';
import { planJobs } from '../../src/science/plan';
import { fridgePage } from '../../src/ui/fridge';

const page = (g = exampleGarden(2027)) => { const s = siteOf(g); return fridgePage(s, planJobs(s)); };
const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

describe('the page for the fridge', () => {
  const html = page();
  const site = siteOf(exampleGarden(2027));
  it('draws every bed and every plant once', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(count(html, /class="bed"/g)).toBe(site.garden.beds.length);
    expect(count(html, /class="(?:plant|many)"/g)).toBe([...site.planted.values()].reduce((n, p) => n + p.at.length, 0));
    for (const b of site.garden.beds) expect(html).toContain(b.name.replace('&', '&amp;'));
    expect(html).toContain('4 ft by 8 ft');
    expect(html).toContain('3 ft across');
  });
  it('is to scale: the bar and the circles agree', () => {
    const bar = /M8 [\d.]+V[\d.]+H([\d.]+)V/.exec(html)!;
    const feet = Number(/>(\d+) feet</.exec(html)![1]);
    const perInch = (Number(bar[1]) - 8) / (feet * 12);
    const spread = site.planted.get([...site.planted.values()].find((p) => p.crop.id === 'tomato')!.planting.id)!.crop.body.spreadIn;
    const radii = [...html.matchAll(/class="plant"[^>]* r="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(radii.some((r) => Math.abs(r - (spread / 2) * perInch) < 0.05)).toBe(true);
  });
  it('lists every job with a box, except flowers to look at', () => {
    const jobs = planJobs(site);
    expect(count(html, /class="job"/g)).toBe(jobs.length);
    expect(count(html, /class="job"><i>/g)).toBe(jobs.filter((j) => (j.kind as string) !== 'bloom').length);
  });
  it('escapes everything a person typed', () => {
    const g = exampleGarden(2027);
    g.name = '<script>alert(1)</script>';
    g.beds[0]!.name = '"><img src=x onerror=alert(1)>';
    g.props.push({ ...propFromPreset(PROP_PRESETS[0]!, { x: 300, y: 0 }, 'p'), name: '</svg><b>&' });
    const out = page(g);
    expect(out).not.toMatch(/<script|<img|<\/svg><b>/);
    expect(out).toContain('&lt;script&gt;');
  });
  it('turns the arrow with the garden, and survives an empty one', () => {
    const g = exampleGarden(2027);
    g.north = 30;
    expect(page(g)).toContain('rotate(-30 ');
    expect(page(emptyGarden(2027))).toContain('No beds yet');
  });
  it('uses no dark fills, all caps, middle dots or em dashes', () => {
    expect(html).not.toMatch(/uppercase|\u00b7|\u2014/);
    expect([...html.matchAll(/fill:(#?\w+)/g)].map((m) => m[1]).filter((c) => c !== 'none')).toEqual(['#000']);
  });
  it('keeps a far-off bed on the paper', () => {
    const g = emptyGarden(2027);
    g.beds.push(bedFromPreset(presetById('wood-bed'), 0, { x: 0, y: 0 }, 'a', 'A'), bedFromPreset(presetById('wood-bed'), 0, { x: 200, y: 900 }, 'b', 'B'));
    g.plantings.push(newPlanting('zucchini', 'b', 0, 0, 36, 36, 2027));
    const h = Number(/viewBox="0 0 518 ([\d.]+)"/.exec(page(g))![1]);
    expect(h).toBeLessThanOrEqual(530);
  });
  it('stamps the crest in the header when asked, and escapes its URL', () => {
    const out = fridgePage(site, planJobs(site), { crest: '/icons/crest.png' });
    expect(out).toContain('<img class="crest" src="/icons/crest.png" alt="GardenSync">');
    const safe = fridgePage(site, planJobs(site), { crest: 'x" onerror="alert(1)' });
    expect(safe).toContain('src="x&quot; onerror=&quot;alert(1)"');
  });
});
