import { render } from 'preact';
import '@fontsource-variable/besley/wght.css';
import '@fontsource-variable/libre-franklin/wght.css';
import './ui/app.css';
import { App } from './ui/App';

// The bed signs are painted onto canvas, which needs its typeface loaded first.
const start = () => render(<App />, document.getElementById('app')!);
Promise.race([document.fonts.load('600 40px "Besley Variable"'), new Promise((r) => setTimeout(r, 1200))]).then(start, start);
if (import.meta.env.DEV) void import('./ui/store').then((s) => { (window as unknown as { store: unknown }).store = s; });
