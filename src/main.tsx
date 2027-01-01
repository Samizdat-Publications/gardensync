import { render } from 'preact';
import '@fontsource-variable/besley/wght.css';
import '@fontsource-variable/libre-franklin/wght.css';
import './ui/app.css';
import { App } from './ui/App';
import { bringOld } from './ui/store';

// The bed signs are painted onto canvas, which needs its typeface loaded first.
const root = document.getElementById('app')!;
const start = () => { root.textContent = ''; render(<App />, root); };
const signs = Promise.race([document.fonts.load('600 40px "Besley Variable"'), new Promise((r) => setTimeout(r, 1200))]);
Promise.allSettled([signs, bringOld()]).then(start);
if (import.meta.env.PROD) setTimeout(() => void import('./platform/offline').then((o) => o.putByArt(), () => undefined), 6000);
if (import.meta.env.DEV) void import('./ui/store').then((s) => { (window as unknown as { store: unknown }).store = s; });
