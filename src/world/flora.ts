// Every plant in the garden, drawn from its growth paintings at its true size for the day.
// A plant is a flat cut-out that turns to face you. Seen by the sun's own camera it turns to face the
// sun instead, so each one throws the shadow its real outline would.
import * as THREE from 'three';
import type { DayNum } from '../domain/dates';
import type { Planted } from '../garden/site';
import { inside, soilDepth, soilOutline, toBed } from '../garden/shapes';
import { sizeOn, type Size } from '../science/growth';
import type { Body } from '../science/body';
import { SPRITES, type Art, type Sheet } from './art';
import { FRAG_PARS, FT, VERT_PARS, shared, withLights } from './paint';

const VERT = /* glsl */ `
  attribute vec3 iPos; attribute vec4 iA, iB, iC, iD;
  uniform vec4 uFrame[4]; uniform vec2 uFoot[4];
  uniform float uTime, uWind; uniform vec3 uSunDir;
  varying vec2 vA, vB; varying vec3 vMix; varying vec4 vTone;
  flat varying vec4 vRa, vRb;
  #ifdef PAINT
    varying vec3 vWorld;
  #endif
  void main() {
    int fa = int(iA.x), fb = int(iB.x);
    float seed = iC.z, r = iC.x, h = max(iC.y, 0.01);
    float m = smoothstep(seed * 0.45, seed * 0.45 + 0.55, iA.w);
    vec2 da = iA.yz, db = iB.yz;
    float sa = uFoot[fa].x, sb = uFoot[fb].x;
    float W = max(da.x * max(sa, 1.0 - sa), db.x * max(sb, 1.0 - sb)) * 2.0 + 0.02;
    float H = max(da.y, db.y);
    float foot = mix(uFoot[fa].y, uFoot[fb].y, m);
    // Springs up when planted.
    float born = iB.w;
    float grow = born <= 0.0 ? 1.0 : 1.0 - exp(-6.0 * born) * cos(11.0 * born);
    float lx = position.x * W * grow, ly = position.y * H * grow;
    float up = position.y;
    vA = vec2(lx / grow * sign(iC.w) / da.x + sa, ly / grow / da.y);
    vB = vec2(lx / grow * sign(iC.w) / db.x + sb, ly / grow / db.y);
    vRa = uFrame[fa]; vRb = uFrame[fb];
    vMix = vec3(m, up * H / max(mix(da.y, db.y, m), 0.01), seed);
    vTone = iD;
    float k = abs(iC.w);
    lx *= k; ly *= k;
    float gust = sin(uTime * 1.1 + iPos.x * 0.55 + iPos.z * 0.35) * 0.6 + sin(uTime * 2.3 + seed * 20.0) * 0.4;
    lx += gust * uWind * 0.022 * up * up * (0.25 + h);

    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    float s = clamp(back.y, 0.0, 1.0), c = sqrt(1.0 - s * s);
    float tall = h / (h + 2.0 * r);
    float squash = mix(1.0, clamp(c / 0.94, 0.3, 1.05), tall);
    vec3 P = iPos + right * lx + camUp * (ly * squash - foot * r * s * 0.8);
    vec3 level = vec3(back.x, 0.0, back.z) / max(length(back.xz), 0.001);
    vec3 Q = iPos + right * lx + level * r * 0.85 + vec3(0.0, h * up + 0.02 + seed * 0.012, 0.0);
    vec4 mvPosition = viewMatrix * vec4(P, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vec4 q = projectionMatrix * viewMatrix * vec4(Q, 1.0);
    gl_Position.z = q.z / q.w * gl_Position.w;
    #ifdef PAINT
      vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
      vec4 worldPosition = vec4(iPos + right * lx * 0.6 + vec3(0.0, h * up, 0.0) + uSunDir * (r * 1.35 + 0.06), 1.0);
      vWorld = P;
      #include <shadowmap_vertex>
    #endif
  }`;

const SAMPLE = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vA, vB; varying vec3 vMix; varying vec4 vTone;
  flat varying vec4 vRa, vRb;
  vec4 one(vec2 p, vec4 r) {
    vec2 q = vec2(mix(r.x, r.y, p.x), mix(r.z, r.w, p.y));
    vec4 t = texture2D(map, q);
    vec2 inside = step(vec2(-0.012), p) * step(p, vec2(1.012));
    t.a *= inside.x * inside.y;
    return t;
  }
  vec4 plant() {
    vec4 a = one(vA, vRa), b = one(vB, vRb);
    float al = mix(a.a, b.a, vMix.x);
    return vec4(mix(a.rgb * a.a, b.rgb * b.a, vMix.x) / max(al, 0.001), al);
  }`;

const PAINT = /* glsl */ `
  ${FRAG_PARS}
  ${SAMPLE}
  varying vec3 vWorld;
  void main() {
    vec4 t = plant();
    float a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0);
    if (a < 0.02) discard;
    vec3 paint = t.rgb * (0.93 + 0.14 * vMix.z);
    // Leaves near the soil sit in their own shade.
    paint *= mix(0.66, 1.0, smoothstep(0.0, 0.42, vMix.y));
    // vTone: x quiet (others step back while you work), y finished and browning, z cold, w ghost
    float l = dot(paint, vec3(0.3, 0.59, 0.11));
    paint = mix(paint, vec3(1.02, 0.74, 0.34) * (l * 0.95 + 0.02), vTone.y * 0.7);
    paint = mix(paint, vec3(0.82, 0.90, 0.96), uSnow * 0.75 * smoothstep(0.45, 1.0, vMix.y));
    float sh = getShadowMask();
    vec3 c = paint * mix(uShade * 1.15, uLight * 1.04, sh);
    float g = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, mix(vec3(g), c, 0.75), vTone.x);
    gl_FragColor = vec4(c, a * (1.0 - vTone.w * 0.35) * (1.0 - vTone.x * 0.55));
    #include <colorspace_fragment>
  }`;

const DEPTH = /* glsl */ `
  #include <common>
  ${SAMPLE}
  void main() {
    if (plant().a < 0.45 || vTone.w > 0.5) discard;
    gl_FragColor = vec4(1.0);
  }`;

/** Stand-ins for a plant whose picture is not in yet. */
const STAND_IN: Record<Body['habit'], string[]> = {
  climber: ['pole-bean', 'cucumber', 'tomato'], upright: ['pepper', 'borage'], bush: ['basil', 'borage'], rosette: ['lettuce'], clump: ['parsley', 'lettuce'],
  sprawler: ['zucchini', 'borage'], mat: ['sweet-alyssum', 'lettuce'], 'tree-form': ['tomato'], 'root-top': ['carrot', 'lettuce'],
};
/** The nearest relative or look-alike, for plants whose own picture is not painted yet. */
const LIKE: Record<string, string> = {
  arugula: 'spinach', 'bok-choy': 'swiss-chard', collards: 'kale', cauliflower: 'broccoli', 'brussels-sprouts': 'kale', kohlrabi: 'kale', turnip: 'radish', parsnip: 'carrot', leek: 'onion', scallion: 'chives',
  'sweet-potato': 'bush-bean', celery: 'parsley', 'chili-pepper': 'pepper', eggplant: 'potato', tomatillo: 'potato', okra: 'sunflower', melon: 'pumpkin', watermelon: 'pumpkin', 'fava-bean': 'bush-bean', asparagus: 'dill', rhubarb: 'swiss-chard', raspberry: 'pole-bean', blueberry: 'basil',
  mint: 'basil', oregano: 'basil', rosemary: 'dill', sage: 'basil', thyme: 'parsley', 'lemon-balm': 'basil', catnip: 'basil', fennel: 'dill', hyssop: 'borage',
  calendula: 'marigold', cosmos: 'zinnia', 'bee-balm': 'zinnia', echinacea: 'zinnia', 'black-eyed-susan': 'sunflower', yarrow: 'dill', lavender: 'borage', phacelia: 'borage', buckwheat: 'sweet-alyssum', 'crimson-clover': 'zinnia', snapdragon: 'zinnia', 'sweet-pea': 'pea', chamomile: 'sweet-alyssum',
};
export function sheetFor(id: string, body: Body): { id: string; sheet: Sheet } {
  if (SPRITES[id]) return { id, sheet: SPRITES[id] };
  const like = LIKE[id];
  if (like && SPRITES[like]) return { id: like, sheet: SPRITES[like] };
  for (const s of STAND_IN[body.habit]) if (SPRITES[s]) return { id: s, sheet: SPRITES[s] };
  return { id: 'borage', sheet: SPRITES.borage! };
}

/** Width and height in feet of one growth picture, for a plant of this size. */
function dims(sheet: Sheet, frame: number, size: Size): [number, number] {
  const f = sheet.frames[frame]!;
  const tall = (size.h * 0.94 + size.r * 0.42) * FT;
  const wide = (2 * size.r * FT) / f.ar;
  const H = Math.min(tall * 1.4, Math.max(tall * 0.72, Math.sqrt(tall * wide)));
  const an = Math.min(1.16, Math.max(0.86, Math.pow(tall / wide, 0.35)));
  return [(H * f.ar) / Math.sqrt(an), H * Math.sqrt(an)];
}
/** A pumpkin is not one big clump. It is a middle and the vines that ran out from it: offsets and sizes as shares of its reach. */
const RUNS: readonly (readonly [number, number, number])[] = [[0, 0, 0.6], [0.56, 0.16, 0.48], [-0.54, 0.3, 0.5], [0.16, -0.5, 0.44], [-0.1, 0.62, 0.46]];
const sprawls = (b: Body) => b.habit === 'sprawler' && b.spreadIn >= 60;
function frameOf(stage: number): number {
  return stage < 0.62 ? 0 : stage < 1.6 ? 1 : stage < 2.85 ? 2 : 3;
}
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export interface FloraState {
  /** Plantings that step back while another is being worked on, or while they hide it. */
  quiet: ReadonlySet<string>;
  ghost: Set<string>;
}

interface Batch {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  attr: { iPos: THREE.InstancedBufferAttribute; iA: THREE.InstancedBufferAttribute; iB: THREE.InstancedBufferAttribute; iC: THREE.InstancedBufferAttribute; iD: THREE.InstancedBufferAttribute };
  cap: number;
  sheet: Sheet;
}
interface Mood { frame: number; prev: number; mix: number; born: number; quiet: number; wait: number }

export class Flora {
  readonly group = new THREE.Group();
  private batches = new Map<string, Batch>();
  private moods = new Map<string, Mood>();
  private plants: Planted[] = [];
  private day: DayNum = 0;
  private dirty = true;
  state: FloraState = { quiet: new Set(), ghost: new Set() };
  /** Set by the first garden, so that opening a saved garden does not pop every plant. */
  private settled = false;

  constructor(private art: Art) {}

  set(plants: Planted[], day: DayNum): void {
    const ids = new Set(plants.map((p) => p.planting.id));
    for (const id of this.moods.keys()) if (!ids.has(id)) this.moods.delete(id);
    this.plants = plants;
    this.day = day;
    this.dirty = true;
  }

  touch(): void { this.dirty = true; }

  /** Returns true while anything is still moving. */
  step(dt: number): boolean {
    let moving = false;
    for (const m of this.moods.values()) {
      if (m.mix < 1) { m.mix = Math.min(1, m.mix + dt * 2.4); moving = true; }
      if (m.wait > 0) { m.wait -= dt; moving = true; } else if (m.born > 0) { m.born += dt; if (m.born > 1.1) m.born = 0; moving = true; }
    }
    const q = this.state.quiet;
    for (const p of this.plants) {
      const m = this.moods.get(p.planting.id);
      if (!m) continue;
      const want = q.has(p.planting.id) ? 1 : 0;
      if (Math.abs(m.quiet - want) > 0.004) { m.quiet += (want - m.quiet) * Math.min(1, dt * 9); moving = true; } else m.quiet = want;
    }
    if (moving || this.dirty) this.write();
    return moving;
  }

  private batch(id: string, sheet: Sheet, need: number): Batch {
    let b = this.batches.get(id);
    if (b && b.cap >= need) return b;
    if (b) { this.group.remove(b.mesh); b.mesh.geometry.dispose(); }
    const cap = Math.max(32, Math.ceil(need * 1.5));
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    const mk = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage);
    const attr = { iPos: mk(3), iA: mk(4), iB: mk(4), iC: mk(4), iD: mk(4) };
    for (const [k, a] of Object.entries(attr)) g.setAttribute(k, a);
    const map = this.art.sheet(id);
    const own = {
      map: { value: map },
      uFrame: { value: sheet.frames.map((f) => new THREE.Vector4(f.u[0], f.u[1], f.v[0], f.v[1])) },
      uFoot: { value: sheet.frames.map((f) => new THREE.Vector2(f.stem, f.foot)) },
      uSunDir: shared.uSun,
    };
    const mat = b?.mesh.material ?? new THREE.ShaderMaterial({
      lights: true, uniforms: withLights(own), defines: { PAINT: 1 }, vertexShader: VERT_PARS + VERT, fragmentShader: PAINT, side: THREE.DoubleSide, alphaToCoverage: true,
      // Coverage comes from alpha, but the picture itself must stay opaque.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.customDepthMaterial = b?.mesh.customDepthMaterial ?? new THREE.ShaderMaterial({
      uniforms: { ...own, uTime: shared.uTime, uWind: shared.uWind }, vertexShader: VERT, fragmentShader: DEPTH, side: THREE.DoubleSide,
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    b = { mesh, attr, cap, sheet };
    this.batches.set(id, b);
    return b;
  }

  private write(): void {
    this.dirty = false;
    const by = new Map<string, { sheet: Sheet; list: Planted[]; n: number }>();
    for (const p of this.plants) {
      const s = sheetFor(p.crop.id, p.crop.body);
      let e = by.get(s.id);
      if (!e) by.set(s.id, (e = { sheet: s.sheet, list: [], n: 0 }));
      e.list.push(p);
      e.n += p.at.length * (sprawls(p.crop.body) ? RUNS.length : 1);
    }
    // A bed planted all at once comes up one plant after another.
    const fresh = this.settled ? this.plants.filter((p) => !this.moods.has(p.planting.id)).map((p) => p.planting.id) : [];
    const turn = new Map(fresh.length > 2 ? fresh.map((id, i) => [id, Math.min(i * 0.06, 2)]) : []);
    for (const [id, b] of this.batches) if (!by.has(id)) b.mesh.geometry.instanceCount = 0;
    for (const [id, e] of by) {
      const b = this.batch(id, e.sheet, e.n);
      const { iPos, iA, iB, iC, iD } = b.attr;
      let n = 0;
      for (const p of e.list) {
        const size = sizeOn(p.crop.body, p.life, this.day);
        const key = p.planting.id;
        const f = frameOf(size.stage);
        let m = this.moods.get(key);
        if (!m) this.moods.set(key, (m = { frame: f, prev: f, mix: 1, born: this.settled ? 0.001 : 0, quiet: 0, wait: turn.get(key) ?? 0 }));
        if (size.h <= 0) { m.frame = m.prev = 0; m.mix = 1; continue; }
        if (m.frame !== f) { m.prev = m.frame; m.frame = f; m.mix = 0; }
        const [aw, ah] = dims(e.sheet, m.prev, size);
        const [bw, bh] = dims(e.sheet, m.frame, size);
        const y = soilDepth(p.bed) * FT;
        const ghost = this.state.ghost.has(key) ? 1 : 0;
        const brown = Math.max(0, Math.min(1, size.stage - 3.25));
        const loose = p.at.length > 1 ? Math.min(1.5, p.spacing * 0.16) : 0, vary = p.at.length > 3 ? 0.36 : 0.18;
        const runs = sprawls(p.crop.body);
        if (runs) {
          const poly = soilOutline(p.bed);
          p.at.forEach(([x, z], i) => {
            const spin = hash(x * 2.1 + z * 4.7 + i) * 6.283, flip = hash(x + z * 3.1 + i) > 0.5 ? 1 : -1;
            RUNS.forEach(([ox, oz, k], j) => {
              const c = Math.cos(spin), d = Math.sin(spin), rx = ox * flip * size.r, rz = oz * size.r;
              const px = x + rx * c - rz * d, pz = z + rx * d + rz * c;
              // Runners come after the middle, and hang over the side onto the grass.
              const part = j === 0 ? 1 : Math.max(0, Math.min(1, (size.g - 0.25) / 0.45));
              const s1 = hash(px * 3.7 + pz * 1.3 + j), s2 = hash(px * 1.9 - pz * 2.3 + j * 3);
              const on = j === 0 || inside(poly, ...toBed(p.bed, px, pz));
              iPos.setXYZ(n, px * FT, on ? y : 0, pz * FT);
              iA.setXYZW(n, m.prev, aw * k * part, ah * k * part, m.mix);
              iB.setXYZW(n, m.frame, bw * k * part, bh * k * part, m.born > 0 ? Math.max(0.0001, m.born - s1 * 0.12) : 0);
              iC.setXYZW(n, size.r * k * part * FT, size.h * part * FT, s1, (s2 > 0.5 ? 1 : -1) * (0.91 + 0.18 * s2));
              iD.setXYZW(n, m.quiet, brown, 0, ghost);
              n++;
            });
          });
          continue;
        }
        const at = new Set(p.at.length > 8 ? p.at.map(([x, z]) => `${Math.round(x)},${Math.round(z)}`) : []);
        p.at.forEach(([x, z], i) => {
          const s1 = hash(x * 3.7 + z * 1.3 + i), s2 = hash(x * 1.9 - z * 2.3 + i * 3);
          iPos.setXYZ(n, (x + (s1 - 0.5) * 2 * loose) * FT, y, (z + (s2 - 0.5) * 2 * loose) * FT);
          iA.setXYZW(n, m.prev, aw, ah, m.mix);
          iB.setXYZW(n, m.frame, bw, bh, m.born > 0 ? Math.max(0.0001, m.born - s1 * 0.12) : 0);
          // A patch is fuller in the middle than at its rim, and no two stand the same height.
          const rim = p.at.length > 8 && at.has(`${Math.round(x + p.spacing)},${Math.round(z)}`) && at.has(`${Math.round(x - p.spacing)},${Math.round(z)}`) ? 1 : p.at.length > 8 ? 0.84 : 1;
          iC.setXYZW(n, size.r * FT, size.h * FT, s1, (s2 > 0.5 ? 1 : -1) * rim * (1 - vary / 2 + vary * ((s2 * 7.3) % 1)) * (1 + (p.at.length > 8 ? 0.09 * Math.sin(x * 0.55 + z * 0.31) : 0)));
          iD.setXYZW(n, m.quiet, brown, 0, ghost);
          n++;
        });
      }
      b.mesh.geometry.instanceCount = n;
      for (const a of Object.values(b.attr)) a.needsUpdate = true;
    }
    this.settled = this.settled || this.plants.length > 0;
  }

  settle(): void { this.settled = true; }
}
