// The paintings a visit did not happen to show, fetched quietly afterwards so the whole garden works without
// a connection. The service worker keeps what passes through it; this only asks. It never throws.

const AT_ONCE = 4;

export async function putByArt(): Promise<void> {
  try {
    if (!('serviceWorker' in navigator) || !('caches' in self)) return;
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
    const list = await (await fetch('art.json')).json() as unknown;
    if (!Array.isArray(list)) return;
    const have = new Set((await (await caches.open('art')).keys()).map((r) => new URL(r.url).pathname));
    const want = list.filter((f): f is string => typeof f === 'string' && f.startsWith('art/') && !have.has(new URL(f, document.baseURI).pathname));
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let f = want.shift(); f; f = want.shift()) await (await fetch(f, { priority: 'low' })).blob();
    }));
  } catch { /* no connection or no room: the next visit asks again */ }
}
