// The garden on screen. Owns the renderer, the light, and everything standing in the yard.
import * as THREE from 'three';
import { dayOfYear, type DayNum } from '../domain/dates';
import type { Garden } from '../garden/model';
import { latOf, type Site } from '../garden/site';
import { sunAt } from '../science/sun';
import { Art } from './art';
import { bedKey, buildBed, dispose, type BedMesh } from './beds';
import { Flora } from './flora';
import { Ground } from './ground';
import { FT, noiseTexture, shared } from './paint';
import { View } from './view';

export interface Weather { snow: number; dormant: number; leaves: number; wet: number }
export const CLEAR: Weather = { snow: 0, dormant: 0, leaves: 0, wet: 0 };

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly view = new View();
  readonly art: Art;
  readonly flora: Flora;
  readonly ground: Ground;
  readonly beds = new Map<string, BedMesh>();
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
  private wake = 2;
  /** Gentle movement: wind, bees. Off when the person asked for less motion. */
  calm = false;
  onFrame: ((dt: number) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor('#6f8a3e');
    this.renderer = r;
    this.art = new Art(() => this.poke(), Math.min(8, r.capabilities.getMaxAnisotropy()));
    shared.uNoise.value = noiseTexture();
    this.ground = new Ground({ lawn: this.art.tex('lawn'), mulch: this.art.tex('mulch'), leaves: this.art.tex('leaves') });
    this.flora = new Flora(this.art);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3.2;
    this.scene.add(this.sun, this.sun.target, this.ground.mesh, this.flora.group);
    this.start();
  }

  resize(w: number, h: number): void {
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.view.resize(w, h);
    this.poke();
  }

  /** Ask for a few more frames. */
  poke(n = 3): void { this.wake = Math.max(this.wake, n); }

  set(site: Site, day: DayNum): void {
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
      const box = this.bounds(g);
      this.ground.lay(g, new THREE.Vector3((box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2));
    }
    this.site = site;
    this.day = day;
    this.flora.set([...site.planted.values()], day);
    this.light();
    this.poke();
  }

  setWeather(w: Weather): void { this.weather = w; this.poke(); }

  bounds(g: Garden): { x0: number; x1: number; z0: number; z1: number; top: number } {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const b of [...g.beds, ...g.props]) {
      const a = (b.rot * Math.PI) / 180;
      const hw = (Math.abs(b.w * Math.cos(a)) + Math.abs(b.l * Math.sin(a))) / 2;
      const hl = (Math.abs(b.w * Math.sin(a)) + Math.abs(b.l * Math.cos(a))) / 2;
      x0 = Math.min(x0, b.x - hw); x1 = Math.max(x1, b.x + hw);
      z0 = Math.min(z0, b.y - hl); z1 = Math.max(z1, b.y + hl);
    }
    if (!Number.isFinite(x0)) return { x0: -6, x1: 6, z0: -4, z1: 4, top: 3 };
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
      const gap = t - this.last;
      // Wind and bees need no more than 30 frames a second; dragging and camera moves get all of them.
      if (this.wake <= 0 && (this.calm || gap < 31)) return;
      const dt = Math.min(0.05, gap / 1000);
      this.last = t;
      this.wake--;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(tick);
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
    shared.uSnow.value = this.sky.snow;
    shared.uDormant.value = this.sky.dormant;
    shared.uLeaves.value = this.sky.leaves;
    shared.uWet.value = this.sky.wet;
    this.onFrame?.(dt);
    if (busy) this.poke();
    this.renderer.render(this.scene, this.view.camera);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
