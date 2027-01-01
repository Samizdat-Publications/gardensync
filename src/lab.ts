import { dayFromParts } from './domain/dates';
import { exampleGarden } from './garden/home';
import { siteOf } from './garden/site';
import { PROP_PRESETS } from './garden/catalog';
import type { Prop } from './garden/model';
import { World } from './world/world';
const q = new URLSearchParams(location.search);
const c = document.getElementById('c') as HTMLCanvasElement;
const w = new World(c);
const g = exampleGarden(2027);
if (q.get('props')) {
  // Every kind of prop, in a row behind the beds. props=NAME lays out that one alone, w, l, h and color to try sizes.
  const only = q.get('props')!;
  const all: Prop[] = [...PROP_PRESETS, { what: 'spigot' as const, label: 'Spigot', w: 6, l: 6, h: 36 }].map((p, i) => ({ id: `lab-${i}`, kind: 'prop', what: p.what, name: p.label, x: 0, y: -150, rot: Number(q.get('rot') ?? 0), w: p.w, l: p.l, h: p.h }));
  const row = all.filter((p) => only === '1' || p.what === only);
  const n = (k: string) => Number(q.get(k));
  if (only !== '1') for (const p of row) { if (n('w')) p.w = n('w'); if (n('l')) p.l = n('l'); if (n('h')) p.h = n('h'); if (q.get('color')) p.color = q.get('color')!; }
  let x = -row.reduce((a, p) => a + p.w + 26, -26) / 2;
  for (const p of row) { p.x = x + p.w / 2; p.y = -150 - Math.min(40, p.l / 3); x += p.w + 26; }
  // One alone stands beside the beds, out in the open.
  if (only !== '1') for (const p of row) { p.x = 190 + p.w / 2; p.y = 0; }
  g.props.push(...row);
}
const [m, d] = (q.get('day') ?? '7-25').split('-').map(Number) as [number, number];
w.hour = Number(q.get('hour') ?? 8.9);
w.resize(innerWidth, innerHeight);
w.view.want.pitch = Number(q.get('pitch') ?? 0.68);
w.view.want.yaw = Number(q.get('yaw') ?? 0);
w.set(siteOf(g), dayFromParts(2027, m, d));
w.setWeather({ snow: Number(q.get('snow') ?? 0), dormant: Number(q.get('dormant') ?? 0), leaves: Number(q.get('leaves') ?? 0), wet: 0 });
w.view.frame(w.bounds(g), true);
if (q.get('dist')) { w.view.want.dist = Number(q.get('dist')); w.view.want.x = Number(q.get('x') ?? 0); w.view.want.z = Number(q.get('z') ?? 0); w.view.now = { ...w.view.want }; w.view.apply(); }
(window as unknown as { w: World; g: unknown }).w = w;
(window as unknown as { g: unknown }).g = g;
