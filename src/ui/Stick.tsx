// The year as a feed-store yardstick. Slide anywhere on it and the garden grows or shrinks to that day.
import { useEffect, useRef, useState } from 'preact/hooks';
import { dayFromParts, daysInMonth, type DayNum } from '../domain/dates';
import { flowerDays } from '../science/growth';
import type { Planted } from '../garden/site';
import { planted } from '../garden/site';
import { dayWords } from '../science/words';
import { ours } from './parts';
import { day, dialog, doc, garden, held, jobs, looking, selectedPlanted, showDay, site, stopGlide, today, upNext } from './store';

const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
interface Band { from: DayNum; to: DayNum; tone: 'seed' | 'grow' | 'pick' | 'flower'; label: string }

function bands(p: Planted): Band[] {
  const out: Band[] = [];
  const ph = p.phases;
  if (ph?.indoor) out.push({ from: ph.indoor.start, to: p.life.in, tone: 'seed', label: 'seedlings inside' });
  const end = p.life.out ?? p.life.in + 365;
  const pickFrom = p.life.pick?.start ?? end;
  const flower = p.crop.plant.category === 'flower' ? flowerDays(p.crop.body, p.life, p.life.in + 60) : null;
  out.push({ from: p.life.in, to: flower ? Math.min(flower.start, pickFrom) : Math.min(pickFrom, end), tone: 'grow', label: 'growing' });
  if (flower) out.push({ from: flower.start, to: flower.end, tone: 'flower', label: 'in flower' });
  else if (p.life.pick) out.push({ from: p.life.pick.start, to: p.life.pick.end, tone: 'pick', label: 'picking' });
  return out;
}

export function Stick() {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(1200);
  useEffect(() => {
    const el = box.current!;
    const r = new ResizeObserver(() => setW(el.clientWidth));
    r.observe(el);
    return () => r.disconnect();
  }, []);
  const g = doc.value;
  const y = g.year;
  const start = dayFromParts(y, 1, 1), n = 365 + (daysInMonth(y, 2) - 28);
  const print = w > 1000 ? 210 : 0;
  const pad = 12;
  const L = pad + print, W = w - L - pad;
  const X = (d: DayNum) => L + ((Math.max(start, Math.min(start + n, d)) - start) / n) * W;
  const H = 74, top = 26;
  const md = (s: string | null) => (s ? dayFromParts(y, +s.slice(0, 2), +s.slice(3)) : null);
  const last = md(g.climate.lastFrost.p90), firstF = md(g.climate.firstFrost.p50);
  const h = held.value;
  const one = h?.what === 'plant' ? planted(h.planting, site.value.beds.get(h.over ?? '') ?? [...site.value.beds.values()][0] ?? { id: 'x', kind: 'bed', preset: 'row', name: '', shape: 'rect', x: 0, y: 0, rot: 0, w: 99, l: 99, h: 0, material: 'mound', open: true }, garden.value) : selectedPlanted.value;
  const list = one ? bands(one) : [];
  const all = [...site.value.planted.values()];
  const picks = all.filter((p) => p.life.pick && p.crop.plant.category !== 'flower').map((p) => p.life.pick!);
  const next = looking.value ? null : upNext.value;

  const set = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    stopGlide();
    day.value = Math.round(start + Math.max(0, Math.min(1, (e.clientX - r.left - L) / W)) * (n - 1));
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -7, ArrowUp: 7, PageDown: -30, PageUp: 30 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    stopGlide();
    day.value = Math.max(start, Math.min(start + n - 1, day.value + by));
  };
  const ticks: string[] = [];
  const px = W / n;
  for (let d = 0; d <= n; d++) {
    const week = d % 7 === 0;
    if (!week && px < 2.6) continue;
    ticks.push(`M${(L + d * px).toFixed(1)} ${H}v${week ? -12 : -6}`);
  }
  const months = M.map((name, i) => { const a = dayFromParts(y, i + 1, 1); return { name, x: X(a), x2: X(a + daysInMonth(y, i + 1)) }; });
  const place = g.climate.place?.name ?? 'My town';
  const shown = day.value < start || day.value >= start + n ? null : X(day.value);
  const tab = 104;
  return (
    <div class="stick" ref={box} data-panel>
      {print > 0 && (
        <button type="button" class="stick-print" onClick={() => { dialog.value = 'settings'; }} title="Town, compass, backup" style={{ width: `${print}px` }}>
          <b>GardenSync</b><span>{place}, {y}</span>
        </button>
      )}
      <div class="stick-slide" ref={ours} role="slider" tabIndex={0} aria-label="Day of the year" aria-valuemin={1} aria-valuemax={n} aria-valuenow={day.value - start + 1} aria-valuetext={dayWords(day.value)} onKeyDown={key}
        style={{ left: `${L - pad}px` }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e); }} />
      <svg width={w} height={H} aria-hidden="true">
        <defs>
          <pattern id="frost" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="7" height="7" fill="#3f6fa3" opacity=".2" /><rect width="2.600" height="7" fill="#3f6fa3" opacity=".55" /></pattern>
        </defs>
        {last && <rect x={L} y={top} width={X(last) - L} height={H - top} fill="url(#frost)" />}
        {firstF && <rect x={X(firstF)} y={top} width={L + W - X(firstF)} height={H - top} fill="url(#frost)" />}
        {!one && picks.map((p, i) => <rect key={i} x={X(p.start)} y={top} width={Math.max(2, X(p.end) - X(p.start))} height={5} fill="#e08f0e" opacity={0.34} />)}
        <path d={ticks.join('')} stroke="#4a3018" stroke-width="1" opacity=".62" fill="none" />
        {months.map((m, i) => (
          <g key={i}>
            <path d={`M${m.x.toFixed(1)} ${top}V${H}`} stroke="#4a3018" stroke-width="1.5" opacity=".8" />
            <text x={m.x + (px > 2.6 ? 8 : 4)} y={top + 21} class="stick-month">{W > 1240 ? m.name : W > 560 ? m.name.slice(0, 3) : m.name[0]}</text>
          </g>
        ))}
        {list.map((b, i) => <rect key={i} class={`band ${b.tone}`} x={X(b.from)} y={top - 1} width={Math.max(0, X(b.to) - X(b.from))} height={8} />)}
        {today.value >= start && today.value < start + n && <path d={`M${X(today.value)} ${H}v-22m-5 22h10z`} stroke="#17332d" stroke-width="3" fill="#17332d" />}
        {next && next.day >= start && !one && <path d={`M${X(Math.max(next.day, today.value))} ${top + 2}v-16h13l-4 4.5 4 4.5h-13`} fill="#c81e4a" stroke="#c81e4a" stroke-width="1.6" stroke-linejoin="round" />}
        {shown !== null && (
          <g class="stick-now">
            <path d={`M${shown} 20V${H}`} stroke="#17332d" stroke-width="2.5" />
            <g transform={`translate(${Math.max(print > 0 ? L - 6 : 4, Math.min(w - tab - 4, shown - tab / 2))} 0)`}>
              <rect width={tab} height="24" rx="3" fill="#17332d" />
              <text x={tab / 2} y="17" text-anchor="middle">{dayWords(day.value).replace('September', 'Sept').replace('December', 'Dec').replace('November', 'Nov')}</text>
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
export { showDay, jobs };
