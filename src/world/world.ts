// The garden on screen. Owns the renderer, the light, and everything standing in the yard.
import { EASE, NO_CARD, Pace } from './pace';
import * as THREE from 'three';
import { dayOfYear, type DayNum } from '../domain/dates';
import type { Garden } from '../garden/model';
import { latOf, type Planted, type Site } from '../garden/site';
import { sunAt } from '../science/sun';
import { Art } from './art';
import { bedKey, buildBed, dispose, type BedMesh } from './beds';
import { Flora } from './flora';
import { Ground } from './ground';
import { Horizon } from './horizon';
import { FT, noiseTexture, shared } from './paint';
import { Puff } from './puff';
import { buildProp, propKey, seasonOf, type PropMesh } from './props';
import { View } from './view';

export interface Weather { snow: number; dormant: number; leaves: number; wet: number }
export const CLEAR: Weather = { snow: 0, dormant: 0, leaves: 0, wet: 0 };

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly view = new View();
  readonly art: Art;
  /** Soil in the air for half a second after something is planted. */
  readonly puff = new Puff();
  readonly flora: Flora;
  readonly ground: Ground;
  readonly horizon: Horizon;
  readonly beds = new Map<string, BedMesh>();
  readonly props = new Map<string, PropMesh>();
  /** What the trees show now; frame() eases it toward the day. */
  private year = { ...seasonOf(200), snow: 0 };
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private site: Site | null = null;
  private day: DayNum = 0;
  /** Solar hour shown. Mid-morning gives long readable shadows that still look like day. */
  hour = 8.9;
  private hourNow = 8.9;
  private weather: Weather = { ...CLEAR };
  private sky: Weather = { ...CLEAR };
  private raf = 0;
  private last = 0;
  private ticked = 0;
  private wake = 2;
  private pace = new Pace();
  private drew = 0;
  private frames = 0;
  private sharp = false;
  /** Gentle movement: wind, bees. Off when the person asked for less motion. */
  calm = false;
  onFrame: ((dt: number) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, clear = false) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: clear, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor('#6f8a3e', clear ? 0 : 1);
    this.renderer = r;
    this.art = new Art(() => this.poke(), Math.min(8, r.capabilities.getMaxAnisotropy()));
    shared.uNoise.value = noiseTexture();
    this.ground = new Ground({ lawn: this.art.tex('lawn'), mulch: this.art.tex('mulch'), leaves: this.art.tex('leaves') });
    this.horizon = new Horizon((path) => this.art.picture(path));
    this.flora = new Flora(this.art);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3.2;
    this.scene.add(this.sun, this.sun.target, this.horizon.mesh, this.ground.mesh, this.flora.group, this.puff.points);
    const gl = r.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (NO_CARD.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) { this.pace.level = EASE.length - 1; this.ease(); }
    this.start();
  }

  resize(w: number, h: number): void {
    this.fine(this.sharp ? 1 : EASE[this.pace.level]!.ratio);
    this.renderer.setSize(w, h, false);
    this.view.resize(w, h);
    this.poke();
  }

  private fine(most: number): void { this.renderer.setPixelRatio(Math.min(most, (window.devicePixelRatio || 1) * Math.min(1, most))); }

  /** Ask for a few more frames. */
  poke(n = 3): void { this.wake = Math.max(this.wake, n); }

  set(site: Site, day: DayNum, extra: Planted[] = []): void {
    const g = site.garden;
    if (this.site !== site) {
      const seen = new Set<string>();
      for (const b of g.beds) {
        seen.add(b.id);
        let m = this.beds.get(b.id);
        if (!m || m.key !== bedKey(b)) {
          if (m) { this.scene.remove(m.group); dispose(m.group); }
          m = buildBed(b, this.art);
          this.beds.set(b.id, m);
          this.scene.add(m.group);
        }
        m.group.position.set(b.x * FT, 0, b.y * FT);
        m.group.rotation.y = (-b.rot * Math.PI) / 180;
      }
      for (const [id, m] of this.beds) if (!seen.has(id)) { this.scene.remove(m.group); dispose(m.group); this.beds.delete(id); }
      for (const p of g.props) {
        seen.add(p.id);
        let m = this.props.get(p.id);
        if (!m || m.key !== propKey(p)) {
          if (m) { this.scene.remove(m.group); dispose(m.group); }
          m = buildProp(p, this.art);
          m.season?.(this.year);
          this.props.set(p.id, m);
          this.scene.add(m.group);
        }
        m.group.position.set(p.x * FT, 0, p.y * FT);
        m.group.rotation.y = (-p.rot * Math.PI) / 180;
      }
      for (const [id, m] of this.props) if (!seen.has(id)) { this.scene.remove(m.group); dispose(m.group); this.props.delete(id); }
      const box = this.bounds(g);
      this.ground.lay(g, new THREE.Vector3((box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2));
    }
    this.site = site;
    this.day = day;
    this.flora.set(extra.length ? [...site.planted.values(), ...extra] : [...site.planted.values()], day);
    this.light();
    this.poke();
  }

  setWeather(w: Weather): void { this.weather = w; this.poke(); }

  /** What to look at: the beds, with a little yard round them. A tree across the lawn should not push them into the distance. */
  focus(g: Garden): { x0: number; x1: number; z0: number; z1: number; top: number } {
    const all = this.bounds(g);
    if (!g.beds.length) return all;
    const small = this.view.size.w < 700;
    const b = this.bounds({ ...g, props: [] }, small ? 100 : 150), m = small ? 1.5 : 5;
    return { x0: Math.max(all.x0, b.x0 - m), x1: Math.min(all.x1, b.x1 + m), z0: Math.max(all.z0, b.z0 - m), z1: Math.min(all.z1, b.z1 + m * 0.5), top: 4 };
  }

  bounds(g: Garden, least = 150): { x0: number; x1: number; z0: number; z1: number; top: number } {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of [...g.beds, ...g.props]) {
      const a = (b.rot * Math.PI) / 180;
      const hw = (Math.abs(b.w * Math.cos(a)) + Math.abs(b.l * Math.sin(a))) / 2;
      const hl = (Math.abs(b.w * Math.sin(a)) + Math.abs(b.l * Math.cos(a))) / 2;
      x0 = Math.min(x0, b.x - hw); x1 = Math.max(x1, b.x + hw);
      z0 = Math.min(z0, b.y - hl); z1 = Math.max(z1, b.y + hl);
    }
    if (!Number.isFinite(x0)) return { x0: -11, x1: 11, z0: -6, z1: 6, top: 3 };
    const room = (a: number, b: number, least: number): [number, number] => (b - a >= least ? [a, b] : [(a + b - least) / 2, (a + b + least) / 2]);
    [x0, x1] = room(x0, x1, least);
    [z0, z1] = room(z0, z1, 80);
    return { x0: x0 * FT, x1: x1 * FT, z0: z0 * FT, z1: z1 * FT, top: 4 };
  }

  /** Put the sun where it really is on this day at this hour. */
  private light(): void {
    if (!this.site) return;
    const g = this.site.garden;
    const s = sunAt(latOf(g), dayOfYear(this.day), this.hourNow);
    const alt = Math.max(7, s.alt) * (Math.PI / 180);
    const az = ((s.az - g.north) * Math.PI) / 180;
    const d = shared.uSun.value;
    d.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).normalize();
    // Low sun is warm and soft, high sun is pale; shade is blue and deepens in summer.
    const low = 1 - Math.min(1, Math.max(0, (s.alt - 8) / 34));
    shared.uLight.value.setRGB(1.2 + 0.06 * low, 1.11 - 0.09 * low, 0.93 - 0.24 * low);
    // Snow light is white, whatever the hour.
    shared.uLight.value.lerp(new THREE.Color(1.1, 1.08, 1.04), Math.min(0.75, this.sky.snow * 2.4));
    shared.uShade.value.setRGB(0.25 + 0.05 * low, 0.35 - 0.02 * low, 0.42 + 0.03 * low);
    const b = this.bounds(g);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const R = Math.max(10, Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 9);
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(d, R + 30);
    const c = this.sun.shadow.camera;
    c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 1; c.far = 2 * R + 60;
    c.updateProjectionMatrix();
    this.sun.shadow.radius = Math.max(1.5, 60 / R);
  }

  private start(): void {
    const tick = (t: number) => {
      this.raf = requestAnimationFrame(tick);
      const gap = t - this.last, since = t - this.ticked;
      this.ticked = t;
      if (this.drew && this.pace.note(t - this.drew)) this.ease();
      this.drew = 0;
      // Wind and bees need no more than 30 frames a second; dragging and camera moves get all of them.
      const { still, ratio } = EASE[this.pace.level]!;
      if (this.wake <= 0 && (this.calm || still || gap < 31)) {
        // At rest on a slow machine: one sharp picture, a moment after the last movement.
        if (still && !this.sharp && gap > 260) { this.sharp = true; this.fine(1); this.renderer.shadowMap.needsUpdate = true; this.renderer.render(this.scene, this.view.camera); }
        return;
      }
      if (this.sharp) { this.sharp = false; this.fine(ratio); }
      this.drew = t;
      // Things move by the clock, so a slow machine sees fewer steps and not a slower camera. After a rest
      // the clock starts at the last beat, or the first step would jump.
      const dt = Math.min(0.2, (gap < 100 ? gap : since) / 1000);
      this.last = t;
      this.wake--;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Draw less, or more again, to suit the machine. */
  private ease(): void {
    const e = EASE[this.pace.level]!, s = this.sun.shadow;
    if (s.mapSize.x !== e.shadow) { s.mapSize.set(e.shadow, e.shadow); s.map?.dispose(); s.map = null; }
    this.renderer.shadowMap.autoUpdate = e.shadowEvery === 1;
    const { w, h } = this.view.size;
    this.resize(w, h);
  }

  frame(dt: number): void {
    if (!this.calm) shared.uTime.value += dt;
    shared.uWind.value = this.calm ? 0 : 1;
    let busy = this.view.step(dt);
    busy = this.flora.step(dt) || busy;
    if (Math.abs(this.hour - this.hourNow) > 0.002) {
      this.hourNow += (this.hour - this.hourNow) * Math.min(1, dt * 8);
      this.light();
      busy = true;
    }
    const k = Math.min(1, dt * 4);
    for (const key of ['snow', 'dormant', 'leaves', 'wet'] as const) {
      const d = this.weather[key] - this.sky[key];
      if (Math.abs(d) > 0.003) { this.sky[key] += d * k; busy = true; } else this.sky[key] = this.weather[key];
    }
    if (this.site) {
      const want = { ...seasonOf(dayOfYear(this.day), latOf(this.site.garden) < 0), snow: this.sky.snow };
      for (const key of ['spring', 'fall', 'dormant', 'snow'] as const) {
        const d = want[key] - this.year[key];
        if (Math.abs(d) > 0.003) { this.year[key] += d * k; busy = true; } else this.year[key] = want[key];
      }
      for (const m of this.props.values()) m.season?.(this.year);
      busy = this.parting(k) || busy;
    }
    if (shared.uSnow.value !== this.sky.snow) this.light();
    shared.uSnow.value = this.sky.snow;
    shared.uDormant.value = this.sky.dormant;
    shared.uLeaves.value = this.sky.leaves;
    shared.uWet.value = this.sky.wet;
    this.horizon.mesh.visible = this.view.now.pitch < 0.5;
    this.horizon.show(this.year);
    this.horizon.mesh.position.x = this.view.now.x;
    this.horizon.mesh.position.z = this.view.now.z;
    this.onFrame?.(dt);
    this.puff.px.value = this.renderer.domElement.height / (2 * Math.tan((13 * Math.PI) / 180));
    busy = this.puff.step() || busy;
    if (busy) this.poke();
    // The last frame before standing still always gets its shadows right.
    if (this.frames++ % EASE[this.pace.level]!.shadowEvery === 0 || this.wake <= 0) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.view.camera);
  }

  private thin = new Map<string, number>();
  /** How much of some bed this thing stands in front of, 0 to 1. A straight look from the eye to the soil. */
  private blocks(p: Garden['props'][number], g: Garden): number {
    const eye = this.view.camera.position, a = (p.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const own = (x: number, y: number, z: number): [number, number, number] => { const dx = x / FT - p.x, dz = z / FT - p.y; return [dx * ca + dz * sa, y / FT, -dx * sa + dz * ca]; };
    const o = own(eye.x, eye.y, eye.z), half = [p.w / 2, 0, p.l / 2];
    let most = 0;
    for (const b of g.beds) {
      const t = (b.rot * Math.PI) / 180, cb = Math.cos(t), sb = Math.sin(t);
      let n = 0;
      for (let i = -3; i <= 3; i++) for (const j of [-0.35, 0.35]) for (const up of [0, 10]) {
        const u = (i / 7) * b.w, v = j * b.l, e = own((b.x + u * cb - v * sb) * FT, (b.h + up) * FT, (b.y + u * sb + v * cb) * FT);
        let near = 0, end = 0.995;
        for (let k = 0; k < 3; k++) {
          const lo = k === 1 ? 0 : -half[k]!, hi = k === 1 ? p.h : half[k]!, d = e[k]! - o[k]!;
          if (Math.abs(d) < 1e-9) { if (o[k]! < lo || o[k]! > hi) end = -1; continue; }
          const q = (lo - o[k]!) / d, r = (hi - o[k]!) / d;
          near = Math.max(near, Math.min(q, r)); end = Math.min(end, Math.max(q, r));
        }
        if (near < end) n++;
      }
      most = Math.max(most, n / 28);
    }
    return most;
  }
  /** A tree, a fence or a railing between you and a bed turns see-through, so it never hides what you are planting. */
  private parting(k: number): boolean {
    let busy = false;
    const g = this.site!.garden, eye = this.view.camera.position;
    for (const p of g.props) {
      const m = this.props.get(p.id);
      if (!m?.thin) continue;
      const x = p.x * FT, z = p.y * FT, r = (Math.max(p.w, p.l) / 2) * FT, mid = p.h * FT * 0.62;
      const away = eye.distanceTo(new THREE.Vector3(x, mid * 0.5, z));
      const foot = this.view.project(x, 0, z), c = this.view.project(x, mid, z), top = this.view.project(x, p.h * FT, z);
      // Pixels to a foot at the trunk, sideways. The camera always looks level across, so any compass will do.
      const yaw = this.view.now.yaw, side = this.view.project(x + Math.cos(yaw) * r, mid, z - Math.sin(yaw) * r);
      const wide = Math.max(6, Math.hypot(side.x - c.x, side.y - c.y)), tall = Math.max(6, Math.hypot(top.x - c.x, top.y - c.y));
      const hides = p.what !== 'tree' ? this.blocks(p, g) > 0.22 : away < r * 1.2 || g.beds.some((b) => {
        const t = (b.rot * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t);
        for (let i = -3; i <= 3; i++) for (const j of [-0.45, 0.45]) {
          const u = (i / 6) * b.w, v = j * b.l, bx = (b.x + u * ca - v * sa) * FT, bz = (b.y + u * sa + v * ca) * FT;
          for (const up of [0, 22]) {
            const q = this.view.project(bx, (b.h + up) * FT, bz);
            const crown = ((q.x - c.x) / wide) ** 2 + ((q.y - c.y) / tall) ** 2 < 0.95;
            const k2 = (q.y - foot.y) / (c.y - foot.y || 1), trunk = k2 > 0 && k2 < 1 && Math.abs(q.x - foot.x - (c.x - foot.x) * k2) < wide * 0.16;
            if ((crown || trunk) && eye.distanceTo(new THREE.Vector3(bx, b.h * FT, bz)) > away) return true;
          }
        }
        return false;
      });
      const was = this.thin.get(p.id) ?? 0, d = (hides ? 1 : 0) - was;
      const now = Math.abs(d) < 0.01 ? (hides ? 1 : 0) : was + d * k;
      if (now !== was) busy = true;
      this.thin.set(p.id, now);
      m.thin(now);
    }
    return busy;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
