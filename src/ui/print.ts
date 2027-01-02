// Print the plan and the year's jobs on plain paper.
import { garden, jobs, say, settled } from './store';

export async function printPlan(): Promise<void> {
  const w = window.open('', '_blank');
  if (!w) { say('Your browser blocked the print page. Allow pop-ups for this site and try again.', 'no'); return; }
  const { fridgePage } = await import('./fridge');
  const crest = new URL('/icons/crest.png', location.href).href;
  const html = fridgePage(settled.value, jobs.value.filter((j) => !j.idea), { crest });
  const page = new DOMParser().parseFromString(html, 'text/html');
  const d = w.document;
  d.title = `${garden.value.name}, ${garden.value.year}`;
  // The page's security rules do not allow style text inside markup, so the styles go in as a sheet.
  const css = [...page.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
  page.querySelectorAll('style, script').forEach((s) => s.remove());
  d.body.replaceChildren(...[...page.body.childNodes].map((n) => d.importNode(n, true)));
  const sheet = new (w as unknown as { CSSStyleSheet: typeof CSSStyleSheet }).CSSStyleSheet();
  // The same two typefaces as the app, already loaded here.
  sheet.replaceSync(css.replaceAll("'Libre Franklin'", "'Libre Franklin Variable'").replaceAll("'Besley'", "'Besley Variable'"));
  d.adoptedStyleSheets = [sheet];
  // Safari will not lend one page's typefaces to another. The page reads fine in the plain ones.
  document.fonts.forEach((f) => { try { if (f.status === 'loaded') d.fonts.add(f); } catch { /* plain ones it is */ } });
  const ready = [...d.images].map((img) => (img.complete ? Promise.resolve() : new Promise<void>((res) => { img.onload = () => res(); img.onerror = () => res(); })));
  await Promise.race([Promise.all(ready), new Promise<void>((res) => setTimeout(res, 600))]);
  setTimeout(() => { w.focus(); w.print(); }, 150);
}
