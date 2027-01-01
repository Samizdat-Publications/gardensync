import { dayFromParts } from './domain/dates';
import { exampleGarden } from './garden/home';
import { siteOf } from './garden/site';
import { World } from './world/world';
const q = new URLSearchParams(location.search);
const c = document.getElementById('c') as HTMLCanvasElement;
const w = new World(c);
const g = exampleGarden(2027);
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
