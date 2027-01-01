// The hands. Turns fingers and mouse into gardening: pick something up, hold it over the garden,
// see at once whether it will do well there, put it down. Owns the 3D world.
import { effect } from '@preact/signals';
import { dayFromParts } from '../domain/dates';
import type { Bed, Garden, Planting, Prop } from '../garden/model';
import { inside, soilDepth, soilOutline, toBed, toGarden } from '../garden/shapes';
import { planted, siteOf, type Planted } from '../garden/site';
import { crop } from '../science/body';
import { judge, nearestGood, type Verdict } from '../science/fit';
import { sizeOn } from '../science/growth';
import { sunHoursAt } from '../science/shade';
import { castersOn, raysOn } from '../garden/site';
import { FitMap, startPatch } from '../science/suggest';
import { FT } from '../world/paint';
import { CHALK, Marks, washTexture, type Ring } from '../world/marks';
import { Life } from '../world/life';
import { World } from '../world/world';
import { linksOf } from '../science/friends';
import { skyOn } from '../world/sky';
import {
  calm, change, day, doc, highSummer, stopGlide, draft, dragging, garden, held, hint, hour, intro, picked, say, showDay, site, step, sunMap, withBed, withPlanting, withProp, type Held, type Pick,
} from './store';

interface Finger { id: number; x: number; y: number; x0: number; y0: number; touch: boolean }
type Mode = null | 'maybe' | 'pan' | 'orbit' | 'pinch' | 'move' | 'carry';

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
    this.stopAll.push(effect(() => { if (!intro.value) this.world.view.inset = { left: 0, right: 0, top: 0, bottom: 0 }; }));
  }
  destroy(): void { this.stopAll.forEach((f) => f()); this.world.destroy(); }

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
    quiet.quietExcept = null;
    if (heldOne && h?.what === 'plant') {
      const v = h.verdict;
      const bad = h.over !== null && v !== null && !v.ok;
      space(heldOne, bad ? CHALK.no : h.over ? CHALK.good : CHALK.white, h.over ? 1.28 : 0.9);
      if (h.over) for (const o of s.byBed.get(h.over) ?? []) if (o.planting.id !== h.planting.id) space(o, CHALK.white, 0.32);
      if (bad) {
        const who = new Set(v.blocks.flatMap((b) => b.who));
        if (who.size) quiet.quietExcept = new Set([...who, h.planting.id]);
      }
    } else if (sel?.kind === 'plant') {
      const p = s.planted.get(sel.id);
      if (p) space(p, CHALK.white, 1.12);
    } else if (sel?.kind === 'spot') {
      const b = s.beds.get(sel.id);
      if (b) { const [x, y] = toGarden(b, sel.x, sel.y); rings.push({ x, y, h: soilDepth(b), r: 4.5, color: CHALK.sun, a: 1.5 }); }
    }
    this.marks.setRings(rings);
    const thing = h?.what === 'bed' ? h.bed : h?.what === 'prop' ? h.prop : sel?.kind === 'bed' || sel?.kind === 'spot' ? s.beds.get(sel.id) ?? null : sel?.kind === 'prop' ? s.garden.props.find((p) => p.id === sel.id) ?? null : null;
    this.marks.outline(thing);

    // Friends and trouble, for the plant in hand or selected.
    const who = h?.what === 'plant' ? (h.over ? heldOne : null) : sel?.kind === 'plant' ? s.planted.get(sel.id) ?? null : null;
    this.life.show(s, d, linksOf(s), who, h?.what === 'plant' ? h.verdict : null);

    this.washes(sun, h);
    const open = sel && !h ? `${sel.kind}${sel.id}` : '';
    if (open !== this.shown) { this.shown = open; if (open) this.reveal(); else if (!h) this.settle(); }
    if (this.first) { this.first = false; this.world.view.frame(this.world.focus(s.garden), true); }
    this.world.poke();
  }

  private shown = '';
  /** What was just picked should not hide behind its own card. */
  private reveal(): void {
    const v = this.world.view, { w } = v.size;
    if (w < 700) return;
    const sel = picked.value, s = site.value;
    const one = sel?.kind === 'plant' ? s.planted.get(sel.id)?.bed : sel?.kind === 'prop' ? s.garden.props.find((p) => p.id === sel.id) : sel ? s.beds.get(sel.id) : undefined;
    if (!one) return;
    const a = (one.rot * Math.PI) / 180;
    const xs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const x = (i! * one.w) / 2, y = (j! * one.l) / 2; return v.project((one.x + x * Math.cos(a) - y * Math.sin(a)) * FT, 0.5, (one.y + x * Math.sin(a) + y * Math.cos(a)) * FT).x; });
    const free = w - Math.min(372, w * 0.45) - 24;
    const need = Math.min(Math.max(...xs) - free, Math.max(0, Math.min(...xs) - 76));
    if (need <= 0) return;
    const mid = v.size.h / 2;
    const from = v.hit(w / 2, mid, 0), to = v.hit(w / 2 + need, mid, 0);
    if (!from || !to) return;
    this.before ??= { x: v.want.x, z: v.want.z };
    v.want.x += to.x - from.x; v.want.z += to.z - from.z;
    this.after = { x: v.want.x, z: v.want.z };
  }
  private before: { x: number; z: number } | null = null;
  private after = { x: 0, z: 0 };
  /** The card closed: go back to where we were looking, unless the person has moved since. */
  private settle(): void {
    const v = this.world.view;
    if (this.before && Math.hypot(v.want.x - this.after.x, v.want.z - this.after.z) < 0.01) { v.want.x = this.before.x; v.want.z = this.before.z; }
    this.before = null;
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
    for (const b of s.beds.values()) this.wash.set(b.id, h?.what === 'plant' ? (h.over === b.id ? 0.62 : 0.5) : sun ? 0.86 : 0);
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
        this.paint(m.bed.id, m.nx, m.ny, (i) => { const c = m.cells[i]!; return c < 0 ? [0.3, 0.3, 0.3, 0] : c === 0 ? [0.55, 0.1, 0.16, 0.72] : [0.3 + 0.28 * (1 - c), 0.62, 0.16, 0.16 + 0.62 * c]; });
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
  groundAt(x: number, y: number): { x: number; y: number } | null {
    const p = this.world.view.hit(x, y, 0);
    return p ? { x: p.x / FT, y: p.z / FT } : null;
  }
  pickAt(x: number, y: number): Pick | null {
    const v = this.world.view;
    const s = site.value;
    let best: Pick | null = null, score = 1;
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
        const k = q - a.y * 0.0004;
        if (q < 1 && k < score) { score = k; best = { kind: 'plant', id: p.planting.id }; }
      }
    }
    if (best) return best;
    const soil = this.soilAt(x, y);
    if (soil) return { kind: 'spot', id: soil.bed.id, x: Math.round(soil.x), y: Math.round(soil.y) };
    for (const b of [...s.beds.values()].reverse()) {
      // The walls: try a few heights between the ground and the rim.
      for (const k of [1, 0.66, 0.33, 0]) {
        const p = v.hit(x, y, b.h * k * FT);
        if (!p) continue;
        const [lx, ly] = toBed(b, p.x / FT, p.z / FT);
        if (Math.abs(lx) <= b.w / 2 + 1 && Math.abs(ly) <= b.l / 2 + 1) return { kind: 'bed', id: b.id };
      }
    }
    for (const b of [...s.garden.props].reverse()) {
      const a = v.project(b.x * FT, 0, b.y * FT), t = v.project(b.x * FT, b.h * FT, b.y * FT);
      const e = v.project((b.x + Math.cos(v.now.yaw) * Math.max(b.w, 10) * 0.5) * FT, 0, b.y * FT);
      if (x > a.x - Math.abs(e.x - a.x) - 6 && x < a.x + Math.abs(e.x - a.x) + 6 && y > t.y - 6 && y < a.y + 14) return { kind: 'prop', id: b.id };
    }
    return null;
  }

  // ---- Holding ----
  /** Take something off the shelf. With an event, the same press can drag it straight out. */
  take(h: Held, e?: PointerEvent): void {
    picked.value = null;
    hint.value = null;
    this.hovering = false;
    held.value = h;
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
      held.value = { ...h, over: under.bed.id, planting: q, verdict: judge(siteOf(this.mapBase()), q) };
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
    const lim = (v: number, half: number, size: number) => (half * 2 <= size ? 0 : Math.max(-half + size / 2, Math.min(half - size / 2, v)));
    const inner = soilOutline(bed);
    const hw = Math.max(...inner.map((q) => q[0])), hl = Math.max(...inner.map((q) => q[1]));
    const small = patch.w < 1.5 * (p.spacing ?? 99);
    let sx = Math.round(lim(x, hw, small ? Math.min(patch.w, 7) : patch.w)), sy = Math.round(lim(y, hl, small ? Math.min(patch.l, 7) : patch.l));
    const lines: { axis: 'x' | 'y'; at: number }[] = [];
    const mates = (site.value.byBed.get(bed.id) ?? []).filter((o) => o.planting.id !== p.id);
    const near = (v: number, list: number[]) => list.filter((q) => Math.abs(q - v) <= 2).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
    const ax = near(x, [0, ...mates.map((m) => m.planting.x)]), ay = near(y, [0, ...mates.map((m) => m.planting.y)]);
    if (ay !== undefined) { sy = Math.round(ay); lines.push({ axis: 'y', at: sy }); }
    if (ax !== undefined) { sx = Math.round(ax); lines.push({ axis: 'x', at: sx }); }
    this.marks.guide(bed, lines);
    return { x: sx, y: sy };
  }
  /** Beds line up with each other's edges and keep even paths. */
  private snapThing(t: Bed | Prop, x: number, y: number): { x: number; y: number } {
    const half = (o: Bed | Prop) => (Math.round(o.rot / 90) % 2 ? { w: o.l / 2, l: o.w / 2 } : { w: o.w / 2, l: o.l / 2 });
    const a = half(t);
    let sx = Math.round(x), sy = Math.round(y);
    const pull = 3.2;
    let bx = pull, by = pull;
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
    return this.plant(h.planting, h.verdict, h.moving, force);
  }

  /** Put a planting in the ground if it will do well there; otherwise hop to the nearest place it will. */
  plant(p: Planting, verdict: Verdict, moving: boolean, force = false): boolean {
    const c = crop(p.plantId)!;
    const name = c.plant.name.toLowerCase();
    const label = moving ? `moving the ${name}` : `planting the ${name}`;
    const put = (q: Planting) => {
      const clean = { ...q };
      if (!force) delete clean.forced;
      change(label, withPlanting(garden.value, clean));
    };
    const again = () => { this.hovering = false; if (held.value) { const t = held.value; if (t.what === 'plant' && !moving) held.value = { ...t, planting: { ...t.planting, id: nextId() }, verdict: null, over: null }; else held.value = null; } };
    if (verdict.ok || force) {
      put(force ? { ...p, forced: true } : p);
      again();
      const nice = verdict.goods.find((g) => g.code === 'friend') ?? verdict.goods[0];
      const care = verdict.cautions[0];
      if (verdict.ok && care) say(care.text, 'plain');
      else if (verdict.ok && nice) say(nice.text, 'good');
      if (moving) picked.value = { kind: 'plant', id: p.id };
      return true;
    }
    const why = verdict.blocks[0]?.text ?? 'It will not do well there.';
    const base = siteOf(this.mapBase());
    const near = nearestGood(base, p, 90);
    const anyway = { label: 'Plant it where I pointed', run: () => { change(`planting the ${name} anyway`, withPlanting(garden.value, { ...p, forced: true })); } };
    if (near) {
      put(near.planting);
      again();
      const same = near.planting.bedId === p.bedId;
      const where = same ? `I moved it ${Math.max(1, Math.round(near.moved))} inches to where it will do well.` : `I put it in ${base.beds.get(near.planting.bedId)?.name ?? 'another bed'} instead.`;
      say(`${why} ${where}`, 'no', anyway);
      if (moving) picked.value = { kind: 'plant', id: p.id };
      return true;
    }
    say(`${why} There is no better place for it yet.`, 'no', anyway);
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
    this.target = this.pickAt(p.x, p.y);
  }
  private move(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    const p = this.local(e);
    if (!f) {
      // A mouse with something in hand: it follows without a button down.
      if (e.pointerType === 'mouse' && held.value && e.target === this.canvas) { this.at = { ...p, over: true }; this.grab = { dx: 0, dy: 0 }; this.hover(p.x, p.y); }
      else if (e.target === this.canvas && e.pointerType === 'mouse') this.canvas.style.cursor = this.pickAt(p.x, p.y) ? 'pointer' : 'grab';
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
      const sel = picked.value;
      // With a mouse, drag anything. With a finger, only what is already selected, or every pan would move a bed.
      const mine = t && (t.kind === 'spot' ? false : !f.touch || (sel && sel.id === t.id));
      if (held.value && !f.touch) this.mode = 'pan';
      else if (mine && t && !held.value) { this.lift(t, f); this.mode = 'move'; } else this.mode = 'pan';
    }
    if (this.mode === 'pan') { this.world.view.pan(was.x, was.y, p.x, p.y); this.world.poke(); this.canvas.style.cursor = 'grabbing'; }
    else if (this.mode === 'orbit') { this.world.view.orbit(p.x - was.x, p.y - was.y); this.world.poke(); }
    else if (this.mode === 'move') this.hover(p.x, p.y);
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
      if (t?.kind === 'spot' && step.value === 'beds') picked.value = { kind: 'bed', id: t.id };
      if (!t) { picked.value = null; hint.value = null; }
    }
  }
  private cancel(e: PointerEvent): void {
    if (!this.fingers.delete(e.pointerId)) return;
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
  whole(): void { const v = this.world.view; v.want.yaw = 0; v.want.pitch = 0.72; v.frame(this.world.focus(garden.value)); this.world.poke(); }
  /** Down on the grass at the front of the garden, at eye height. */
  stand(): void {
    const v = this.world.view;
    const b = this.world.focus(garden.value);
    v.want = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 - 1, yaw: v.want.yaw, pitch: 0.1, dist: Math.max(15, Math.min(38, (b.x1 - b.x0) * 0.82 + 6)) };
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
  above(): void { const v = this.world.view; v.want.yaw = 0; v.want.pitch = 1.22; v.frame(this.world.focus(garden.value)); this.world.poke(); }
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
function nextId(): string { return `p-${Date.now().toString(36)}${(n++ % 1296).toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`; }
