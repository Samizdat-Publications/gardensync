// Who is helping whom, shown by the ones who do it: bees, hoverflies and lady beetles fly between a
// flower and the crop it helps on the days that is really happening. Trouble is a red cord.
import * as THREE from 'three';
import type { DayNum } from '../domain/dates';
import { soilDepth } from '../garden/shapes';
import type { Planted, Site } from '../garden/site';
import type { Verdict } from '../science/fit';
import type { Link } from '../science/friends';
import { flowerDays, sizeOn } from '../science/growth';
import type { Art } from './art';
import { FT, shared } from './paint';
import things from './things.json';

type V3 = THREE.Vector3;
const SIZE: Record<string, number> = { 'honey-bee': 0.36, 'bumble-bee': 0.42, hoverfly: 0.34, ladybug: 0.34, lacewing: 0.36, monarch: 0.62, swallowtail: 0.66, 'parasitic-wasp': 0.3 };
interface Flyer { kind: string; a: V3; b: V3; t: number; speed: number; seed: number; bold: boolean }

const flyMat = (map: THREE.Texture) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { map: { value: map }, uLight: shared.uLight, uTime: shared.uTime },
  vertexShader: /* glsl */ `
    attribute vec4 iP; attribute vec4 iQ; varying vec2 vUv; varying float vA; uniform float uTime;
    void main() {
      vUv = position.xy + 0.5; vA = iQ.y;
      float c = cos(iP.w), s = sin(iP.w);
      // Wings: squeeze the width very fast for bees, slowly for butterflies.
      float beat = 1.0 - iQ.w * (0.5 + 0.5 * sin(uTime * iQ.z));
      vec2 q = position.xy * vec2(beat, 1.0);
      q = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * iQ.x;
      vec4 m = viewMatrix * vec4(iP.xyz, 1.0);
      m.xy += q; m.z += 0.3;
      gl_Position = projectionMatrix * m;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map; uniform vec3 uLight; varying vec2 vUv; varying float vA;
    void main() {
      vec4 t = texture2D(map, vUv);
      if (t.a < 0.02) discard;
      gl_FragColor = vec4(t.rgb * uLight, t.a * vA);
      #include <colorspace_fragment>
    }`,
});

export class Life {
  readonly group = new THREE.Group();
  private flyers: Flyer[] = [];
  private meshes = new Map<string, THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>>();
  private trail: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private cords = new THREE.Group();
  private key = '';
  constructor(private art: Art) {
    this.trail = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float run; attribute vec3 tint; varying vec3 vC; varying float vA; uniform float uTime;
        void main() {
          vC = tint; vA = 0.45 + 0.55 * smoothstep(0.55, 1.0, fract(run * 0.16 - uTime * 0.45));
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(150.0 / gl_Position.w, 3.5, 11.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.34, d));
          #include <colorspace_fragment>
        }`,
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 6;
    this.group.add(this.trail, this.cords);
  }

  private top(p: Planted, d: DayNum, near?: Planted): V3 {
    const s = sizeOn(p.crop.body, p.life, d);
    let at = p.at[0] ?? [p.bed.x, p.bed.y];
    if (near && p.at.length > 1) {
      const [nx, ny] = near.at[0] ?? [near.bed.x, near.bed.y];
      at = [...p.at].sort((a, b) => Math.hypot(a[0] - nx, a[1] - ny) - Math.hypot(b[0] - nx, b[1] - ny))[0]!;
    }
    return new THREE.Vector3(at[0] * FT, (soilDepth(p.bed) + Math.max(4, s.h * 0.86)) * FT, at[1] * FT);
  }

  show(site: Site, d: DayNum, links: Link[], who: Planted | null, verdict: Verdict | null): void {
    const g = site.garden;
    const key = `${g.id}|${d}|${g.plantings.length}|${g.beds.length}|${who ? `${who.planting.id}@${Math.round(who.planting.x)},${Math.round(who.planting.y)},${who.bed.id}` : ''}|${links.length}|${verdict?.cautions.length ?? ''}`;
    if (key === this.key) return;
    this.key = key;
    const dots: number[] = [], run: number[] = [], tint: number[] = [];
    const want: Flyer[] = [];
    while (this.cords.children.length) { const c = this.cords.children[0] as THREE.Mesh; c.geometry.dispose(); this.cords.remove(c); }
    const on = (l: Link) => !l.days || (d >= l.days.start && d <= l.days.end);
    const pair = (l: Link): [Planted, Planted] | null => {
      const f = l.from === who?.planting.id ? who : site.planted.get(l.from), t = l.to === who?.planting.id ? who : site.planted.get(l.to);
      return f && t ? [f, t] : null;
    };
    const trailFor = (a: V3, b: V3, color: THREE.Color) => {
      const mid = a.clone().lerp(b, 0.5);
      mid.y += 0.5 + a.distanceTo(b) * 0.22;
      const c = new THREE.QuadraticBezierCurve3(a, mid, b);
      const n = Math.max(6, Math.round(c.getLength() / 0.24));
      for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); dots.push(p.x, p.y, p.z); run.push(i); tint.push(color.r, color.g, color.b); }
    };
    const kindFor = (l: Link, f: Planted, i: number): string | null => {
      if (l.job === 'pollination') {
        const feeds = f.crop.body.flowers?.feeds ?? [];
        return i % 3 === 1 && feeds.includes('bumble-bees') ? 'bumble-bee' : 'honey-bee';
      }
      if (l.job === 'predators') return (['hoverfly', 'ladybug', 'lacewing', 'parasitic-wasp'] as const)[i % 3]!;
      return null;
    };
    const GOLD = new THREE.Color('#ffe37a'), CHALK = new THREE.Color('#f4f7f2');

    if (who) {
      // Only the nearest partner of each kind: five tomatoes do not need five trails.
      const best = new Map<string, { l: Link; a: V3; b: V3; f: Planted; n: number }>();
      for (const l of links) {
        if (l.from !== who.planting.id && l.to !== who.planting.id) continue;
        const ft = pair(l);
        if (!ft) continue;
        const a = this.top(ft[0], d, ft[1]), b = this.top(ft[1], d, ft[0]);
        const other = l.from === who.planting.id ? ft[1] : ft[0];
        const k = `${other.crop.id}|${l.job}`;
        const n = a.distanceTo(b);
        if (!best.has(k) || best.get(k)!.n > n) best.set(k, { l, a, b, f: ft[0], n });
      }
      let i = 0;
      for (const { l, a, b, f } of best.values()) {
        if (!l.good) { this.cord(a, b); continue; }
        trailFor(a, b, l.job === 'pollination' ? GOLD : CHALK);
        const k = kindFor(l, f, i++);
        if (k) want.push({ kind: k, a, b, t: (i * 0.37) % 1, speed: 0.16, seed: i * 1.7, bold: true });
      }
    } else {
      // A quiet day in the yard: a few visitors at whatever is in flower.
      const busy = new Set<string>();
      let i = 0;
      for (const l of links) {
        if (want.length >= 9) break;
        if (!l.good || l.job !== 'pollination' || !on(l) || busy.has(l.from)) continue;
        const ft = pair(l);
        if (!ft) continue;
        busy.add(l.from);
        want.push({ kind: kindFor(l, ft[0], i++)!, a: this.top(ft[0], d, ft[1]), b: this.top(ft[1], d, ft[0]), t: (i * 0.41) % 1, speed: 0.1, seed: i * 2.3, bold: false });
      }
      for (const p of site.planted.values()) {
        if (want.length >= 12) break;
        const f = flowerDays(p.crop.body, p.life, d);
        if (!f || d < f.start || d > f.end || !p.crop.body.flowers?.feeds.includes('butterflies')) continue;
        const a = this.top(p, d);
        want.push({ kind: want.length % 2 ? 'monarch' : 'swallowtail', a, b: a.clone().add(new THREE.Vector3(2.5, 1.2, 1)), t: 0.3, speed: 0.07, seed: want.length * 3.1, bold: false });
        break;
      }
    }
    // Keep the same insects flying when only their ends moved.
    this.flyers = want.map((w, i) => { const old = this.flyers[i]; return old && old.kind === w.kind ? { ...w, t: old.t, seed: old.seed } : w; });
    const tg = this.trail.geometry;
    tg.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
    tg.setAttribute('run', new THREE.Float32BufferAttribute(run, 1));
    tg.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
    this.trail.visible = dots.length > 0;
    this.write(0);
  }

  private cord(a: V3, b: V3): void {
    const mid = a.clone().lerp(b, 0.5);
    mid.y += 0.15 + a.distanceTo(b) * 0.1;
    const c = new THREE.QuadraticBezierCurve3(a, mid, b);
    const pts = c.getPoints(40).map((p, i) => p.add(new THREE.Vector3(0, Math.abs(Math.sin(i * 0.9)) * 0.05, 0)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.05, 6), new THREE.MeshBasicMaterial({ color: '#e0284f' }));
    m.castShadow = true;
    this.cords.add(m);
  }

  step(dt: number): boolean {
    if (!this.flyers.length && !this.trail.visible) return false;
    for (const f of this.flyers) f.t = (f.t + (dt * f.speed * 6) / Math.max(1.5, f.a.distanceTo(f.b))) % 2;
    this.write(shared.uTime.value);
    return false;
  }

  private write(time: number): void {
    const by = new Map<string, Flyer[]>();
    for (const f of this.flyers) by.set(f.kind, [...(by.get(f.kind) ?? []), f]);
    for (const [k, m] of this.meshes) if (!by.has(k)) m.visible = false;
    for (const [kind, list] of by) {
      let m = this.meshes.get(kind);
      if (!m) {
        if (!(kind in things)) continue;
        const g = new THREE.InstancedBufferGeometry();
        const base = new THREE.PlaneGeometry(1, 1);
        g.index = base.index;
        g.setAttribute('position', base.getAttribute('position'));
        g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4));
        g.setAttribute('iQ', new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4));
        m = new THREE.Mesh(g, flyMat(this.art.picture(`things/${kind}.webp`)));
        m.frustumCulled = false;
        m.renderOrder = 7;
        this.group.add(m);
        this.meshes.set(kind, m);
      }
      m.visible = true;
      const P = m.geometry.getAttribute('iP') as THREE.InstancedBufferAttribute, Q = m.geometry.getAttribute('iQ') as THREE.InstancedBufferAttribute;
      const slow = kind === 'monarch' || kind === 'swallowtail';
      list.slice(0, 16).forEach((f, i) => {
        // Out, a pause on the flower, back, a pause.
        const u = f.t < 1 ? f.t : 2 - f.t;
        const e = Math.max(0, Math.min(1, (u - 0.18) / 0.64));
        const s = e * e * (3 - 2 * e);
        const wob = (k: number, w: number) => Math.sin(time * w + f.seed * k) * (slow ? 0.35 : 0.14);
        const lift = Math.sin(s * Math.PI) * (0.45 + f.a.distanceTo(f.b) * 0.2);
        const x = f.a.x + (f.b.x - f.a.x) * s + wob(1.3, slow ? 1.1 : 2.1), z = f.a.z + (f.b.z - f.a.z) * s + wob(2.1, slow ? 0.9 : 1.7), y = f.a.y + (f.b.y - f.a.y) * s + lift + 0.18 + wob(3.7, slow ? 1.6 : 3.1) * 0.6;
        const dir = (f.t < 1 ? 1 : -1) * (f.b.x - f.a.x >= 0 ? 1 : -1);
        P.setXYZW(i, x, y, z, -dir * 0.9 + 0.25 + Math.sin(time * 1.9 + f.seed) * 0.3);
        Q.setXYZW(i, (SIZE[kind] ?? 0.35) * (f.bold ? 1.45 : 1), 1, slow ? 9 : 55, slow ? 0.62 : 0.22);
      });
      m.geometry.instanceCount = Math.min(16, list.length);
      P.needsUpdate = Q.needsUpdate = true;
    }
  }
}
