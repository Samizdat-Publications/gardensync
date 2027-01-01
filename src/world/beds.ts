// Beds, tanks, pots and bags as real solids, to the inch. Walls are built by sweeping the outline, so
// any shape the gardener draws gets boards, staves or corrugated steel that run the right way.
import * as THREE from 'three';
import { BufferGeometryUtils } from './three-extras';
import type { Bed, Material } from '../garden/model';
import { outline, boxDepth, soilDepth, WALL, type Pt } from '../garden/shapes';
import { FT, soilSurface, surface } from './paint';
import type { Art } from './art';

interface Skin {
  tex: string;
  /** Feet covered by one repeat, along and up. */
  u: number;
  v: number;
  tint?: string;
  rim: 'board' | 'roll' | 'lip' | 'fold' | 'flat' | 'none';
  /** Bottom size as a share of the top. */
  taper?: number;
}
const SKIN: Record<Material, Skin> = {
  cedar: { tex: 'cedar', u: 3, v: 22 / 12, rim: 'board' },
  weathered: { tex: 'weathered', u: 3, v: 22 / 12, rim: 'board' },
  painted: { tex: 'painted', u: 3, v: 22 / 12, rim: 'board' },
  galvanized: { tex: 'galvanized', u: 2.4, v: 2, rim: 'roll' },
  corrugated: { tex: 'corrugated', u: 2, v: 2, rim: 'roll' },
  block: { tex: 'block', u: 3.2, v: 2.6, rim: 'flat' },
  brick: { tex: 'brick', u: 2, v: 1.6, tint: '#b8563c', rim: 'flat' },
  stone: { tex: 'stone', u: 2.6, v: 2.6, rim: 'flat' },
  terracotta: { tex: 'terracotta', u: 1.6, v: 1.6, rim: 'lip', taper: 0.72 },
  glazed: { tex: 'painted', u: 1.6, v: 1.6, tint: '#2f5f9e', rim: 'lip', taper: 0.76 },
  plastic: { tex: 'painted', u: 9, v: 30, tint: '#5f6a58', rim: 'lip', taper: 0.84 },
  bucket: { tex: 'painted', u: 9, v: 30, tint: '#ffffff', rim: 'lip', taper: 0.86 },
  fabric: { tex: 'fabric', u: 1.4, v: 1.4, rim: 'fold', taper: 0.96 },
  barrel: { tex: 'weathered', u: 22 / 12, v: 3, tint: '#b99a78', rim: 'flat', taper: 0.84 },
  mound: { tex: 'soil', u: 2, v: 2, rim: 'none', taper: 1.06 },
};
const ROUND = new Set(['round', 'oval', 'pill', 'keyhole']);

/** Walls from an outline: `at(t)` scales the outline at height share t. Smooth normals on curves. */
function sweep(pts: Pt[], y0: number, y1: number, s0: number, s1: number, skin: Skin, smooth: boolean, flip = false): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = pts.length;
  let run = 0;
  const area = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % n]![1] - pts[(i + 1) % n]![0] * p[1], 0);
  const sign = (area > 0 ? 1 : -1) * (flip ? -1 : 1);
  const edgeN = (i: number): [number, number] => {
    const [ax, ay] = pts[i]!, [bx, by] = pts[(i + 1) % n]!;
    const d = Math.hypot(bx - ax, by - ay) || 1;
    return [((by - ay) / d) * sign, (-(bx - ax) / d) * sign];
  };
  const turns = skin.tex === 'weathered' && skin.v === 3; // staves stand upright
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * FT;
    const e = edgeN(i);
    const na = smooth ? avg(edgeN((i + n - 1) % n), e) : e;
    const nb = smooth ? avg(e, edgeN((i + 1) % n)) : e;
    // Each straight board starts at its own place in the grain.
    const off = smooth ? 0 : (i * 0.37) % 1;
    const k = pos.length / 3;
    for (const [p, q, d] of [[a, na, run], [b, nb, run + len]] as const)
      for (const [y, s] of [[y0, s0], [y1, s1]] as const) {
        pos.push(p[0] * FT * s, y * FT, p[1] * FT * s);
        nor.push(q[0], (s1 < s0 ? 0.15 : s1 > s0 ? -0.12 : 0), q[1]);
        const along = d / skin.u + off, up = (y * FT) / skin.v;
        if (turns) uv.push(up, along);
        else uv.push(along, up);
      }
    if (sign > 0) idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    else idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
    run += len;
  }
  return geo(pos, nor, uv, idx);
}
function avg(a: [number, number], b: [number, number]): [number, number] {
  const x = a[0] + b[0], y = a[1] + b[1], d = Math.hypot(x, y) || 1;
  return [x / d, y / d];
}
function geo(pos: number[], nor: number[], uv: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Flat ring between two outlines: the top of the boards. Grain follows each side. */
function cap(outer: Pt[], inner: Pt[], y: number, skin: Skin): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = outer.length;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = outer[i]!, b = outer[(i + 1) % n]!, c = inner[i]!, d = inner[(i + 1) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * FT;
    const k = pos.length / 3;
    for (const [p, u, v] of [[a, run, 0.02], [b, run + len, 0.02], [c, run, 0.02 + 1.5 / 22], [d, run + len, 0.02 + 1.5 / 22]] as const) {
      pos.push(p[0] * FT, y * FT, p[1] * FT);
      nor.push(0, 1, 0);
      uv.push(u / skin.u + i * 0.29, v);
    }
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    if (up) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    else idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    run += len;
  }
  return geo(pos, nor, uv, idx);
}

/** A rolled steel rim or rope: a small tube that follows the outline exactly. */
function tube(pts: Pt[], y: number, r: number): THREE.BufferGeometry {
  const n = pts.length, K = 7;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n]!, a = pts[(i + n - 1) % n]!, b = pts[(i + 1) % n]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    for (let k = 0; k <= K; k++) {
      const t = (k / K) * Math.PI * 2;
      const nx = (dy / d) * Math.cos(t), nz = (-dx / d) * Math.cos(t), ny = Math.sin(t);
      pos.push((p[0] + nx * r) * FT, (y + ny * r) * FT, (p[1] + nz * r) * FT);
      nor.push(nx, ny, nz);
      uv.push(run, k / K / 4);
      if (i < n && k < K) { const o = i * (K + 1) + k; idx.push(o, o + 1, o + K + 1, o + 1, o + K + 2, o + K + 1); }
    }
    run += Math.hypot(b[0] - p[0], b[1] - p[1]) * FT;
  }
  return geo(pos, nor, uv, idx);
}

function soilGeometry(pts: Pt[]): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * FT, -y * FT)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  // A ring just inside the wall lets the soil darken where it meets the boards.
  const inner = pts.map(([x, y]) => [x * 0.94, y * 0.94] as Pt);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], edge: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (const [p, e] of [[pts[i]!, 0], [inner[i]!, 1]] as const) {
      pos.push(p[0] * FT, 0.004, p[1] * FT); nor.push(0, 1, 0); uv.push(0, 0); edge.push(e);
    }
    const a = i * 2, b = ((i + 1) % n) * 2;
    const area = (pts[(i + 1) % n]![0] - pts[i]![0]) * (inner[i]![1] - pts[i]![1]) - (pts[(i + 1) % n]![1] - pts[i]![1]) * (inner[i]![0] - pts[i]![0]);
    if (area < 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
    else idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const ring = geo(pos, nor, uv, idx);
  ring.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count).fill(1), 1));
  return BufferGeometryUtils.mergeGeometries([g, ring])!;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, skin: Skin): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w * FT, h * FT, d * FT).translate(x * FT, y * FT, z * FT);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * h * FT) / skin.u + 0.13, (uv.getX(i) * w * FT) / skin.v);
  return g;
}

export interface BedMesh {
  group: THREE.Group;
  soil: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  key: string;
}

export function bedKey(b: Bed): string {
  return [b.shape, b.w, b.l, b.h, b.arm ?? '', b.material, b.color ?? '', b.name, b.preset].join('|');
}

/** Letters painted on the front board, like a stencil and a little paint. */
function sign(b: Bed, art: Art): THREE.Mesh | null {
  if (b.h < 6 || b.w < 24 || b.material === 'mound' || (ROUND.has(b.shape) && b.w - b.l < 20)) return null;
  const flat = b.shape === 'pill' ? b.w - b.l : b.w;
  // As tall as the board takes, so it can be read from across the yard. A tank only has the strip above its ridge.
  const metal = b.material === 'galvanized' || b.material === 'corrugated';
  const H = metal ? Math.min(6.6, b.h * 0.42) : Math.min(8.4, b.h * 0.72);
  const c = document.createElement('canvas');
  const px = 22;
  const g = c.getContext('2d')!;
  const big = `700 ${H * 0.8 * px}px ${art.signFont}`;
  g.font = big;
  const total = g.measureText(b.name).width;
  const k = Math.min(1, (flat * 0.88 * px) / total);
  c.width = Math.ceil(total * k) + 8;
  c.height = Math.ceil(H * px);
  g.scale(k, k);
  g.textBaseline = 'middle';
  const dark = b.material === 'painted' || b.material === 'block';
  g.fillStyle = dark ? 'rgba(28,40,38,.9)' : 'rgba(252,249,238,.96)';
  g.font = big;
  // Metal is too pale for white and too dark for black, so its letters get an edge.
  if (metal) { g.lineWidth = H * px * 0.16; g.lineJoin = 'round'; g.strokeStyle = 'rgba(23,51,45,.72)'; g.strokeText(b.name, 4, c.height / 2 / k); }
  g.fillText(b.name, 4, c.height / 2 / k);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry((c.width / px) * FT, (c.height / px) * FT),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  // Tanks have a ridge round the middle; the name goes above it.
  m.position.set(0, b.h * (metal ? 0.7 : 0.5) * FT, (b.l / 2) * FT + 0.012);
  m.name = 'sign';
  return m;
}

export function buildBed(b: Bed, art: Art): BedMesh {
  const group = new THREE.Group();
  const skin = SKIN[b.material];
  const smooth = ROUND.has(b.shape);
  const t = WALL[b.material];
  const outer = outline(b);
  const inner = outline(b, t);
  const map = art.tex(skin.tex);
  const tint = b.color ?? skin.tint;
  const mat = surface({ map, ...(tint ? { tint } : {}), ground: Math.min(0.6, (b.h * FT) / 2) });
  const both = surface({ map, ...(tint ? { tint } : {}), side: THREE.DoubleSide, ground: 0.2 });
  const parts: THREE.BufferGeometry[] = [];
  const table = b.preset === 'table-bed';
  const y0 = table ? b.h - boxDepth(b) : 0;
  const top = b.h;
  const taper = skin.taper ?? 1;
  const soilY = b.material === 'mound' ? Math.max(0.6, b.h) : soilDepth(b);
  const add = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; group.add(m); return m; };

  if (b.material === 'mound') {
    parts.push(sweep(outline(b), 0, soilY, 1, Math.max(0.8, 1 - (soilY * 1.1) / Math.min(b.w, b.l)), skin, smooth));
  } else {
    parts.push(sweep(outer, y0, top, taper, 1, skin, smooth));
    // Inside face, only the strip above the soil.
    parts.push(sweep(inner, soilY - 0.5, top, 1, 1, skin, smooth, true));
  }
  if (skin.rim === 'board' || skin.rim === 'flat') parts.push(cap(outer, inner, top, skin));

  if (skin.rim === 'board' && !smooth) {
    // Corner posts inside the boards, and a cap board line where two courses meet is in the paint itself.
    const post = 3.2;
    const n = inner.length;
    for (let i = 0; i < n; i++) {
      const p = inner[i]!, a = inner[(i + n - 1) % n]!, c = inner[(i + 1) % n]!;
      const ux = a[0] - p[0], uy = a[1] - p[1], vx = c[0] - p[0], vy = c[1] - p[1];
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (ux * vy - uy * vx === 0) continue;
      const bx = ux / lu + vx / lv, by = uy / lu + vy / lv;
      const px = p[0] + bx * (post / 2), py = p[1] + by * (post / 2);
      parts.push(box(post, 2.2, post, px, top - 1.1 + 0.05, py, skin));
    }
  }
  if (table) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) parts.push(box(3, b.h - 4, 3, sx * (b.w / 2 - 1.6), (b.h - 4) / 2, sy * (b.l / 2 - 1.6), skin));
    parts.push(box(b.w - 3, 3, 1.4, 0, 9, b.l / 2 - 2, skin), box(b.w - 3, 3, 1.4, 0, 9, -b.l / 2 + 2, skin));
  }
  add(new THREE.Mesh(BufferGeometryUtils.mergeGeometries(parts.map(plain))!, mat));

  if (skin.rim === 'roll') add(new THREE.Mesh(tube(outline(b, -0.1), top, 0.62), surface({ map, tint: tint ?? '#e8ecee', ground: 0.1, side: THREE.DoubleSide })));
  if (skin.rim === 'lip') {
    const lipH = b.material === 'bucket' ? 1.6 : Math.max(1, b.h * 0.15);
    const fat = outline(b, b.material === 'bucket' ? -0.35 : -0.5);
    add(new THREE.Mesh(BufferGeometryUtils.mergeGeometries([sweep(fat, top - lipH, top, 1, 1, skin, true), cap(fat, inner, top, skin)].map(plain))!, mat));
    if (b.material === 'bucket') {
      const r = (b.w / 2 + 0.5) * FT;
      const wire = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 5, 30, Math.PI), new THREE.MeshBasicMaterial({ color: '#8b9296' }));
      wire.rotation.set(Math.PI * 0.72, 0, 0);
      wire.position.y = (top - 2) * FT;
      wire.castShadow = true;
      group.add(wire);
    }
  }
  if (skin.rim === 'fold') {
    add(new THREE.Mesh(tube(outline(b, -0.05), top, 0.42), surface({ map, ground: 0.1, side: THREE.DoubleSide })));
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(2.4 * FT, 0.5 * FT, 5, 14, Math.PI), both);
      h.position.set((s * b.w * FT) / 2, (top - 1.5) * FT, 0);
      h.rotation.y = Math.PI / 2;
      add(h);
    }
  }
  if (b.material === 'barrel') {
    const iron = surface({ map: art.tex('galvanized'), tint: '#4c4844', ground: 0.1 });
    for (const q of [0.2, 0.78]) {
      const s = taper + (1 - taper) * q;
      add(new THREE.Mesh(sweep(outline(b, -0.12), b.h * q - 0.7, b.h * q + 0.7, s, s, { ...skin, tex: 'galvanized', v: 2 }, true), iron));
    }
  }

  const sm = soilSurface(art.tex('soil'), art.tex('straw'));
  (sm.uniforms.uInv!.value as THREE.Vector2).set(12 / b.w, 12 / b.l);
  const soilPts = b.material === 'mound' ? outline(b, soilY * 0.55) : outline(b, t * 0.9);
  const soil = new THREE.Mesh(soilGeometry(soilPts), sm);
  soil.position.y = soilY * FT;
  soil.receiveShadow = true;
  group.add(soil);

  const s = sign(b, art);
  if (s) {
    const inFront = b.shape === 'triangle' || b.shape === 'keyhole' ? null : s;
    if (inFront) group.add(inFront);
    if (inFront && b.l > 20 && (b.shape === 'rect' || b.shape === 'pill')) {
      const back = s.clone();
      back.position.z = -s.position.z;
      back.rotation.y = Math.PI;
      group.add(back);
    }
  }
  return { group, soil, key: bedKey(b) };
}

/** Merging needs every piece to carry the same attributes. */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  return g;
}

export function dispose(o: THREE.Object3D): void {
  o.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const x of mats) {
        if (m.name === 'sign') (x as THREE.MeshBasicMaterial).map?.dispose();
        x.dispose();
      }
    }
  });
}
