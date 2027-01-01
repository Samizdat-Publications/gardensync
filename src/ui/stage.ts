// The hands. Turns fingers and mouse into gardening: pick something up, hold it over the garden,
// see at once whether it will do well there, put it down. Owns the 3D world.
import { effect } from '@preact/signals';
import { Vector3 } from 'three';
import { dayFromParts, type DayNum } from '../domain/dates';
import type { Bed, Garden, Planting, Prop } from '../garden/model';
import { inside, soilDepth, soilOutline, toBed, toGarden } from '../garden/shapes';
import { planted, siteOf, type Planted, type Site } from '../garden/site';
import { crop } from '../science/body';
import { judge, nearestGood, poor, standAt, type Verdict } from '../science/fit';
import { repeats } from '../science/rotation';
import { afterThese, followOn, inTheWay, type Follow } from '../science/follow';
import { sizeOn } from '../science/growth';
import { sunHoursAt } from '../science/shade';
import { castersOn, raysOn } from '../garden/site';
import { FitMap, startPatch } from '../science/suggest';
import { FT } from '../world/paint';
import { CHALK, DIP, HOLE, Marks, washTexture, type Label, type Ring } from '../world/marks';
import { Life } from '../world/life';
import { World } from '../world/world';
import { linksOf } from '../science/friends';
import { skyOn } from '../world/sky';
import { dayWords, plural } from '../science/words';
import { ours } from './parts';
import {
  calm, change, day, doc, highSummer, sore, stopGlide, draft, dragging, garden, held, hint, hour, intro, looking, picked, say, showDay, site, step, sunMap, undo, withBed, withPlanting, withProp, type Held, type Pick,
} from './store';

interface Finger { id: number; x: number; y: number; x0: number; y0: number; touch: boolean }
/** Thin gouache over the soil: you can still see what you are planting in. */
const WASH: Record<'good' | 'again' | 'later' | 'no', [number, number, number, number]> = { good: [0.82, 0.96, 0.4, 0.36], again: [0.42, 0.58, 0.9, 0.42], later: [0.871, 0.392, 0.021, 0.58], no: [0.392, 0.032, 0.069, 0.5] };
type Mode = null | 'maybe' | 'pan' | 'orbit' | 'pinch' | 'move' | 'carry' | 'sow';

const dist = (a: Finger, b: Finger) => Math.hypot(a.x - b.x, a.y - b.y);
/** Bare ground to stand a held plant on while it is not over a bed. */
const YARD: Bed = { id: 'yard', kind: 'bed', preset: 'row', name: '', shape: 'rect', x: 0, y: 0, rot: 0, w: 2400, l: 2400, h: 0, material: 'mound', open: true };

export class Stage {
  readonly world: World;
  readonly marks = new Marks();
  readonly life: Life;
  private fingers = new Map<number, Finger>();
  private mode: Mode = null;
  private target: Pick | null = null;
  private grab = { dx: 0, dy: 0 };
  private moved = false;
  /** Last pointer place over the picture. */
  private at = { x: 0, y: 0, over: false };
  private maps = new Map<string, FitMap>();
  private mapKey = '';
  private sunKey = '';
  private wash = new Map<string, number>();
  private stopAll: (() => void)[] = [];
  private first = true;
  private hovering = false;
  /** Called each frame so labels pinned to the garden can follow it. */
  readonly follow = new Set<() => void>();
  /** Where the held thing is on screen, for the note beside it. */
  say = { x: 0, y: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.world = new World(canvas);
    this.life = new Life(this.world.art);
    this.world.scene.add(this.marks.group, this.life.group);
    this.world.onFrame = (dt) => this.frame(dt);
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(k, f as EventListener, o);
      this.stopAll.push(() => el.removeEventListener(k, f as EventListener, o));
    };
    ours(canvas);
    on(canvas, 'pointerdown', (e) => this.down(e));
    on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', (e) => this.cancel(e));
    on(canvas, 'pointerleave', () => { this.at.over = false; });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(canvas, 'wheel', (e) => this.wheel(e), { passive: false });
    this.stopAll.push(effect(() => this.sync()));
    this.stopAll.push(effect(() => { this.world.calm = calm.value; this.world.view.still = calm.value; }));
    this.stopAll.push(effect(() => { this.world.hour = hour.value; this.world.poke(); }));
    // The opening leaves room for its words; the tools need the whole stage.
    this.stopAll.push(effect(() => { if (!intro.value) this.room(); }));
    this.stopAll.push(step.subscribe(() => setTimeout(() => { if (!picked.peek()) this.unframe(); })));
    // The year is about the whole garden, so stop looking at the one bed or plant that was last in hand.
    // Somebody standing among the beds stays where they are.
    let last = step.peek();
    this.stopAll.push(step.subscribe((now) => {
      const came = now === 'year' && last !== 'year';
      last = now;
      if (came && !intro.peek()) setTimeout(() => { if (step.peek() === 'year' && !picked.peek() && this.world.view.want.pitch > 0.3) this.whole(); }, 160);
    }));
    // The sun panel lies across the top of a phone: slide the beds out from under it, unless the view was moved by hand.
    this.stopAll.push(sunMap.subscribe(() => setTimeout(() => { const v = this.world.view; if (v.size.w < 700 && JSON.stringify(v.want) === this.posed) this.see(v.want.pitch); })));
  }
  destroy(): void { this.stopAll.forEach((f) => f()); this.world.destroy(); }

  /** Keep the garden clear of the tools: down the left side on a wide screen, across the top of a phone. */
  room(): void {
    if (intro.peek()) return;
    const v = this.world.view;
    v.inset = v.size.w < 700 ? { left: 0, right: 0, top: 54, bottom: 0 } : { left: 84, right: 0, top: 30, bottom: 0 };
    v.apply();
    this.world.poke();
  }

  // ---- Showing ----
  private sync(): void {
    const s = site.value, d = day.value, h = held.value, sel = picked.value, sun = sunMap.value, hi = hint.value;
    const extra: Planted[] = [];
    let heldOne: Planted | null = null;
    if (h?.what === 'plant') {
      const bed = h.over ? s.beds.get(h.over) : null;
      heldOne = planted(h.planting, bed ?? YARD, doc.value);
      // A finger leaves no pointer behind: nothing to show until it touches the garden again.
      if (!this.hovering) heldOne = null;
      if (heldOne && !s.planted.has(h.planting.id)) extra.push(heldOne);
    }
    if (hi && !h) {
      const bed = s.beds.get(hi.bedId);
      const one = bed && planted(hi, bed, doc.value);
      if (one) { extra.push(one); this.world.flora.state.ghost = new Set([hi.id]); }
    } else this.world.flora.state.ghost = new Set();
    this.world.set(s, d, extra);
    this.world.setWeather(skyOn(s.garden.climate, d));

    // Chalk.
    const rings: Ring[] = [];
    const space = (p: Planted, color = CHALK.white, a = 0.8, full = true) => {
      const r = full ? p.crop.body.spreadIn / 2 : sizeOn(p.crop.body, p.life, d).r;
      const base = soilDepth(p.bed);
      if (p.at.length > 8) {
        for (const [x, y] of p.at) rings.push({ x, y, h: base, r: Math.min(r, p.spacing / 2), color, a: a * 0.7 });
      } else for (const [x, y] of p.at) rings.push({ x, y, h: base, r, color, a });
    };
    const quiet = this.world.flora.state;
    quiet.quiet = new Set();
    if (heldOne && h?.what === 'plant') {
      const v = h.verdict;
      const bad = h.over !== null && v !== null && !v.ok;
      space(heldOne, h.later ? CHALK.sun : bad ? CHALK.no : h.over ? CHALK.good : CHALK.white, h.over ? 1.28 : 0.9);
      if (h.over) for (const o of s.byBed.get(h.over) ?? []) if (o.planting.id !== h.planting.id) space(o, CHALK.white, 0.32);
      if (bad) {
        const who = new Set(v.blocks.flatMap((b) => b.who));
        if (who.size) quiet.quiet = new Set([...s.planted.keys()].filter((id) => !who.has(id) && id !== h.planting.id));
      }
    } else if (sel?.kind === 'plant') {
      const p = s.planted.get(sel.id);
      if (p) { space(p, CHALK.white, 1.12); quiet.quiet = this.inFront(s, p, d); }
    } else if (sel?.kind === 'spot') {
      const b = s.beds.get(sel.id);
      if (b) { const [x, y] = toGarden(b, sel.x, sel.y); rings.push({ x, y, h: soilDepth(b), r: 4.5, color: CHALK.sun, a: 1.5 }); }
    }
    // What just went in, for a moment: otherwise a pepper set down behind the tomatoes seems to have vanished.
    const just = this.just && this.just.until > performance.now() ? s.planted.get(this.just.id) : undefined;
    if (just && !heldOne && sel?.kind !== 'plant') { space(just, CHALK.good, 1.2); quiet.quiet = this.inFront(s, just, d); }
    // Things that are planned but not in the ground yet on this day, so nobody thinks they are lost.
    const labels: Label[] = [];
    const snow = skyOn(s.garden.climate, d).snow > 0.3;
    if (!intro.value && !snow) for (const p of s.planted.values()) {
      if (d >= p.life.in || !p.at.length) continue;
      const [x, y] = p.at[0]!, h = soilDepth(p.bed);
      // Holes a hand apart or wider can be seen; closer than that the label is enough.
      if (rings.length < 260) for (const [hx, hy] of p.at) rings.push({ x: hx, y: hy, h, r: p.spacing < 6 ? 0.55 : p.spacing < 14 ? 1.1 : 2, color: HOLE, a: 1.62 });
      labels.push({ x, y: y - Math.min(3, p.spacing / 2), h, color: DIP[p.crop.plant.category], seed: x * 1.7 + y * 3.1 });
    }
    this.marks.setLabels(labels);
    this.marks.invite(!garden.value.beds.length && h?.what !== 'plant' && !intro.value && !looking.value, () => this.world.art.picture('things/watering-can.webp'));
    if (step.value === 'plants' && !h) for (const t of sore.value) { const p = s.planted.get(t.planting); if (p && p.planting.id !== (sel?.kind === 'plant' ? sel.id : '')) space(p, CHALK.no, 0.95, false); }
    this.marks.setRings(rings);
    const thing = h?.what === 'bed' ? h.bed : h?.what === 'prop' ? h.prop : sel?.kind === 'bed' || sel?.kind === 'spot' ? s.beds.get(sel.id) ?? null : sel?.kind === 'prop' ? s.garden.props.find((p) => p.id === sel.id) ?? null : null;
    this.marks.outline(thing);

    // Friends and trouble, for the plant in hand or selected.
    const who = h?.what === 'plant' ? (h.over ? heldOne : null) : sel?.kind === 'plant' ? s.planted.get(sel.id) ?? null : null;
    this.life.show(s, d, linksOf(s), who, h?.what === 'plant' ? h.verdict : null);

    this.washes(sun, h);
    const open = sel && !h ? `${sel.kind}${sel.id}` : '';
    if (open !== this.shown) { this.shown = open; if (open) this.reveal(); }
    if (this.first) { this.first = false; this.see(0.72, true); }
    const edge = this.world.bounds(s.garden);
    this.world.view.limit = { x0: edge.x0 - 8, x1: edge.x1 + 8, z0: edge.z0 - 10, z1: edge.z1 + 8 };
    // Another garden was opened: show all of it.
    if (s.garden.id !== this.seen) { if (this.seen && !intro.value) setTimeout(() => this.whole()); this.seen = s.garden.id; }
    this.world.poke();
  }

  private eyed = 0;
  private eye = '';
  private just: { id: string; until: number } | null = null;
  private point(id: string): void {
    this.just = { id, until: performance.now() + 2400 };
    const p = site.value.planted.get(id);
    if (p && !calm.value) { this.world.puff.at(p.at.map(([x, y]) => [x * FT, soilDepth(p.bed) * FT, y * FT] as const), Math.min(0.3, Math.max(0.06, p.spacing * FT * 0.14))); this.world.poke(); }
    setTimeout(() => this.sync(), 2450);
  }
  /** The plants that stand between you and this one. */
  private inFront(s: Site, p: Planted, d: DayNum): Set<string> {
    const v = this.world.view, out = new Set<string>();
    const box = (o: Planted) => {
      const size = sizeOn(o.crop.body, o.life, d), y = soilDepth(o.bed) * FT, r = Math.max(size.r, 3) * FT;
      return o.at.map(([x, z]) => {
        const a = v.project(x * FT, y, z * FT), b = v.project(x * FT, y + size.h * FT, z * FT), c = v.project(x * FT + Math.cos(v.now.yaw) * r, y, z * FT - Math.sin(v.now.yaw) * r);
        const w = Math.hypot(c.x - a.x, c.y - a.y);
        return { x0: a.x - w, x1: a.x + w, y0: Math.min(b.y, a.y), y1: a.y, far: v.camera.position.distanceTo(new Vector3(x * FT, y, z * FT)) };
      });
    };
    const me = box(p);
    for (const o of s.planted.values()) {
      if (o.planting.id === p.planting.id || sizeOn(o.crop.body, o.life, d).h < 4) continue;
      if (box(o).some((a) => me.some((b) => a.far < b.far - 0.3 && a.x0 < b.x1 - 4 && a.x1 > b.x0 + 4 && a.y0 < b.y1 - 4 && a.y1 > b.y0 - 6))) out.add(o.planting.id);
    }
    return out;
  }

  private shown = '';
  private seen = '';
  /** What was just picked should not hide behind its own card. Moves as little as it can, and never back again. */
  private reveal(): void {
    // The phone's card changes the size of the garden first.
    if (this.world.view.size.w < 700) { setTimeout(() => this.bring(), 140); return; }
    this.bring();
  }
  /** Slide the picked thing out from under its card, and step back when it has grown too big to fit. */
  bring(): void {
    const v = this.world.view, { w, h } = v.size;
    const sel = picked.value, s = site.value;
    if (!sel || held.value) return;
    const phone = w < 700;
    const box = phone ? { x0: 12, x1: w - 12, y0: 60, y1: h - 12 } : { x0: 92, x1: w - Math.min(372, w * 0.45) - 20, y0: 20, y1: h - 20 };
    let at: { x: number; y: number; w: number; l: number; rot: number; h: number } | undefined;
    if (sel.kind === 'plant') {
      const p = s.planted.get(sel.id);
      if (p) { const [x, y] = toGarden(p.bed, p.planting.x, p.planting.y); const r = Math.max(14, p.crop.body.spreadIn / 2); at = { x, y, rot: 0, w: p.planting.w + r, l: p.planting.l + r, h: soilDepth(p.bed) + sizeOn(p.crop.body, p.life, day.value).h }; }
    } else if (sel.kind === 'spot') {
      const b = s.beds.get(sel.id);
      if (b) { const [x, y] = toGarden(b, sel.x, sel.y); at = { x, y, rot: 0, w: 30, l: 30, h: b.h }; }
    } else at = sel.kind === 'bed' ? s.beds.get(sel.id) : s.garden.props.find((p) => p.id === sel.id);
    if (!at) return;
    const a = (at.rot * Math.PI) / 180, one = at;
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([i, j]) => {
      const x = (i! * one.w) / 2, y = (j! * one.l) / 2;
      const gx = (one.x + x * Math.cos(a) - y * Math.sin(a)) * FT, gz = (one.y + x * Math.sin(a) + y * Math.cos(a)) * FT;
      return [[gx, 0, gz], [gx, (sel.kind === 'plant' ? one.h : Math.min(one.h, 48)) * FT, gz]] as [number, number, number][];
    });
    const seen = v.from({ ...v.want }, () => pts.map((p) => v.project(...p)));
    const wide = Math.max(...seen.map((q) => q.x)) - Math.min(...seen.map((q) => q.x)), high = Math.max(...seen.map((q) => q.y)) - Math.min(...seen.map((q) => q.y));
    const gap = phone ? 6 : 24;
    if ((sel.kind === 'bed' || sel.kind === 'plant') && (wide > box.x1 - box.x0 || high > box.y1 - box.y0)) { v.fit(pts, { x0: box.x0 + gap, x1: box.x1 - gap, y0: box.y0 + gap, y1: Math.max(box.y0 + 60, box.y1 - gap) }); this.world.poke(); }
    else if (v.show(pts, box)) this.world.poke();
  }

  /** Where the plant in hand would do well, or how many hours of sun the soil gets. */
  private washes(sun: boolean, h: Held | null): void {
    const s = site.value;
    if (h?.what === 'plant') {
      const key = `${h.planting.id}|${garden.value.id}`;
      if (this.mapKey !== key || (this.maps.size && this.maps.values().next().value!.site.garden !== this.mapBase())) {
        this.mapKey = key;
        this.maps.clear();
        const base = siteOf(this.mapBase());
        const c = crop(h.plantId)!;
        const per = Math.max(3, Math.min(6, c.body.spacingIn / 3.5));
        for (const b of base.beds.values()) {
          const patch = h.moving ? { w: h.planting.w, l: h.planting.l } : startPatch(c, b);
          this.maps.set(b.id, new FitMap(base, b, { ...h.planting, ...patch }, per));
        }
      }
      this.sunKey = '';
    } else {
      this.mapKey = '';
      this.maps.clear();
      const key = sun ? `${day.value}|${doc.value.beds.length}|${doc.value.plantings.length}|${draft.value ? 1 : 0}` : '';
      if (key && (key !== this.sunKey || draft.value)) this.sunWash();
      this.sunKey = key;
    }
    for (const b of s.beds.values()) this.wash.set(b.id, h?.what === 'plant' ? (h.over === b.id ? 1 : 0.85) : sun ? 0.86 : 0);
  }
  /** The garden without the thing being moved. */
  private mapBase(): Garden {
    const h = held.value;
    const g = garden.value;
    if (h?.what === 'plant' && h.moving) {
      if (this.without?.g !== g || this.without.id !== h.planting.id) this.without = { g, id: h.planting.id, out: { ...g, plantings: g.plantings.filter((p) => p.id !== h.planting.id) } };
      return this.without.out;
    }
    return g;
  }
  private without: { g: Garden; id: string; out: Garden } | null = null;

  private paint(bedId: string, nx: number, ny: number, color: (i: number) => [number, number, number, number]): void {
    const m = this.world.beds.get(bedId)?.soil.material;
    if (!m) return;
    (m.uniforms.uOverlay!.value as { dispose(): void } | null)?.dispose();
    m.uniforms.uOverlay!.value = washTexture(nx, ny, color);
  }
  private sunWash(): void {
    const s = site.value;
    const d = day.value;
    const rays = raysOn(s.garden, d), casters = castersOn(s, d);
    for (const b of s.beds.values()) {
      const nx = Math.max(2, Math.round(b.w / 4)), ny = Math.max(2, Math.round(b.l / 4));
      const z = soilDepth(b) + 1;
      this.paint(b.id, nx, ny, (i) => {
        const x = (((i % nx) + 0.5) / nx - 0.5) * b.w, y = ((Math.floor(i / nx) + 0.5) / ny - 0.5) * b.l;
        const [gx, gy] = toGarden(b, x, y);
        return sunColor(sunHoursAt(gx, gy, z, rays, casters));
      });
    }
  }

  private frame(dt: number): void {
    // Answer "where would it fit?" a few milliseconds at a time so the drag never stutters.
    if (this.maps.size) {
      const h = held.value;
      const list = [...this.maps.values()].sort((a, b) => Number(b.bed.id === (h?.what === 'plant' ? h.over : '')) - Number(a.bed.id === (h?.what === 'plant' ? h.over : '')));
      const m = list.find((x) => !x.done);
      if (m) {
        m.run(5);
        // The same family grew in this bed last year: allowed, but it has its own color and its own word in the key.
        const ok = h?.what === 'plant' && repeats(m.bed, h.planting) ? WASH.again : WASH.good;
        this.paint(m.bed.id, m.nx, m.ny, (i) => { const c = m.cells[i]!; return c < 0 ? [0.3, 0.3, 0.3, 0] : m.later[i] && !(h?.what === 'plant' && h.moving) ? WASH.later : c === 0 ? WASH.no : [ok[0], ok[1], ok[2], 0.18 + 0.3 * c]; });
        this.world.poke();
      }
    }
    for (const [id, want] of this.wash) {
      const u = this.world.beds.get(id)?.soil.material.uniforms;
      if (!u) { this.wash.delete(id); continue; }
      const have = u.uOverlayOn!.value as number;
      const to = u.uOverlay!.value ? want : 0;
      if (Math.abs(have - to) > 0.005) { u.uOverlayOn!.value = have + (to - have) * Math.min(1, dt * 9); this.world.poke(); } else u.uOverlayOn!.value = to;
    }
    // What is in the way changes as you walk round it.
    const who = picked.value?.kind === 'plant' ? picked.value.id : this.just && this.just.until > performance.now() ? this.just.id : null;
    if (who && !held.value && (this.eyed += dt) > 0.15) {
      this.eyed = 0;
      const v = this.world.view.now, key = `${v.x.toFixed(1)},${v.z.toFixed(1)},${v.dist.toFixed(1)},${v.yaw.toFixed(2)},${v.pitch.toFixed(2)}`;
      const p = site.value.planted.get(who);
      if (p && key !== this.eye) { this.eye = key; this.world.flora.state.quiet = this.inFront(site.value, p, day.value); this.world.poke(); }
    }
    dragging.value = this.mode === 'move' || (this.mode === 'carry' && this.moved);
    if (this.life.step(dt)) this.world.poke(1);
    for (const f of this.follow) f();
  }

  // ---- Finding things ----
  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  /** The bed whose soil is under a screen point, and where on it. */
  soilAt(x: number, y: number): { bed: Bed; x: number; y: number } | null {
    const v = this.world.view;
    let best: { bed: Bed; x: number; y: number } | null = null, near = Infinity;
    for (const b of site.value.beds.values()) {
      const p = v.hit(x, y, soilDepth(b) * FT);
      if (!p) continue;
      const [lx, ly] = toBed(b, p.x / FT, p.z / FT);
      const dd = p.distanceTo(v.camera.position);
      if (dd < near && inside(soilOutline(b), lx, ly)) { best = { bed: b, x: lx, y: ly }; near = dd; }
    }
    return best;
  }
  groundAt(x: number, y: number, up = 0): { x: number; y: number } | null {
    const p = this.world.view.hit(x, y, up * FT);
    return p ? { x: p.x / FT, y: p.z / FT } : null;
  }
  pickAt(x: number, y: number): Pick | null {
    const v = this.world.view;
    const s = site.value;
    let best: Pick | null = null, score = Infinity;
    for (const p of s.planted.values()) {
      const size = sizeOn(p.crop.body, p.life, day.value);
      if (size.h <= 0) continue;
      const base = soilDepth(p.bed) * FT;
      for (const [gx, gy] of p.at) {
        const a = v.project(gx * FT, base, gy * FT), b = v.project(gx * FT, base + size.h * FT, gy * FT);
        const c = v.project(gx * FT + Math.cos(v.now.yaw) * Math.max(size.r, 2) * FT, base, gy * FT - Math.sin(v.now.yaw) * Math.max(size.r, 2) * FT);
        const r = Math.max(13, Math.hypot(c.x - a.x, c.y - a.y));
        const top = Math.min(b.y, a.y - 14);
        const dy = y > a.y ? (y - a.y) / (r * 0.5) : y < top ? (top - y) / (r * 0.4) : 0;
        const q = Math.hypot((x - a.x) / r, dy);
        // Prefer the plant nearer to you when two overlap.
        // and the one whose middle you hit rather than one whose edge you brushed.
        const k = q + (0.35 * Math.abs(y - (a.y + top) / 2)) / Math.max(24, a.y - top) - a.y * 0.0004;
        if (q < 1 && k < score) { score = k; best = { kind: 'plant', id: p.planting.id }; }
      }
    }
    if (best) return best;
    const soil = this.soilAt(x, y);
    if (soil) return { kind: 'spot', id: soil.bed.id, x: Math.round(soil.x), y: Math.round(soil.y) };
    // The walls of beds and everything else in the yard: whichever box the line of sight meets first.
    const ray = v.ray(x, y);
    let far = Infinity, hit: Pick | null = null;
    const look = (t: Bed | Prop, slack: number) => {
      const r = (t.rot * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r);
      const ox = ray.origin.x / FT - t.x, oz = ray.origin.z / FT - t.y;
      const o = [ox * c + oz * n, ray.origin.y / FT, -ox * n + oz * c], d = [ray.direction.x * c + ray.direction.z * n, ray.direction.y, -ray.direction.x * n + ray.direction.z * c];
      // A tree is mostly air: take the trunk and the heart of its crown.
      const k = t.kind === 'prop' && t.what === 'tree' ? 0.55 : 1;
      const half = [(t.w * k) / 2 + slack, 0, (t.l * k) / 2 + slack];
      let near = 0, end = Infinity;
      for (let i = 0; i < 3; i++) {
        const lo = i === 1 ? -1 : -half[i]!, hi = i === 1 ? Math.max(3, t.h) + slack : half[i]!;
        if (Math.abs(d[i]!) < 1e-9) { if (o[i]! < lo || o[i]! > hi) return; continue; }
        const p = (lo - o[i]!) / d[i]!, q = (hi - o[i]!) / d[i]!;
        near = Math.max(near, Math.min(p, q)); end = Math.min(end, Math.max(p, q));
      }
      if (near < end && near < far) { far = near; hit = { kind: t.kind, id: t.id }; }
    };
    // Small things get a little extra, for fingers.
    for (const b of s.beds.values()) look(b, Math.max(b.w, b.l) < 34 ? 3 : 1);
    // A crown hangs over half the yard, so a tree is only what you meant when nothing else is under the finger.
    for (const o of s.garden.props) if (o.what !== 'tree') look(o, Math.min(o.w, o.l) < 8 ? 3 : 0);
    if (!hit) for (const o of s.garden.props) if (o.what === 'tree') look(o, 0);
    return hit;
  }
  /** What a press means: while arranging beds, a plant or its soil stands for the bed it is in. */
  private aimAt(x: number, y: number): Pick | null {
    const t = this.pickAt(x, y);
    if (!t || step.value !== 'beds' || t.kind === 'bed' || t.kind === 'prop') return t;
    const id = t.kind === 'plant' ? site.value.planted.get(t.id)?.bed.id : t.id;
    return id ? { kind: 'bed', id } : null;
  }
  /** Whether dragging this moves it. Otherwise the drag moves the view. */
  private movable(t: Pick, touch: boolean): boolean {
    const sel = picked.value;
    if (sel && sel.id === t.id && sel.kind === t.kind) return t.kind !== 'spot';
    if (t.kind === 'spot') return false;
    if (t.kind === 'plant') return !touch;
    const one = t.kind === 'bed' ? site.value.beds.get(t.id) : garden.value.props.find((p) => p.id === t.id);
    if (!one || step.value !== 'beds') return false;
    if (!touch) return true;
    // A finger has to move the view as well, so something that fills the screen needs picking first.
    const v = this.world.view, r = Math.hypot(one.w, one.l) / 2, c = Math.cos(v.now.yaw), n = Math.sin(v.now.yaw);
    const a = v.project((one.x - r * c) * FT, 0, (one.y + r * n) * FT), b = v.project((one.x + r * c) * FT, 0, (one.y - r * n) * FT);
    return Math.hypot(b.x - a.x, b.y - a.y) < v.size.w * 0.72;
  }

  // ---- Holding ----
  private press: { make: () => Held; e: PointerEvent; el: HTMLElement; timer: number; off: () => void } | null = null;
  /**
   * A press on a shelf. With a mouse, pull it out. With a finger, up and down scrolls the shelf: a pull
   * sideways or a short hold picks the thing up, and a tap takes it in hand.
   */
  pick(make: () => Held, e: PointerEvent, inHand = false): void {
    if (e.button !== 0) return;
    this.letGo();
    const el = e.currentTarget as HTMLElement;
    const touch = e.pointerType !== 'mouse';
    if (!touch) e.preventDefault();
    // Once it is in hand the page must not scroll under it. The listener sits on the pressed thing
    // itself, which keeps getting touches even after the shelf redraws without it.
    const still = (t: TouchEvent) => { if (this.mode === 'carry') t.preventDefault(); };
    const src = e.target as HTMLElement;
    src.addEventListener('touchmove', still, { passive: false });
    const moved = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId || !this.press) return;
      const dx = m.clientX - e.clientX, dy = m.clientY - e.clientY;
      if (touch ? Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3 : Math.hypot(dx, dy) > 5) this.pull();
      else if (touch && Math.abs(dy) > 12) this.letGo();
    };
    const up = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId || !this.press) return;
      const h = this.press.make;
      this.letGo();
      // A second tap on what is already in hand puts it back.
      if (m.type === 'pointerup') { if (touch) oneTap(); if (inHand) this.drop(); else this.take(h()); }
    };
    addEventListener('pointermove', moved, true);
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
    this.press = {
      make, e, el, timer: touch ? window.setTimeout(() => this.pull(), 280) : 0,
      off: () => { removeEventListener('pointermove', moved, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); setTimeout(() => src.removeEventListener('touchmove', still), 20000); },
    };
  }
  private pull(): void {
    const p = this.press;
    if (!p) return;
    this.letGo();
    if (p.el.hasPointerCapture?.(p.e.pointerId)) p.el.releasePointerCapture(p.e.pointerId);
    this.take(p.make(), p.e);
  }
  private letGo(): void {
    if (!this.press) return;
    clearTimeout(this.press.timer);
    this.press.off();
    this.press = null;
  }
  /** Take something off the shelf. With an event, the same press can drag it straight out. */
  take(h: Held, e?: PointerEvent): void {
    picked.value = null;
    hint.value = null;
    this.hovering = false;
    held.value = h;
    // Dragging out the first bed, you are aiming at the chalk, so the view keeps still until it is down.
    if (!garden.value.beds.length && !e) this.whole();
    if (h.what === 'plant') {
      // Show the garden on the day this plant is at its biggest, so its real size is what you place.
      const one = planted(h.planting, YARD, garden.value);
      if (one) {
        const big = one.life.in + Math.min(one.crop.body.daysToFullSize, one.life.perennial ? 60 : 999);
        const end = one.life.out ?? big + 30;
        const best = Math.min(Math.max(big, one.life.pick?.start ?? big), end - 4);
        const size = sizeOn(one.crop.body, one.life, day.value);
        if (one.life.perennial) { if (size.g < 0.7) showDay(dayFromParts(garden.value.year, 7, 10)); } else if (size.g < 0.85) showDay(best);
      }
    }
    if (e) {
      this.mode = 'carry';
      this.moved = false;
      this.fingers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch: e.pointerType !== 'mouse' });
    }
  }
  drop(): void {
    held.value = null;
    if (!garden.value.beds.length && !intro.value) this.whole();
    draft.value = null;
    this.marks.guide(null, []);
  }

  /** Move the held thing under a screen point. */
  private hover(x: number, y: number): void {
    const h = held.value;
    if (!h) return;
    this.say = { x, y };
    this.hovering = true;
    if (h.what === 'plant') {
      const under = this.soilAt(x - this.grab.dx, y - this.grab.dy);
      if (!under) {
        const p = this.groundAt(x - this.grab.dx, y - this.grab.dy);
        if (!p) return;
        this.marks.guide(null, []);
        held.value = { ...h, over: null, verdict: null, planting: { ...h.planting, x: p.x, y: p.y } };
        return;
      }
      const c = crop(h.plantId)!;
      const patch = h.moving && under.bed.id === h.planting.bedId ? { w: h.planting.w, l: h.planting.l } : startPatch(c, under.bed);
      const spot = this.snap(h.planting, under.bed, under.x, under.y, patch);
      const q: Planting = { ...h.planting, ...patch, bedId: under.bed.id, x: spot.x, y: spot.y };
      if (h.over === under.bed.id && h.planting.x === q.x && h.planting.y === q.y && h.verdict) return;
      const base = siteOf(this.mapBase()), verdict = judge(base, q);
      held.value = { ...h, over: under.bed.id, planting: q, verdict, later: verdict.ok || h.moving ? null : followOn(base, q, verdict) };
      return;
    }
    const p = this.groundAt(x, y);
    if (!p) return;
    const t = h.what === 'bed' ? h.bed : h.prop;
    const at = this.snapThing(t, p.x - (h.moving ? this.grab.dx : 0), p.y - (h.moving ? this.grab.dy : 0));
    if (t.x === at.x && t.y === at.y && draft.value) return;
    if (h.what === 'bed') {
      const b = { ...h.bed, ...at };
      held.value = { ...h, bed: b };
      draft.value = withBed(garden.value, b);
    } else {
      const b = { ...h.prop, ...at };
      held.value = { ...h, prop: b };
      draft.value = withProp(garden.value, b);
    }
  }
  /** Whole inches, and into line with a neighbor when it is nearly there. */
  private snap(p: Planting, bed: Bed, x: number, y: number, patch: { w: number; l: number }): { x: number; y: number } {
    const lines: { axis: 'x' | 'y'; at: number }[] = [];
    const mates = (site.value.byBed.get(bed.id) ?? []).filter((o) => o.planting.id !== p.id);
    const near = (v: number, list: number[]) => list.filter((q) => Math.abs(q - v) <= 2).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
    const ax = near(x, [0, ...mates.map((m) => m.planting.x)]), ay = near(y, [0, ...mates.map((m) => m.planting.y)]);
    const [sx, sy] = standAt(bed, { ...patch, plantId: p.plantId, ...(p.spacing ? { spacing: p.spacing } : {}) }, ax ?? x, ay ?? y);
    if (ay !== undefined && sy === Math.round(ay)) lines.push({ axis: 'y', at: sy });
    if (ax !== undefined && sx === Math.round(ax)) lines.push({ axis: 'x', at: sx });
    this.marks.guide(bed, lines);
    return { x: sx, y: sy };
  }
  /** The nearest bed to this one and the width of the path between them, in inches. */
  gap(t: Bed): { name: string; inches: number } | null {
    const half = (o: Bed) => { const r = (o.rot * Math.PI) / 180, c = Math.abs(Math.cos(r)), n = Math.abs(Math.sin(r)); return [(o.w * c + o.l * n) / 2, (o.w * n + o.l * c) / 2] as const; };
    const [aw, al] = half(t);
    let best: { name: string; inches: number } | null = null;
    for (const o of garden.value.beds) {
      if (o.id === t.id) continue;
      const [bw, bl] = half(o), d = Math.hypot(Math.max(0, Math.abs(o.x - t.x) - aw - bw), Math.max(0, Math.abs(o.y - t.y) - al - bl));
      if (d < 120 && (!best || d < best.inches)) best = { name: o.name, inches: d };
    }
    return best;
  }
  /** Beds line up with each other's edges and keep even paths. */
  private snapThing(t: Bed | Prop, x: number, y: number): { x: number; y: number } {
    const half = (o: Bed | Prop) => (Math.round(o.rot / 90) % 2 ? { w: o.l / 2, l: o.w / 2 } : { w: o.w / 2, l: o.l / 2 });
    const a = half(t);
    let sx = Math.round(x), sy = Math.round(y);
    const pull = 3.2;
    let bx = pull, by = pull;
    // The first one drops into the chalk.
    if (!garden.value.beds.length && Math.abs(x) < 14 && Math.abs(y) < 14) return { x: 0, y: 0 };
    for (const o of [...garden.value.beds, ...garden.value.props]) {
      if (o.id === t.id) continue;
      const b = half(o);
      if (Math.abs(o.x - x) > 260 || Math.abs(o.y - y) > 260) continue;
      for (const c of [o.x, o.x - b.w + a.w, o.x + b.w - a.w, o.x + b.w + 24 + a.w, o.x - b.w - 24 - a.w, o.x + b.w + 36 + a.w, o.x - b.w - 36 - a.w]) if (Math.abs(c - x) < bx) { bx = Math.abs(c - x); sx = Math.round(c); }
      for (const c of [o.y, o.y - b.l + a.l, o.y + b.l - a.l, o.y + b.l + 24 + a.l, o.y - b.l - 24 - a.l, o.y + b.l + 36 + a.l, o.y - b.l - 36 - a.l]) if (Math.abs(c - y) < by) { by = Math.abs(c - y); sy = Math.round(c); }
    }
    return { x: sx, y: sy };
  }

  /** Put the held thing down. Returns true when it stayed in the garden. */
  place(force = false): boolean {
    const h = held.value;
    if (!h) return false;
    this.marks.guide(null, []);
    if (h.what === 'bed') {
      if (!garden.value.beds.length) setTimeout(() => this.whole());
      change(h.moving ? `moving ${h.bed.name}` : `adding ${h.bed.name}`, withBed(garden.value, h.bed));
      held.value = null;
      picked.value = { kind: 'bed', id: h.bed.id };
      return true;
    }
    if (h.what === 'prop') {
      change(h.moving ? `moving the ${h.prop.name.toLowerCase()}` : `adding the ${h.prop.name.toLowerCase()}`, withProp(garden.value, h.prop));
      held.value = null;
      picked.value = { kind: 'prop', id: h.prop.id };
      return true;
    }
    if (!h.over || !h.verdict) return false;
    return this.plant(h.planting, h.verdict, h.moving, force, h.later ?? null);
  }

  /** Set the held bed or thing on open grass beside what is already there, for anyone who would rather not aim. */
  setDown(): void {
    const h = held.value;
    if (!h || h.what === 'plant') return;
    const t = h.what === 'bed' ? h.bed : h.prop;
    const g = garden.value;
    const all = [...g.beds, ...g.props];
    const half = (o: Bed | Prop) => (Math.round(o.rot / 90) % 2 ? [o.l / 2, o.w / 2] : [o.w / 2, o.l / 2]) as [number, number];
    const [aw, al] = half(t);
    const free = (x: number, y: number) => all.every((o) => { const [bw, bl] = half(o); return Math.abs(o.x - x) >= aw + bw + 23 || Math.abs(o.y - y) >= al + bl + 23; });
    const from = g.beds.at(-1) ?? { x: 0, y: 0, rot: 0, w: 0, l: 0 } as Bed;
    const [fw, fl] = g.beds.length ? half(from) : [-aw - 30, 0];
    const spots: [number, number][] = [[from.x + fw + 30 + aw, from.y + fl - al], [from.x - fw - 30 - aw, from.y + fl - al], [from.x, from.y + fl + 30 + al], [from.x, from.y - fl - 30 - al]];
    for (let r = 48; r < 900; r += 24) for (let i = 0; i < 16; i++) spots.push([from.x + r * Math.cos((i / 8) * Math.PI), from.y + r * Math.sin((i / 8) * Math.PI)]);
    const [x, y] = (g.beds.length ? spots.find(([a, b]) => free(a, b)) : free(0, 0) ? [0, 0] : spots.find(([a, b]) => free(a, b))) ?? [0, 0];
    const at = { x: Math.round(x!), y: Math.round(y!) };
    held.value = h.what === 'bed' ? { ...h, bed: { ...h.bed, ...at } } : { ...h, prop: { ...h.prop, ...at } };
    this.place();
    this.whole();
  }

  /** Put a planting in the ground if it will do well there; otherwise hop to the nearest place it will. */
  plant(p: Planting, verdict: Verdict, moving: boolean, force = false, later: Follow | null = null): boolean {
    const c = crop(p.plantId)!;
    const name = c.plant.name.toLowerCase();
    const label = moving ? `moving the ${name}` : `planting the ${name}`;
    const put = (q: Planting) => {
      const clean = { ...q };
      if (!force) delete clean.forced;
      change(label, withPlanting(garden.value, clean));
    };
    // Its card opens next and says the same things, so only speak when there is no card.
    const aloud = held.value !== null && !moving;
    const many = planted(p, site.value.beds.get(p.bedId) ?? YARD, garden.value)?.at.length ?? 1;
    const count = many > 1 ? `${many} ${plural(c.plant.name)} planted. ` : '';
    const again = () => { this.hovering = false; if (held.value) { const t = held.value; if (t.what === 'plant' && !moving) held.value = { ...t, planting: { ...t.planting, id: nextId() }, verdict: null, over: null }; else held.value = null; } };
    if (verdict.ok || force) {
      put(force ? { ...p, forced: true } : p);
      again();
      this.point(p.id);
      const nice = verdict.goods.find((g) => g.code === 'friend') ?? verdict.goods[0];
      const care = verdict.cautions[0];
      if (!aloud || !verdict.ok) { /* the card says it */ }
      else if (care) say(count + care.text, 'plain');
      else if (nice || count) say((count + (nice?.text ?? '')).trim(), 'good');
      if (moving) picked.value = { kind: 'plant', id: p.id };
      return true;
    }
    const dark = verdict.blocks[0]?.code === 'crowd' ? verdict.blocks.find((b) => b.code === 'shaded')?.short : undefined;
    const why = `${verdict.blocks[0]?.text ?? 'It will not do well there.'}${dark ? ` It also ${dark[0]!.toLowerCase()}${dark.slice(1)}` : ''}`;
    const base = siteOf(this.mapBase());
    const there = moving ? [] : inTheWay(base, p), shown = day.value;
    // Pointing at soil that is bare on the day you are looking at means then, not in spring.
    const gone = there.filter((o) => o.life.out! <= shown);
    if (!later && gone.length) later = afterThese(base, p, gone);
    // Brushing the edge of a patch means beside it, not after it.
    const clear = later && !gone.length && !there.some((o) => Math.abs(o.planting.x - p.x) < o.planting.w / 2 && Math.abs(o.planting.y - p.y) < o.planting.l / 2);
    if (clear && nearestGood(base, p, 60, 14)) later = null;
    if (later) {
      // The soil is only busy for now: plant it to follow what is there.
      const q = later.planting, one = planted(q, base.beds.get(q.bedId) ?? YARD, garden.value)!;
      put(q);
      again();
      this.point(q.id);
      const first = plural(later.after.crop.plant.name), pick = one.phases?.harvest;
      const sow = one.phases?.indoor ? `Start the seed inside on ${dayWords(one.phases.indoor.start)}, plant it out on ${dayWords(one.life.in)}` : `${q.method === 'direct' ? 'Sow it' : 'Plant it'} on ${dayWords(one.life.in)}`;
      say(`The ${first} come out around ${dayWords(later.free)}, so this goes in after them. ${sow}${pick ? `, and pick from ${dayWords(pick.start)}` : ''}.`, 'good', [
        { label: 'Undo', run: undo },
        { label: 'Find it a place for now', run: () => {
          undo();
          const now = nearestGood(siteOf(garden.value), p, 4000);
          if (!now) { say(`There is no room for it before the ${first} come out.`, 'no'); return; }
          change(label, withPlanting(garden.value, now.planting));
          picked.value = { kind: 'plant', id: now.planting.id };
        } },
      ]);
      showDay(Math.max(one.life.in + 30, pick?.start ?? 0), 1400);
      return true;
    }
    const near = nearestGood(base, p, 90);
    const was = garden.value;
    // One undo should take the plant away again, so the first try is taken back before this one is made.
    const anyway = { label: 'Plant it where I pointed', run: () => { if (garden.value !== was) undo(); change(`planting the ${name} anyway`, withPlanting(garden.value, { ...p, forced: true })); } };
    // It may also be a fine place once what is there has been picked.
    const then = there.length ? afterThese(base, p, there) : null;
    const wait = then && { label: `Plant it after the ${plural(then.after.crop.plant.name)}`, run: () => {
      if (garden.value !== was) undo();
      this.plant(p, verdict, false, false, then);
    } };
    const ways = wait ? [wait, anyway] : anyway;
    if (near) {
      put(near.planting);
      again();
      this.point(near.planting.id);
      const same = near.planting.bedId === p.bedId;
      const where = same ? `I moved it ${Math.max(1, Math.round(near.moved))} inches to where it will do well.` : `I put it in ${base.beds.get(near.planting.bedId)?.name ?? 'another bed'} instead.`;
      const but = poor(near.verdict);
      say(`${why} ${where}${but ? ` ${but.text}` : ''}`, 'no', ways);
      if (moving) picked.value = { kind: 'plant', id: p.id };
      return true;
    }
    // Too late in the year is too late everywhere.
    say(verdict.blocks[0]?.code === 'late' ? why : `${why} There is no better place for it yet.`, 'no', ways);
    if (moving) this.drop();
    return false;
  }

  /** Arrow keys: move what is picked by the inch. Plants still may not go where they would do badly. */
  nudge(dx: number, dy: number): void {
    const s = picked.value, g = garden.value;
    if (!s || held.value) return;
    // Arrows follow the screen, whichever way the garden is turned.
    const q = Math.round(this.world.view.want.yaw / (Math.PI / 2)) * (Math.PI / 2);
    const gx = Math.round(dx * Math.cos(q) + dy * Math.sin(q)), gy = Math.round(-dx * Math.sin(q) + dy * Math.cos(q));
    if (s.kind === 'bed') { const b = g.beds.find((x) => x.id === s.id); if (b) change(`moving ${b.name}`, withBed(g, { ...b, x: b.x + gx, y: b.y + gy })); return; }
    if (s.kind === 'prop') { const b = g.props.find((x) => x.id === s.id); if (b) change(`moving the ${b.name.toLowerCase()}`, withProp(g, { ...b, x: b.x + gx, y: b.y + gy })); return; }
    const one = s.kind === 'plant' ? site.value.planted.get(s.id) : undefined;
    if (!one) return;
    const a = (one.bed.rot * Math.PI) / 180;
    const p: Planting = { ...one.planting, x: one.planting.x + Math.round(gx * Math.cos(a) + gy * Math.sin(a)), y: one.planting.y + Math.round(-gx * Math.sin(a) + gy * Math.cos(a)) };
    const v = judge(siteOf({ ...g, plantings: g.plantings.filter((x) => x.id !== p.id) }), p);
    if (v.ok || p.forced) change(`moving the ${one.crop.plant.name.toLowerCase()}`, withPlanting(g, p));
    else say(v.blocks[0]?.text ?? 'It will not do well there.', 'no');
  }

  /** A quarter turn, or a nudge of a few degrees, for whatever is in hand or picked. */
  turn(by: number): void {
    const to = (r: number) => (((by % 90 ? Math.round(r / by) * by : Math.round(r / 90) * 90) + by) % 360 + 360) % 360;
    const h = held.value, s = picked.value, g = garden.value;
    if (h?.what === 'bed') { const bed = { ...h.bed, rot: to(h.bed.rot) }; held.value = { ...h, bed }; if (draft.value) draft.value = withBed(g, bed); return; }
    if (h?.what === 'prop') { const prop = { ...h.prop, rot: to(h.prop.rot) }; held.value = { ...h, prop }; if (draft.value) draft.value = withProp(g, prop); return; }
    if (h) return;
    const b = s?.kind === 'bed' ? g.beds.find((x) => x.id === s.id) : undefined;
    if (b) { change(`turning ${b.name}`, withBed(g, { ...b, rot: to(b.rot) }), `turn:${b.id}`); return; }
    const o = s?.kind === 'prop' ? g.props.find((x) => x.id === s.id) : undefined;
    if (o) change(`turning the ${o.name.toLowerCase()}`, withProp(g, { ...o, rot: to(o.rot) }), `turn:${o.id}`);
  }

  // ---- Fingers ----
  private down(e: PointerEvent): void {
    const p = this.local(e);
    (document.activeElement as HTMLElement | null)?.blur?.();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    this.fingers.set(e.pointerId, { id: e.pointerId, x: p.x, y: p.y, x0: p.x, y0: p.y, touch: e.pointerType !== 'mouse' });
    this.at = { ...p, over: true };
    this.moved = false;
    if (this.fingers.size === 2) {
      if (this.mode === 'move') this.drop();
      this.mode = 'pinch';
      return;
    }
    if (e.button === 2 || e.button === 1 || e.altKey) { this.mode = 'orbit'; return; }
    this.mode = 'maybe';
    if (held.value) { this.grab = { dx: 0, dy: 0 }; if (e.pointerType === 'mouse') this.hover(p.x, p.y); this.target = null; return; }
    this.target = looking.value ? null : this.aimAt(p.x, p.y);
  }
  private move(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    const p = this.local(e);
    if (!f) {
      // A mouse with something in hand: it follows without a button down.
      if (e.pointerType === 'mouse' && held.value && e.target === this.canvas) { this.at = { ...p, over: true }; this.grab = { dx: 0, dy: 0 }; this.hover(p.x, p.y); }
      else if (e.target === this.canvas && e.pointerType === 'mouse' && !looking.value) { const t = this.aimAt(p.x, p.y); this.canvas.style.cursor = !t ? 'grab' : this.movable(t, false) ? 'move' : 'pointer'; }
      return;
    }
    const was = { x: f.x, y: f.y };
    if (this.mode === 'carry') {
      if (Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > 7) this.moved = true;
      if (!this.moved) return;
      const r = this.canvas.getBoundingClientRect();
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const over = el === this.canvas || (el !== null && this.canvas.parentElement!.contains(el) && e.clientX > r.left && !el.closest('[data-panel]'));
      this.at = { ...p, over };
      // Under a fingertip you cannot see the plant, so hold it a little above.
      this.grab = { dx: 0, dy: f.touch ? 46 : 0 };
      if (over) this.hover(p.x, p.y);
      else this.say = { x: p.x, y: p.y };
      return;
    }
    f.x = p.x; f.y = p.y;
    if (this.mode === 'pinch' && this.fingers.size === 2) {
      const [a, b] = [...this.fingers.values()] as [Finger, Finger];
      const other = a.id === f.id ? b : a;
      const before = Math.hypot(was.x - other.x, was.y - other.y), now = dist(a, b);
      const mid = { x: (f.x + other.x) / 2, y: (f.y + other.y) / 2 }, old = { x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 };
      const v = this.world.view;
      if (before > 10 && now > 10) v.zoomAt(before / now, mid.x, mid.y);
      const turn = Math.atan2(f.y - other.y, f.x - other.x) - Math.atan2(was.y - other.y, was.x - other.x);
      v.want.yaw += Math.atan2(Math.sin(turn), Math.cos(turn));
      v.pan(old.x, old.y, mid.x, mid.y);
      this.world.poke();
      return;
    }
    const far = Math.hypot(p.x - f.x0, p.y - f.y0);
    if (this.mode === 'maybe' && far > (f.touch ? 9 : 4)) {
      this.moved = true;
      const t = this.target;
      const mine = t !== null && this.movable(t, f.touch);
      if (this.canSow(f)) this.mode = 'sow';
      else if (held.value && !f.touch) this.mode = 'pan';
      else if (mine && t && !held.value) { this.lift(t, f); this.mode = 'move'; } else this.mode = 'pan';
    }
    if (this.mode === 'pan') { this.world.view.pan(was.x, was.y, p.x, p.y); this.world.poke(); this.canvas.style.cursor = 'grabbing'; }
    else if (this.mode === 'orbit') { this.world.view.orbit(p.x - was.x, p.y - was.y); this.world.poke(); }
    else if (this.mode === 'move') this.hover(p.x, p.y);
    else if (this.mode === 'sow') this.sow(f, p.x, p.y);
  }
  /** Small crops go in by the row: with one in hand, press the soil and draw the row you want. */
  private canSow(f: Finger): boolean {
    const h = held.value;
    return h?.what === 'plant' && !h.moving && crop(h.plantId)!.body.spacingIn < 10 && this.soilAt(f.x0, f.y0) !== null;
  }
  private sow(f: Finger, x: number, y: number): void {
    const h = held.value, a = this.soilAt(f.x0, f.y0);
    if (h?.what !== 'plant' || !a) return;
    const bed = a.bed, g = this.groundAt(x, y, soilDepth(bed));
    if (!g) return;
    const [bx, by] = toBed(bed, g.x, g.y), sp = h.planting.spacing ?? crop(h.plantId)!.body.spacingIn;
    const keep = (v: number, size: number) => Math.max(-size / 2, Math.min(size / 2, v));
    // Whole plants, from the one you pressed on to the one you let go on.
    const run = (from: number, to: number, size: number) => {
      const n = Math.min(Math.floor((Math.abs(keep(to, size) - from) + sp * 0.5) / sp) + 1, Math.floor(size / sp + 0.01) || 1), way = to < from ? -1 : 1, long = Math.round(n * sp);
      return { at: Math.round(Math.max(-size / 2 + long / 2, Math.min(size / 2 - long / 2, from + (way * (n - 1) * sp) / 2))), long };
    };
    const w = run(keep(a.x, bed.w), bx, bed.w), l = run(keep(a.y, bed.l), by, bed.l);
    const q: Planting = { ...h.planting, bedId: bed.id, x: w.at, y: l.at, w: w.long, l: l.long };
    this.say = { x, y };
    this.hovering = true;
    if (h.over === bed.id && h.verdict && h.planting.x === q.x && h.planting.y === q.y && h.planting.w === q.w && h.planting.l === q.l) return;
    const base = siteOf(this.mapBase()), verdict = judge(base, q);
    held.value = { ...h, over: bed.id, planting: q, verdict, later: verdict.ok ? null : followOn(base, q, verdict) };
  }
  /** Pick a thing up where it stands. */
  private lift(t: Pick, f: Finger): void {
    const s = site.value;
    const v = this.world.view;
    if (t.kind === 'plant') {
      const one = s.planted.get(t.id);
      if (!one) return;
      const [gx, gy] = toGarden(one.bed, one.planting.x, one.planting.y);
      const foot = v.project(gx * FT, soilDepth(one.bed) * FT, gy * FT);
      this.grab = { dx: f.x0 - foot.x, dy: f.y0 - foot.y };
      this.hovering = true;
      held.value = { what: 'plant', plantId: one.crop.id, planting: one.planting, over: one.bed.id, verdict: null, moving: true };
      return;
    }
    const g = this.groundAt(f.x0, f.y0);
    if (!g) return;
    if (t.kind === 'bed') {
      const b = s.beds.get(t.id)!;
      this.grab = { dx: g.x - b.x, dy: g.y - b.y };
      held.value = { what: 'bed', preset: b.preset, size: -1, bed: b, moving: true };
    } else if (t.kind === 'prop') {
      const b = s.garden.props.find((p) => p.id === t.id)!;
      this.grab = { dx: g.x - b.x, dy: g.y - b.y };
      held.value = { what: 'prop', prop: b, moving: true };
    }
  }
  private up(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.touch) oneTap();
    const mode = this.mode;
    if (this.fingers.size === 0) this.mode = null;
    this.canvas.style.cursor = '';
    const p = this.local(e);
    if (mode === 'carry') {
      // Let go over the garden: plant it. Let go on the shelf without moving: keep it in hand.
      if (this.moved && this.at.over) {
        const ok = this.place();
        if (ok && held.value?.what === 'plant') held.value = null;
        if (!ok && held.value?.what === 'plant' && held.value.over) this.drop();
        else if (!ok && held.value) { say(held.value.what === 'plant' ? 'Drop it inside a bed or a pot.' : 'Drop it on the grass.', 'plain'); this.drop(); }
      } else if (this.moved) this.drop();
      return;
    }
    if (mode === 'move') {
      const h = held.value;
      if (h?.what === 'plant' && !h.over) { this.drop(); say('Plants stay in beds and pots. Use Remove to take it out.', 'plain'); return; }
      this.place();
      if (held.value) this.drop();
      return;
    }
    if (mode === 'sow') { this.place(); return; }
    if (mode === 'maybe' && !this.moved) {
      if (held.value) {
        this.grab = { dx: 0, dy: 0 };
        this.hover(p.x, p.y);
        const h = held.value;
        if (h.what === 'plant' && !h.over) { say('Tap the soil in a bed or a pot.', 'plain'); return; }
        this.place();
        return;
      }
      const t = this.target;
      picked.value = t;
      if (!t) { picked.value = null; hint.value = null; }
    }
  }
  private cancel(e: PointerEvent): void {
    if (!this.fingers.delete(e.pointerId)) return;
    if (this.mode === 'sow') { this.mode = null; const h = held.value; if (h?.what === 'plant') held.value = { ...h, over: null, verdict: null }; return; }
    if (this.mode === 'carry' && !this.moved) { this.mode = null; held.value = null; return; }
    if (this.mode === 'move' || this.mode === 'carry') this.drop();
    this.mode = null;
  }
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.local(e);
    const v = this.world.view;
    if (e.shiftKey) v.orbit(-(e.deltaY || e.deltaX) * 0.5, 0);
    else v.zoomAt(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * 0.0032), p.x, p.y);
    this.world.poke();
  }

  // ---- Looking ----
  whole(): void { this.see(0.72); }
  /** Every bed and everything round them, clear of the buttons. A tree across the lawn is left out: it would push the rest into the distance. */
  private see(pitch: number, snap = false): void {
    const v = this.world.view, g = garden.value, { w, h } = v.size;
    v.want.yaw = 0;
    v.want.pitch = pitch;
    // Nothing here yet: stand low enough to see the hills, and climb as soon as there is something to set down.
    if (!g.beds.length) { const up = held.value !== null; v.want.pitch = up ? 0.62 : 0.235; v.frame(w < 700 ? { x0: -4.3, x1: 5.3, z0: -1, z1: 2, top: 1 } : { x0: up ? -9 : -7, x1: up ? 9 : 7, z0: up ? -6 : -2, z1: up ? 6 : 4, top: 1 }, snap); v.want.z -= up ? ((w < 700 ? 0.2 : 0.1) * 0.462 * v.want.dist) / Math.sin(0.62) : 1.5; this.world.poke(); return; }
    const phone = w < 700, pts: [number, number, number][] = [];
    // Room to set down the next one. A single bed does not need a field round it.
    const tight = this.world.bounds({ ...g, props: [] }, 0), long = Math.max(tight.x1 - tight.x0, tight.z1 - tight.z0) / FT;
    const b = this.world.bounds({ ...g, props: [] }, Math.min(phone ? 90 : 140, 66 + long * 0.25));
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) pts.push([x, 0, z]);
    for (const o of [...g.beds, ...g.props]) {
      if (o.kind === 'prop' && o.id !== picked.value?.id && (o.what === 'tree' || o.x * FT < b.x0 - 16 || o.x * FT > b.x1 + 16 || o.y * FT < b.z0 - 16 || o.y * FT > b.z1 + 16)) continue;
      const a = (o.rot * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
      for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) for (const up of [0, Math.min(o.h, 60)]) pts.push([(o.x + i * o.w * c - j * o.l * n) * FT, up * FT, (o.y + i * o.w * n + j * o.l * c) * FT]);
    }
    const card = picked.value && !phone ? Math.min(372, w * 0.45) : 0;
    v.fit(pts, phone ? { x0: 10, x1: w - 10, y0: sunMap.peek() ? 168 : 72, y1: Math.max(sunMap.peek() ? 250 : 150, h - (sunMap.peek() ? 16 : 52)) } : { x0: v.inset.left + 18, x1: w - (card ? 48 : 24) - card, y0: 70, y1: h - 58 }, snap);
    this.posed = JSON.stringify(v.want);
    this.framed = card ? { pitch, pose: this.posed } : null;
    this.world.poke();
  }
  /** The view made room for a card. On to the next step the card is gone, so take the room back, unless the view was moved by hand. */
  private framed: { pitch: number; pose: string } | null = null;
  private posed = '';
  private unframe(): void {
    const f = this.framed;
    this.framed = null;
    if (f && f.pose === JSON.stringify(this.world.view.want)) this.see(f.pitch);
  }
  /** Down on the grass at the front of the garden, at eye height. */
  stand(): void {
    const v = this.world.view;
    const b = this.world.bounds({ ...garden.value, props: [] }, 60);
    // A few steps back from the front row: near enough to touch it, far enough to see along it.
    const wide = b.x1 - b.x0, dist = Math.max(11, Math.min(26, wide * 0.62)), back = Math.max(6.5, Math.min(13, wide * 0.34));
    v.want = { x: (b.x0 + b.x1) / 2, z: b.z1 + back - dist, yaw: 0, pitch: 0.1, dist };
    this.world.poke();
  }
  /** The opening: at the edge of somebody's garden while spring turns into summer. */
  opening(): void {
    const v = this.world.view;
    const b = this.world.focus(doc.value);
    const wide = v.size.w / v.size.h > 1.2;
    // Leave the sky, and on a wide screen the left side, for the words.
    v.inset = wide ? { left: v.size.w * 0.16, right: 0, top: v.size.h * 0.3, bottom: 0 } : { left: 0, right: 0, top: v.size.h * 0.08, bottom: 0 };
    v.want = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 - 1, yaw: -0.2, pitch: 0.085, dist: wide ? 27 : 33 };
    v.now = { ...v.want };
    v.apply();
    this.first = false;
    if (calm.value) { day.value = highSummer.value; return; }
    stopGlide();
    day.value = dayFromParts(garden.value.year, 5, 14);
    setTimeout(() => { if (intro.value) { showDay(highSummer.value, 7000); v.want.yaw = 0.02; this.world.poke(); } }, 700);
  }
  /** From the opening to your own bare lawn. */
  begin(): void {
    intro.value = false;
    stopGlide();
    day.value = dayFromParts(garden.value.year, 6, 12);
    this.whole();
  }
  /** Showing off: stand in the garden while the season runs, then climb up for the plan. */
  tour(): void {
    const v = this.world.view;
    if (calm.value) { showDay(highSummer.value); this.whole(); return; }
    v.want.yaw = -0.16;
    this.stand();
    v.now = { ...v.want };
    v.apply();
    stopGlide();
    day.value = dayFromParts(garden.value.year, 5, 6);
    const g = garden.value.id;
    setTimeout(() => { if (garden.value.id === g) showDay(highSummer.value, 4200); }, 500);
    setTimeout(() => { if (garden.value.id === g && v.want.pitch < 0.2) this.whole(); }, 4900);
  }
  above(): void { this.see(1.22); }
  lookAtBed(id: string): void {
    const b = site.value.beds.get(id);
    if (!b) return;
    const r = Math.max(b.w, b.l) * 0.62 + 14;
    this.world.view.frame({ x0: (b.x - r) * FT, x1: (b.x + r) * FT, z0: (b.y - r * 0.7) * FT, z1: (b.y + r * 0.7) * FT, top: 4 });
    this.world.poke();
  }
}

/** Hours of sun to a wash: deep blue for shade, green for some, gold for full. */
export function sunColor(h: number): [number, number, number, number] {
  const stops: [number, [number, number, number]][] = [[0, [0.05, 0.12, 0.28]], [3, [0.1, 0.3, 0.45]], [5, [0.22, 0.5, 0.34]], [7, [0.62, 0.68, 0.2]], [9, [0.95, 0.66, 0.12]], [13, [1, 0.8, 0.3]]];
  for (let i = 1; i < stops.length; i++) {
    const [b, cb] = stops[i]!, [a, ca] = stops[i - 1]!;
    if (h <= b) { const k = (h - a) / (b - a); return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k, 0.92]; }
  }
  return [1, 0.8, 0.3, 0.92];
}
let n = 0;
/**
 * A tap is told twice: first as a finger lifted, then as a click on whatever is under it by then. When the
 * first moves a panel up under the finger, the second would press a button nobody meant to press.
 */
function oneTap(): void {
  const eat = (c: MouseEvent) => { if (c.detail !== 0) { c.preventDefault(); c.stopPropagation(); } done(); };
  const done = () => { removeEventListener('click', eat, true); clearTimeout(t); };
  const t = setTimeout(done, 450);
  addEventListener('click', eat, true);
  addEventListener('pointerdown', done, { capture: true, once: true });
}
function nextId(): string { return `p-${Date.now().toString(36)}${(n++ % 1296).toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`; }
