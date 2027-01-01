// Small pieces used all over the interface.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { SPRITES } from '../world/art';
import { sheetFor } from '../world/flora';
import { crop } from '../science/body';
import { plainly } from '../science/plainly';
import { cap, ftIn } from '../science/words';

const BASE = import.meta.env.BASE_URL;
/** A plant's portrait, standing on its feet. */
export function Fig({ id, size = 100, class: cls = '' }: { id: string; size?: number; class?: string }) {
  const c = crop(id);
  const art = SPRITES[id] ? id : c ? sheetFor(id, c.body).id : 'borage';
  return <img class={`fig ${cls}`} src={`${BASE}art/shelf/${art}.webp`} alt="" draggable={false} style={{ height: `${size}%` }} loading="lazy" decoding="async" />;
}

const PATHS: Record<string, string> = {
  undo: 'M9 7 4 12l5 5M4.5 12H15a5 5 0 0 1 0 10h-3', redo: 'm15 7 5 5-5 5M19.5 12H9a5 5 0 0 0 0 10h3', close: 'M5 5l14 14M19 5 5 19', turn: 'M20 11a8 8 0 1 0-2.3 6M20 4v7h-7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6', copy: 'M8 8h12v12H8zM4 16V4h12', sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  above: 'M4 4h16v16H4zM4 12h16M12 4v16', whole: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'm4 13 5 5L20 6', no: 'M5.6 5.6l12.8 12.8M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  stand: 'M12 3.2a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600zM7.500 21l1.500-6-1.800-1V10.500h9.600V14l-1.800 1 1.500 6', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21', calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', chevron: 'm9 5 7 7-7 7', heart: 'M12 20S4 14.5 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 5.5-8 11-8 11z', drop: 'M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.500 7-12 7-12z', bag: 'M5 8h14l-1 13H6zM9 8a3 3 0 0 1 6 0', basket: 'M3 10h18l-2 10H5zM7 10l4-7M17 10l-4-7', list: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
};
export function Icon({ n, size = 22 }: { n: keyof typeof PATHS | string; size?: number }) {
  return <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[n] ?? ''} /></svg>;
}

/**
 * "4 ft 6", "4'6\"", "4.5 ft" and "54 in" all mean 54 inches. A bare number could be either, so it is
 * taken as whichever lands nearer the size it replaces: 20 over an 8 ft bed is 20 feet, 20 over an
 * 18 inch pot is 20 inches, and 40 over a 15 ft tree is 40 feet.
 */
export function readInches(text: string, was = 12): number | null {
  const t = text.trim().toLowerCase().replace(/[”″]|''/g, '"').replace(/[’′]/g, "'").replace(/,/g, '.');
  const m = /^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inches|inch)?)?$/.exec(t);
  if (m) return +m[1]! * 12 + (m[2] ? +m[2] : 0);
  const i = /^(\d+(?:\.\d+)?)\s*("|in|inches|inch)?$/.exec(t);
  if (!i) return null;
  const n = +i[1]!;
  if (i[2] || n <= 0) return n;
  const off = (v: number) => Math.abs(Math.log(v / Math.max(1, was)));
  return off(n * 12) < off(n) ? n * 12 : n;
}

/** A length you can type any way you like, nudge by the inch, or run up by holding the button. */
export function Inches({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const live = useRef({ value, put: (_: number) => {} });
  const run = useRef(0);
  const fit = (v: number) => Math.round(Math.max(min, Math.min(max, v)) * 4) / 4;
  live.current = { value, put: (v) => { const n = fit(v); if (n !== value) onChange(n); } };
  useEffect(() => () => clearTimeout(run.current), []);
  const read = text === null ? null : readInches(text, value);
  const bad = text !== null && text.trim() !== '' && read === null;
  const done = () => { if (read !== null) live.current.put(read); setText(null); };
  /** One press is one step. Held down, it runs, and after a while it runs in bigger steps. */
  const hold = (way: number) => {
    let n = 0;
    const go = () => {
      const { value: v, put } = live.current;
      const big = step >= 6 || n < 10 ? step : 6;
      put(big === step ? v + way * step : way > 0 ? Math.floor(v / 6) * 6 + 6 : Math.ceil(v / 6) * 6 - 6);
      run.current = window.setTimeout(go, n++ === 0 ? 420 : 110);
    };
    clearTimeout(run.current);
    go();
  };
  const stop = () => clearTimeout(run.current);
  const button = (way: number) => (
    <button type="button" aria-label={`${label}: ${step === 1 ? 'an inch' : step === 12 ? 'a foot' : `${step} inches`} ${way < 0 ? 'less' : 'more'}`} disabled={way < 0 ? value <= min : value >= max}
      onPointerDown={(e) => { if (e.button === 0) hold(way); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (e.detail === 0) live.current.put(value + way * step); }}><Icon n={way < 0 ? 'minus' : 'plus'} size={18} /></button>
  );
  return (
    <div class={`inches${bad ? ' bad' : ''}`}>
      <span class="inches-label" id={`l-${label}`}>{label}</span>
      {button(-1)}
      <input aria-labelledby={`l-${label}`} value={text ?? ftIn(value)} inputMode="text" autoComplete="off" enterKeyHint="done" onInput={(e) => setText(e.currentTarget.value)} onBlur={done} onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => { if (e.key === 'Enter') { done(); const box = e.currentTarget; requestAnimationFrame(() => box.select()); } else if (e.key === 'Escape') { setText(null); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setText(null); live.current.put(value + (e.key === 'ArrowUp' ? step : -step)); } }} />
      {button(1)}
      {bad ? <em>Try 4 ft 6, or 54 in</em> : read !== null && ftIn(fit(read)) !== text!.trim() && <em class="reads">{ftIn(fit(read))}</em>}
    </div>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: ComponentChildren; note?: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={o.id === value} key={o.id} onClick={() => onChange(o.id)}>
          <span>{o.label}</span>{o.note && <small>{o.note}</small>}
        </button>
      ))}
    </div>
  );
}
let key = false;
if (typeof addEventListener !== 'undefined') {
  addEventListener('keydown', () => { key = true; }, true);
  addEventListener('pointerdown', () => { key = false; }, true);
}
/** True when the last thing touched was the keyboard, so focus should follow what opens. */
export const byKey = () => key;
/**
 * For things that are dragged. A quick flick otherwise counts as throwing the page, and the browser
 * then swallows the next tap anywhere. Pointer events still arrive as usual.
 */
export function ours(el: HTMLElement | null): void {
  if (!el || el.dataset.ours) return;
  el.dataset.ours = '1';
  el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
}
export const money = (n: number) => `$${n < 10 && n % 1 ? n.toFixed(2) : Math.round(n)}`;

/** Text with the garden words in it underlined: press one and it says what it means. */
export function Plain({ text }: { text: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const bits = plainly(text);
  if (bits.length === 1 && !bits[0]!.means) return <>{text}</>;
  const now = bits.find((b) => b.means && b.text === open);
  return (
    <>
      {bits.map((b) => (b.means ? <button type="button" class="word" key={b.text} aria-expanded={open === b.text} onClick={(e) => { e.stopPropagation(); setOpen(open === b.text ? null : b.text); }}>{b.text}</button> : b.text))}
      {now && <span class="meaning" role="note"><b>{cap(now.text)}</b>: {now.means}</span>}
    </>
  );
}

/** Hand a text file to the browser's own downloads. */
export function download(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
