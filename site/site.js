// GardenSync landing page. The wooden ruler runs the film of the year; the other clips play while they are
// on screen. Without this script the page still reads, with still pictures.
(function () {
  'use strict';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const link = navigator.connection;
  const thrifty = !!(link && (link.saveData || /(^|-)2g$/.test(link.effectiveType || '')));
  const still = calm || thrifty;

  // ---- The year. The film opens on July 24, runs to December 20, then from January 12 back to July 24.
  const film = document.getElementById('year'), slide = document.getElementById('slide'), now = document.getElementById('now'), date = document.getElementById('date');
  const JUL = 204, DEC = 353, JAN = 11, HALF = 5.5, LONG = 11;
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dayAt = (t) => (t < HALF ? JUL + (t / HALF) * (DEC - JUL) : JAN + ((t - HALF) / HALF) * (JUL - JAN));
  const timeOf = (d) => (d >= JUL ? (Math.min(d, DEC) - JUL) / (DEC - JUL) * HALF : HALF + (Math.max(d, JAN) - JAN) / (JUL - JAN) * HALF);
  let day = JUL, held = false, resume = 0;
  const show = (d) => {
    day = d;
    const on = new Date(Date.UTC(2027, 0, 1 + Math.round(d))), words = `${names[on.getUTCMonth()]} ${on.getUTCDate()}`;
    now.style.left = `${(d / 365) * 100}%`;
    date.style.transform = `translateX(calc(-50% + ${d < 20 ? 62 - d * 3 : d > 345 ? -(d - 345) * 3 : 0}px))`;
    if (date.textContent !== words) { date.textContent = words; slide.setAttribute('aria-valuetext', words); slide.setAttribute('aria-valuenow', String(Math.round(d) + 1)); }
  };
  // One seek at a time: the next is asked for when the last has been drawn.
  let want = null;
  const seek = () => { if (want === null || film.seeking) return; const t = want; want = null; film.currentTime = Math.min(LONG - 0.04, t); };
  film.addEventListener('seeked', seek);
  const to = (d) => { film.pause(); clearTimeout(resume); show(Math.max(0, Math.min(364, d))); want = timeOf(day); seek(); };
  const later = () => { clearTimeout(resume); if (!still) resume = setTimeout(() => { if (seen) film.play().catch(() => {}); }, 3500); };
  const at = (e) => { const r = slide.getBoundingClientRect(); to(((e.clientX - r.left) / r.width) * 365); };
  slide.addEventListener('pointerdown', (e) => { held = true; slide.setPointerCapture(e.pointerId); at(e); });
  slide.addEventListener('pointermove', (e) => { if (held) at(e); });
  for (const end of ['pointerup', 'pointercancel']) slide.addEventListener(end, () => { held = false; later(); });
  slide.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2, PageDown: -30, PageUp: 30 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    to(day + by);
    later();
  });
  const tick = () => { if (!film.paused && !film.seeking) show(dayAt(film.currentTime)); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);

  // ---- Clips
  let seen = true;
  const play = (v) => {
    if (still) { if (v !== film) { v.controls = true; if (v.preload === 'none') v.preload = 'metadata'; } return; }
    if (v.preload === 'none') v.preload = 'auto';
    v.play().catch(() => { if (v !== film) v.controls = true; });
  };
  const watch = new IntersectionObserver((list) => {
    for (const e of list) {
      if (e.target === film) seen = e.isIntersecting;
      if (e.isIntersecting) { if (!held) play(e.target); } else e.target.pause();
    }
  }, { threshold: 0.3 });
  watch.observe(film);
  document.querySelectorAll('video[data-inview]').forEach((v) => watch.observe(v));
})();
