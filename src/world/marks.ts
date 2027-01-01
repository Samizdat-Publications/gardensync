// Chalk marks on the garden: the circle a plant will fill, the outline of what is selected, guide
// lines, and the wash over the soil that shows where a plant would do well.
import * as THREE from 'three';
import { outline, soilDepth, type Pt } from '../garden/shapes';
import type { Bed, Prop } from '../garden/model';
import { FT, shared } from './paint';

/** One label in the soil: where, how deep the soil is, and the color its top is dipped in. */
export interface Label { x: number; y: number; h: number; color: THREE.Color; seed: number }
export const DIP = { vegetable: new THREE.Color('#3f8a39'), herb: new THREE.Color('#7fae3a'), fruit: new THREE.Color('#c81e4a'), flower: new THREE.Color('#e08f0e') };
/** A dibbled hole: darker, damper soil. */
export const HOLE = new THREE.Color('#1d120b');
export const CHALK = { white: new THREE.Color('#f4f7f2'), good: new THREE.Color('#b9ec6a'), no: new THREE.Color('#ff3d63'), sun: new THREE.Color('#ffd35a') };

const ring = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  uniforms: { uNoise: shared.uNoise, uTime: shared.uTime },
  vertexShader: /* glsl */ `
    attribute vec4 iA; attribute vec4 iC; varying vec2 vP; varying vec4 vC; varying float vR; varying vec2 vW;
    void main() {
      vP = position.xy * 2.1; vC = iC; vR = iA.w;
      vec3 w = vec3(iA.x + vP.x * iA.w, iA.y, iA.z + vP.y * iA.w);
      vW = w.xz;
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise; varying vec2 vP; varying vec4 vC; varying float vR; varying vec2 vW;
    void main() {
      float d = length(vP);
      vec4 n = texture2D(uNoise, vW * 1.7);
      float px = fwidth(d);
      float half_ = max(0.028 / max(vR, 0.05), px * 1.1);
      float line = 1.0 - smoothstep(half_ * 0.6, half_ * 1.5, abs(d - 0.985 + (n.r - 0.5) * 0.025));
      line *= 0.62 + 0.5 * n.g;
      float fill = (1.0 - smoothstep(0.96, 1.0, d)) * (0.55 + 0.6 * n.b);
      float a = max(line * min(1.0, vC.a * 1.0), fill * max(0.0, vC.a - 1.0));
      // A dibbled hole is a soft dip, not a drawn circle.
      if (vR < 0.22) a = (1.0 - smoothstep(0.35, 1.0, d + (n.r - 0.5) * 0.3)) * 0.78;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vC.rgb, a);
      #include <colorspace_fragment>
    }`,
});

const stroke = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide,
  uniforms: { uNoise: shared.uNoise, uColor: { value: CHALK.white.clone() }, uAlpha: { value: 1 }, uDash: { value: 0 } },
  vertexShader: /* glsl */ `
    attribute vec2 side; varying vec2 vS; varying vec2 vW;
    void main() { vS = side; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise; uniform vec3 uColor; uniform float uAlpha, uDash; varying vec2 vS; varying vec2 vW;
    void main() {
      vec4 n = texture2D(uNoise, vW * 1.3);
      float a = 1.0 - smoothstep(0.5, 1.0, abs(vS.x) + (n.r - 0.5) * 0.5);
      a *= 0.6 + 0.55 * n.g;
      if (uDash > 0.0) a *= step(0.45, fract(vS.y / uDash));
      a *= uAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(uColor, a);
      #include <colorspace_fragment>
    }`,
});

/** A flat wooden stick, 6 inches showing, rounded at the top. */
function labelGeometry(): THREE.BufferGeometry {
  const w = 0.055, h = 0.52, s = new THREE.Shape();
  s.moveTo(-w * 0.8, -0.1); s.lineTo(w * 0.8, -0.1); s.lineTo(w, h - 0.03); s.quadraticCurveTo(w, h, 0, h); s.quadraticCurveTo(-w, h, -w, h - 0.03); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -0.007);
}
const labelMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uNoise: shared.uNoise, uSun: shared.uSun, uLight: shared.uLight, uShade: shared.uShade },
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec3 vP; varying vec3 vDip; varying float vS;
    void main() {
      vP = position; vDip = instanceColor; vS = instanceMatrix[3].x + instanceMatrix[3].z * 3.1;
      vN = normalize(mat3(instanceMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise; uniform vec3 uSun, uLight, uShade; varying vec3 vN; varying vec3 vP; varying vec3 vDip; varying float vS;
    void main() {
      float grain = texture2D(uNoise, vec2(vP.x * 5.0 + vS, vP.y * 0.35)).g;
      vec3 wood = mix(vec3(0.62, 0.42, 0.22), vec3(0.78, 0.60, 0.37), grain);
      float dip = smoothstep(0.355, 0.365, vP.y + (grain - 0.5) * 0.02);
      vec3 c = mix(wood, vDip, dip) * mix(0.5, 1.0, smoothstep(0.0, 0.12, vP.y));
      c *= mix(uShade * 1.1, uLight, 0.35 + 0.65 * max(dot(vN, uSun), 0.0));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
});

/** A ribbon along points given in feet: [x, y, z]. */
function ribbon(pts: [number, number, number][], width: number, closed: boolean): THREE.BufferGeometry {
  const pos: number[] = [], side: number[] = [], idx: number[] = [];
  const n = pts.length;
  let run = 0;
  const m = closed ? n + 1 : n;
  for (let i = 0; i < m; i++) {
    const p = pts[i % n]!;
    const a = closed ? pts[(i + n - 1) % n]! : pts[Math.max(0, i - 1)]!;
    const b = closed ? pts[(i + 1) % n]! : pts[Math.min(n - 1, i + 1)]!;
    const d1x = p[0] - a[0], d1z = p[2] - a[2], l1 = Math.hypot(d1x, d1z) || 1;
    const d2x = b[0] - p[0], d2z = b[2] - p[2], l2 = Math.hypot(d2x, d2z) || 1;
    let nx = -(d1z / l1 + d2z / l2), nz = d1x / l1 + d2x / l2;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl; nz /= nl;
    const miter = Math.min(2, 1 / Math.max(0.5, Math.abs((nx * -d2z + nz * d2x) / l2) || 1));
    const w = (width / 2) * miter;
    pos.push(p[0] + nx * w, p[1], p[2] + nz * w, p[0] - nx * w, p[1], p[2] - nz * w);
    side.push(1, run, -1, run);
    if (i < m - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    run += Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 2));
  g.setIndex(idx);
  return g;
}

export interface Ring { x: number; y: number; h: number; r: number; color: THREE.Color; /** Up to 1 is line strength; above 1 adds that much fill. */ a: number }

export class Marks {
  readonly group = new THREE.Group();
  private rings: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private cap = 256;
  private pick = new THREE.Mesh(new THREE.BufferGeometry(), stroke());
  private guides = new THREE.Mesh(new THREE.BufferGeometry(), stroke());
  constructor() {
    this.rings = this.makeRings();
    this.pick.visible = this.guides.visible = false;
    this.guides.material.uniforms.uDash!.value = 0.35;
    this.group.add(this.rings, this.pick, this.guides);
    for (const m of this.group.children) { m.renderOrder = 2; m.frustumCulled = false; }
  }
  private labels: THREE.InstancedMesh | null = null;
  /** Wooden labels for what is planned but not in the ground yet. */
  setLabels(list: Label[]): void {
    if (!this.labels || this.labels.instanceMatrix.count < list.length) {
      if (this.labels) { this.group.remove(this.labels); this.labels.dispose(); }
      else if (!list.length) return;
      const g = this.labelShape ??= labelGeometry();
      this.labels = new THREE.InstancedMesh(g, this.labelPaint ??= labelMaterial(), Math.max(48, list.length * 2));
      this.labels.frustumCulled = false;
      this.labels.castShadow = true;
      this.group.add(this.labels);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    list.forEach((l, i) => {
      const r = (k: number) => { const v = Math.sin(l.seed * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v) - 0.5; };
      e.set(-0.1 + r(1) * 0.16, r(2) * 0.5, r(3) * 0.2);
      m.compose(at.set(l.x * FT, l.h * FT, l.y * FT), q.setFromEuler(e), one);
      this.labels!.setMatrixAt(i, m);
      this.labels!.setColorAt(i, l.color);
    });
    this.labels.count = list.length;
    this.labels.instanceMatrix.needsUpdate = true;
    if (this.labels.instanceColor) this.labels.instanceColor.needsUpdate = true;
  }
  private labelShape: THREE.BufferGeometry | null = null;
  private labelPaint: THREE.ShaderMaterial | null = null;
  private makeRings(): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
    const g = new THREE.InstancedBufferGeometry();
    const b = new THREE.PlaneGeometry(1, 1);
    g.index = b.index;
    g.setAttribute('position', b.getAttribute('position'));
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4));
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4));
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, this.rings?.material ?? ring());
    m.material.side = THREE.DoubleSide;
    m.renderOrder = 2;
    m.frustumCulled = false;
    return m;
  }
  setRings(list: Ring[]): void {
    if (list.length > this.cap) {
      this.cap = list.length * 2;
      this.group.remove(this.rings);
      this.rings.geometry.dispose();
      this.rings = this.makeRings();
      this.group.add(this.rings);
    }
    const A = this.rings.geometry.getAttribute('iA') as THREE.InstancedBufferAttribute;
    const C = this.rings.geometry.getAttribute('iC') as THREE.InstancedBufferAttribute;
    list.forEach((r, i) => {
      A.setXYZW(i, r.x * FT, r.h * FT + 0.015, r.y * FT, r.r * FT);
      C.setXYZW(i, r.color.r, r.color.g, r.color.b, r.a);
    });
    this.rings.geometry.instanceCount = list.length;
    A.needsUpdate = C.needsUpdate = true;
  }
  private sketch: THREE.Group | null = null;
  /** An empty yard: an 8 by 4 foot bed chalked on the grass, and a watering can waiting beside it. */
  invite(on: boolean, can: () => THREE.Texture): void {
    if (!on) { if (this.sketch) this.sketch.visible = false; return; }
    if (!this.sketch) {
      this.sketch = new THREE.Group();
      const line = new THREE.Mesh(ribbon([[-4, 0.03, -2], [4, 0.03, -2], [4, 0.03, 2], [-4, 0.03, 2]], 0.16, true), stroke());
      line.material.uniforms.uDash!.value = 0.9;
      line.renderOrder = 2;
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: can(), alphaTest: 0.4 }));
      m.center.set(0.5, 0.04);
      m.scale.set(1.5, 1.5, 1);
      m.position.set(4.9, 0, 1.3);
      this.sketch.add(line, m);
      this.group.add(this.sketch);
    }
    this.sketch.visible = true;
  }
  /** A chalk line round the thing being worked on: along the rim of a bed, on the ground round anything else. */
  outline(t: Bed | Prop | null, color: THREE.Color = CHALK.white): void {
    this.pick.visible = t !== null;
    if (!t) return;
    const pad = t.kind === 'bed' ? -0.9 : -2.6, y0 = t.kind === 'bed' ? t.h * FT + 0.03 : 0.05;
    const pts: Pt[] = t.kind === 'bed' ? outline(t, pad) : [[-t.w / 2 + pad, -t.l / 2 + pad], [t.w / 2 - pad, -t.l / 2 + pad], [t.w / 2 - pad, t.l / 2 - pad], [-t.w / 2 + pad, t.l / 2 - pad]];
    this.pick.geometry.dispose();
    this.pick.geometry = ribbon(pts.map(([x, y]) => [x * FT, y0, y * FT]), 0.13, true);
    this.pick.position.set(t.x * FT, 0, t.y * FT);
    this.pick.rotation.y = (-t.rot * Math.PI) / 180;
    (this.pick.material.uniforms.uColor!.value as THREE.Color).copy(color);
  }
  /** Dashed lines on a bed's soil showing what a plant has lined up with. Bed inches. */
  guide(bed: Bed | null, lines: { axis: 'x' | 'y'; at: number }[]): void {
    this.guides.visible = bed !== null && lines.length > 0;
    if (!bed || !lines.length) return;
    const l = lines[0]!;
    const h = soilDepth(bed) * FT + 0.02;
    const pts: [number, number, number][] = l.axis === 'x' ? [[l.at * FT, h, (-bed.l / 2 + 2) * FT], [l.at * FT, h, (bed.l / 2 - 2) * FT]] : [[(-bed.w / 2 + 2) * FT, h, l.at * FT], [(bed.w / 2 - 2) * FT, h, l.at * FT]];
    this.guides.geometry.dispose();
    this.guides.geometry = ribbon(pts, 0.06, false);
    this.guides.position.set(bed.x * FT, 0, bed.y * FT);
    this.guides.rotation.y = (-bed.rot * Math.PI) / 180;
  }
}

/** Turns a grid of answers into a wash for one bed's soil. */
export function washTexture(nx: number, ny: number, color: (i: number) => [number, number, number, number]): THREE.DataTexture {
  const d = new Uint8Array(nx * ny * 4);
  for (let i = 0; i < nx * ny; i++) {
    const [r, g, b, a] = color(i);
    d[i * 4] = r * 255; d[i * 4 + 1] = g * 255; d[i * 4 + 2] = b * 255; d[i * 4 + 3] = a * 255;
  }
  const t = new THREE.DataTexture(d, nx, ny, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
