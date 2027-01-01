// Everything in the yard that is not a bed: fences, sheds, trees, the potting bench. Built to the inch from
// real parts (boards, pickets, wires), so a longer fence gets more pickets and never wider ones.
import * as THREE from 'three';
import type { Prop } from '../garden/model';
import type { Art } from './art';
import { FRAG_PARS, FT, VERT_PARS, shared, surface, withLights } from './paint';

/** Shares of the year's looks, 0 to 1. What is left over is summer. */
export interface Season { dormant: number; snow: number; spring: number; fall: number }
export interface PropMesh { group: THREE.Group; key: string; season?: (s: Season) => void; /** 0 solid to 1 see-through, for whatever stands between you and the beds. */ thin?: (v: number) => void }

export function propKey(p: Prop): string {
  return [p.what, p.w, p.l, p.h, p.color ?? ''].join('|');
}

/** The look of the trees from the day alone. Days run together over two to three weeks. */
export function seasonOf(dayOfYear: number, south = false): Omit<Season, 'snow'> {
  const d = south ? (dayOfYear + 182) % 365 : dayOfYear;
  const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (d - a) / (b - a)));
  const spring = ramp(98, 116) * (1 - ramp(126, 146));
  const fall = ramp(270, 290) * (1 - ramp(304, 322));
  const dormant = 1 - ramp(98, 116) + ramp(304, 322);
  return { spring, fall, dormant: Math.min(1, dormant) };
}

type V3 = [number, number, number];
type V2 = [number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const d = Math.hypot(...a) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
/** a + b*t + c*u */
const go = (a: V3, b: V3, t: number, c: V3 = [0, 0, 0], u = 0): V3 => [a[0] + b[0] * t + c[0] * u, a[1] + b[1] * t + c[1] * u, a[2] + b[2] * t + c[2] * u];

interface Look { tex: string; tint?: THREE.ColorRepresentation; ground?: number; both?: boolean }
interface Buf { pos: number[]; nor: number[]; uv: number[]; idx: number[] }

/** Collects parts in inches and turns them into one mesh per material. */
class Kit {
  private bufs = new Map<string, { look: Look; b: Buf }>();
  private seed: number;
  constructor(private art: Art, seed: number) { this.seed = seed; }

  rnd(): number {
    this.seed = (this.seed * 16807 + 11) % 2147483647;
    return this.seed / 2147483647;
  }
  /** Between -a and a. */
  off(a: number): number { return (this.rnd() * 2 - 1) * a; }

  buf(look: Look): Buf {
    const k = `${look.tex}|${look.tint instanceof THREE.Color ? look.tint.toArray().join() : String(look.tint ?? '')}|${look.ground ?? ''}|${look.both ?? ''}`;
    let e = this.bufs.get(k);
    if (!e) this.bufs.set(k, (e = { look, b: { pos: [], nor: [], uv: [], idx: [] } }));
    return e.b;
  }

  /** A flat face. `out` is roughly which way it looks; the winding follows from it. */
  face(look: Look, pts: V3[], uv: V2[], out: V3, normals?: V3[]): void {
    const b = this.buf(look);
    const k = b.pos.length / 3;
    let n = unit(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)));
    const turned = dot(n, out) < 0;
    if (turned) n = [-n[0], -n[1], -n[2]];
    pts.forEach((p, i) => {
      b.pos.push(p[0] * FT, p[1] * FT, p[2] * FT);
      b.nor.push(...(normals?.[i] ?? n));
      b.uv.push(...uv[i]!);
    });
    for (let i = 1; i < pts.length - 1; i++) b.idx.push(k, turned ? k + i + 1 : k + i, turned ? k + i : k + i + 1);
  }

  /** One sawn board from a to b. `side` is the way its width runs. Each board is one plank of the painting. */
  board(look: Look, a: V3, b: V3, wide: number, thick: number, side: V3): void {
    const d = sub(b, a), L = Math.hypot(...d), u = unit(d);
    const s = unit(go(side, u, -dot(side, u)));
    const n = cross(u, s);
    const row = Math.floor(this.rnd() * 4) * 0.25 + 0.022, start = this.rnd();
    const U = (x: number) => start + (x * FT) / 3;
    const V = (x: number) => row + 0.205 * Math.min(1, x / 5.5);
    const at = (e: number, i: number, j: number) => go(go(a, u, e * L), s, (i * wide) / 2, n, (j * thick) / 2);
    const W = V(wide), T = V(thick), z = row;
    for (const j of [-1, 1]) this.face(look, [at(0, -1, j), at(1, -1, j), at(1, 1, j), at(0, 1, j)], [[U(0), z], [U(L), z], [U(L), W], [U(0), W]], [n[0] * j, n[1] * j, n[2] * j]);
    for (const i of [-1, 1]) this.face(look, [at(0, i, -1), at(1, i, -1), at(1, i, 1), at(0, i, 1)], [[U(0), z], [U(L), z], [U(L), T], [U(0), T]], [s[0] * i, s[1] * i, s[2] * i]);
    for (const e of [0, 1]) this.face(look, [at(e, -1, -1), at(e, 1, -1), at(e, 1, 1), at(e, -1, 1)], [[U(0), z], [U(0), W], [U(thick), W], [U(thick), z]], e ? u : [-u[0], -u[1], -u[2]]);
  }

  /** An upright or level box whose faces all take the texture at its true size. `size` is feet per repeat. */
  block(look: Look, c: V3, w: number, h: number, l: number, size = 3): void {
    const [x, y, z] = c, a = w / 2, b = h / 2, d = l / 2, k = FT / size;
    const f = (p: V3[], uv: (q: V3) => V2, out: V3) => this.face(look, p, p.map(uv), out);
    for (const s of [-1, 1]) {
      f([[x - a, y - b, z + s * d], [x + a, y - b, z + s * d], [x + a, y + b, z + s * d], [x - a, y + b, z + s * d]], (q) => [q[0] * k, q[1] * k], [0, 0, s]);
      f([[x + s * a, y - b, z - d], [x + s * a, y - b, z + d], [x + s * a, y + b, z + d], [x + s * a, y + b, z - d]], (q) => [q[2] * k + 0.4, q[1] * k], [s, 0, 0]);
      f([[x - a, y + s * b, z - d], [x + a, y + s * b, z - d], [x + a, y + s * b, z + d], [x - a, y + s * b, z + d]], (q) => [q[0] * k, q[2] * k], [0, s, 0]);
    }
  }

  /** Wire, rope or pipe along a line of points. */
  rod(look: Look, line: V3[], r: number, K = 5): void {
    const b = this.buf(look);
    const k0 = b.pos.length / 3;
    let run = this.rnd(), s: V3 = [0, 0, 0];
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)]!, c = line[Math.min(line.length - 1, i + 1)]!;
      const u = unit(sub(c, a));
      const from: V3 = i ? s : Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      s = unit(go(from, u, -dot(from, u)));
      const n = cross(u, s);
      if (i) run += Math.hypot(...sub(p, line[i - 1]!)) * FT * 0.5;
      for (let j = 0; j <= K; j++) {
        const t = (j / K) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
        const q = go([0, 0, 0], s, x, n, y);
        b.pos.push((p[0] + q[0] * r) * FT, (p[1] + q[1] * r) * FT, (p[2] + q[2] * r) * FT);
        b.nor.push(...q);
        b.uv.push(run, 0.1 + (j / K) * Math.min(0.3, r * 0.1));
        if (i && j < K) {
          const o = k0 + i * (K + 1) + j, m = o - K - 1;
          b.idx.push(m, m + 1, o, o, m + 1, o + 1);
        }
      }
    });
    for (const [p, q] of [[line[0]!, line[1]!], [line[line.length - 1]!, line[line.length - 2]!]] as const) {
      if (r < 0.4) continue;
      const u = unit(sub(p, q)), e: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const h = unit(cross(u, e)), g = cross(u, h);
      const ring = Array.from({ length: K }, (_, j) => go(p, h, Math.cos((j / K) * Math.PI * 2) * r, g, Math.sin((j / K) * Math.PI * 2) * r));
      this.face(look, ring, ring.map((): V2 => [0.1, 0.1]), u);
    }
  }

  /** A turned shape round an upright axis: [radius, height] from the bottom up. */
  turn(look: Look, x: number, z: number, outline: V2[], uFeet: number, vFeet: number, upright = false, K = 28): void {
    const b = this.buf(look);
    const k0 = b.pos.length / 3;
    const widest = Math.max(...outline.map((p) => p[0]));
    const times = Math.max(1, Math.round((2 * Math.PI * widest * FT) / uFeet));
    let run = 0;
    outline.forEach(([r, y], i) => {
      const a = outline[Math.max(0, i - 1)]!, c = outline[Math.min(outline.length - 1, i + 1)]!;
      if (i) run += (Math.hypot(r - a[0], y - a[1]) * FT) / vFeet;
      const dr = c[0] - a[0], dy = c[1] - a[1], d = Math.hypot(dr, dy) || 1;
      for (let j = 0; j <= K; j++) {
        const t = (j / K) * Math.PI * 2, cx = Math.cos(t), cz = Math.sin(t);
        b.pos.push((x + cx * r) * FT, y * FT, (z + cz * r) * FT);
        b.nor.push((cx * dy) / d, -dr / d, (cz * dy) / d);
        const u = (j / K) * times;
        b.uv.push(...((upright ? [run, u] : [u, run]) as V2));
        if (i && j < K) {
          const o = k0 + i * (K + 1) + j, m = o - K - 1;
          b.idx.push(m, o, m + 1, o, o + 1, m + 1);
        }
      }
    });
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const { look, b } of this.bufs.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setIndex(b.idx);
      const m = new THREE.Mesh(g, surface({
        map: this.art.tex(look.tex), ground: look.ground ?? 0.4,
        ...(look.tint !== undefined ? { tint: look.tint } : {}), ...(look.both ? { side: THREE.DoubleSide } : {}),
      }));
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }
}

const CEDAR: Look = { tex: 'cedar', ground: 0.3 };
const GRAY: Look = { tex: 'weathered', ground: 0.3 };
const WHITE: Look = { tex: 'painted', ground: 0.3 };
const WIRE: Look = { tex: 'galvanized', tint: new THREE.Color(1.5, 1.52, 1.5), ground: 0.05 };
const PIPE: Look = { tex: 'galvanized', tint: '#eef2f3', ground: 0.1 };
const TWINE: Look = { tex: 'painted', tint: '#d9bf8a', ground: 0.05 };
const BRASS: Look = { tex: 'painted', tint: '#a58e5c', ground: 0.05 };
const IRON: Look = { tex: 'galvanized', tint: '#56524e', ground: 0.05 };
const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];

/** Two ladders of lath leaning together, with twine strung between. */
function aframe(k: Kit, { w, l, h }: Prop): void {
  const bays = Math.max(1, Math.round(w / 32));
  for (const s of [-1, 1]) {
    const foot = (x: number): V3 => [x, 0, (s * l) / 2];
    const head = (x: number): V3 => [x, h, -s * 1.1];
    const on = (x: number, t: number, lift = 0): V3 => { const p = go(foot(x), sub(head(x), foot(x)), t); return [p[0], p[1], p[2] + s * lift]; };
    for (let i = 0; i <= bays; i++) {
      const x = -w / 2 + 1.2 + (i / bays) * (w - 2.4) + s * 0.01;
      k.board(CEDAR, go(foot(x), [0, -1.5, 0], 1), go(head(x), [0, 1, 0], k.rnd() * 1.4), 2.2, 1.1, X);
    }
    for (const t of [0.1, 0.94]) k.board(CEDAR, on(-w / 2 - 1, t, 1), on(w / 2 + 1, t, 1), 1.7, 0.8, Y);
    const gaps = Math.max(4, Math.round(w / 5));
    const strings = Array.from({ length: gaps - 1 }, (_, i) => -w / 2 + ((i + 1) / gaps) * w);
    for (const x of strings) k.rod(TWINE, [on(x + k.off(0.5), 0.09, 1.5), on(x + k.off(0.4), 0.5, 0.9), on(x + k.off(0.5), 0.95, 1.5)], 0.13, 4);
    for (const t of [0.27, 0.44, 0.61, 0.78]) {
      const line = Array.from({ length: bays * 4 + 1 }, (_, i) => on(-w / 2 + 1 + (i / (bays * 4)) * (w - 2), t - (i % 4 === 0 ? 0 : 0.006) + k.off(0.003), 1.1));
      k.rod(TWINE, line, 0.13, 4);
    }
  }
}

/** Square wire mesh on the plane z, between two corners. */
function mesh(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, step = 4): void {
  const nx = Math.max(1, Math.round((x1 - x0) / step)), ny = Math.max(1, Math.round((y1 - y0) / (step * 1.5)));
  for (let i = 0; i <= nx; i++) { const x = x0 + (i / nx) * (x1 - x0); k.rod(WIRE, [[x, y0, z + 0.1], [x, y1, z + 0.1]], 0.13, 4); }
  for (let j = 0; j <= ny; j++) { const y = y0 + (j / ny) * (y1 - y0); k.rod(WIRE, [[x0, y, z - 0.1], [x1, y, z - 0.1]], 0.13, 4); }
}

function trellis(k: Kit, { w, l, h }: Prop): void {
  const post = Math.min(3, Math.max(1.6, l * 1.1));
  const bays = Math.max(1, Math.ceil(w / 100));
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + post / 2 + (i / bays) * (w - post);
    k.board(CEDAR, [x, -2, 0], [x, h - 1, 0], post, post, X);
  }
  k.board(CEDAR, [-w / 2 - 1.5, h - 0.6, 0], [w / 2 + 1.5, h - 0.6, 0], post + 0.8, 1.2, Z);
  mesh(k, -w / 2 + post * 0.6, w / 2 - post * 0.6, 6, h - 2.5, post / 2 + 0.15);
}

/** A cattle panel bent into a hoop. The panel's width runs along w and you walk through along w. */
function arch(k: Kit, { w, l, h }: Prop): void {
  const R = l / 2, leg = Math.max(0, h - R * 1.12);
  const arc = Math.PI * Math.sqrt((R * R + (h - leg) ** 2) / 2);
  const all = leg * 2 + arc;
  const at = (x: number, t: number, out = 0): V3 => {
    const d = t * all;
    if (d < leg) return [x, d, R + out];
    if (d > leg + arc) return [x, all - d, -R - out];
    const a = ((d - leg) / arc) * Math.PI;
    return [x, leg + Math.sin(a) * (h - leg + out), Math.cos(a) * (R + out)];
  };
  const wide = Math.max(2, Math.round(w / 5)), long = Math.max(8, Math.round(all / 7));
  for (let i = 0; i <= wide; i++) {
    const x = -w / 2 + (i / wide) * w;
    k.rod(WIRE, Array.from({ length: 45 }, (_, j) => at(x, j / 44)), 0.2, 5);
  }
  for (let j = 1; j < long; j++) k.rod(WIRE, [at(-w / 2, j / long, 0.2), at(w / 2, j / long, 0.2)], 0.18, 4);
  // Stakes that hold the spring of it.
  const stake: Look = { tex: 'painted', tint: '#4f6b4c', ground: 0.1 };
  for (const x of [-w / 2 + 2, w / 2 - 2]) for (const s of [-1, 1]) {
    const top = Math.min(40, h * 0.45);
    k.board(stake, [x, -2, s * (R + 0.9)], [x, top, s * (R + 0.9)], 1.4, 0.5, X);
    k.board(stake, [x, -2, s * (R + 1.4)], [x, top, s * (R + 1.4)], 0.5, 1.1, X);
  }
}

/** Boards on rails on posts. Low fences are pointed pickets with air between; tall ones close up. */
function fence(k: Kit, p: Prop): void {
  const { w, h } = p;
  const low = h < 50;
  const look: Look = p.color ? { ...WHITE, tint: p.color } : low ? WHITE : GRAY;
  const post = 3.5, board = low ? 3 : 5.3;
  const bays = Math.max(1, Math.ceil(w / 97));
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + post / 2 + (i / bays) * (w - post);
    k.board(look, [x, -2, -1.6], [x, h + 1.5, -1.6], post, post, X);
    k.block(look, [x, h + 2, -1.6], post + 1.2, 1, post + 1.2);
  }
  const rails = h > 54 ? [0.14, 0.5, 0.86] : [0.2, 0.78];
  for (const t of rails) for (let i = 0; i < bays; i++) {
    const a = -w / 2 + (i / bays) * w, b = a + w / bays;
    k.board(look, [a, h * t, -0.6], [b, h * t, -0.6], 3.3, 1.4, Y);
  }
  const n = Math.max(2, Math.round(w / (low ? 5.2 : 6.1)));
  const pitch = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + pitch * (i + 0.5), b = Math.min(board, pitch - 0.4);
    const top = h - 1 + k.off(0.35), cut = low ? b * 0.62 : b * 0.26, lean = k.off(0.25);
    k.board(look, [x, 2, 0.6], [x + lean, top - cut, 0.6], b, 0.8, X);
    // The cut top: a point, or the two clipped corners of a dog-ear board.
    const in_ = low ? 0.35 : b / 2 - cut, y = top - cut, z0 = 0.2, z1 = 1, q = x + lean;
    const row = Math.floor(k.rnd() * 4) * 0.25 + 0.03;
    const uv = (v: V3): V2 => [(v[1] * FT) / 3, row + ((v[0] - q + b / 2) / 5.5) * 0.2];
    for (const z of [z0, z1]) {
      const f: V3[] = [[q - b / 2, y, z], [q + b / 2, y, z], [q + in_, top, z], [q - in_, top, z]];
      k.face(look, f, f.map(uv), z === z1 ? Z : [0, 0, -1]);
    }
    for (const s of [-1, 1]) {
      const f: V3[] = [[q + (s * b) / 2, y, z0], [q + (s * b) / 2, y, z1], [q + s * in_, top, z1], [q + s * in_, top, z0]];
      k.face(look, f, [[0, row], [0, row + 0.04], [0.1, row + 0.04], [0.1, row]], [s, 1, 0]);
    }
    const f: V3[] = [[q - in_, top, z0], [q + in_, top, z0], [q + in_, top, z1], [q - in_, top, z1]];
    k.face(look, f, [[0, row], [0.1, row], [0.1, row + 0.04], [0, row + 0.04]], Y);
  }
}

/** A window in a wall that looks toward +z. */
function window_(k: Kit, x: number, y: number, z: number, w: number, h: number): void {
  const glass: Look = { tex: 'galvanized', tint: '#53707c', ground: 0.01 };
  const u0 = k.rnd(), s = 3.4;
  const f: V3[] = [[x - w / 2, y - h / 2, z + 0.4], [x + w / 2, y - h / 2, z + 0.4], [x + w / 2, y + h / 2, z + 0.4], [x - w / 2, y + h / 2, z + 0.4]];
  k.face(glass, f, f.map((p): V2 => [u0 + ((p[0] - x) * FT) / s, 0.24 + (((p[1] - y) / h) * 0.4)]), Z);
  const t = Math.min(3.6, w * 0.14);
  k.board(WHITE, [x - w / 2 - t / 2, y - h / 2 - t, z + 0.9], [x - w / 2 - t / 2, y + h / 2 + t, z + 0.9], t, 1.8, X);
  k.board(WHITE, [x + w / 2 + t / 2, y - h / 2 - t, z + 0.9], [x + w / 2 + t / 2, y + h / 2 + t, z + 0.9], t, 1.8, X);
  k.board(WHITE, [x - w / 2, y + h / 2 + t / 2, z + 0.9], [x + w / 2, y + h / 2 + t / 2, z + 0.9], t, 1.8, Y);
  k.board(WHITE, [x - w / 2 - t - 1, y - h / 2 - t / 2, z + 1.5], [x + w / 2 + t + 1, y - h / 2 - t / 2, z + 1.5], t * 0.8, 3, Y);
  k.board(WHITE, [x, y - h / 2, z + 0.7], [x, y + h / 2, z + 0.7], 1.1, 1, X);
  k.board(WHITE, [x - w / 2, y, z + 0.7], [x + w / 2, y, z + 0.7], h > w * 1.2 ? 1.8 : 1.1, 1, Y);
}

/** Red board siding, or clapboard in the gardener's own color. */
function siding(p: Prop): { look: Look; uv: (along: number, y: number) => V2 } {
  if (p.color) return { look: { tex: 'painted', tint: p.color, ground: 0.5 }, uv: (a, y) => [(a * FT) / 4, (y * FT) / 2.2] };
  return { look: { tex: 'siding', ground: 0.5 }, uv: (a, y) => [(a * FT) / 4.6, (y * FT) / 4.6] };
}

/** One slope of ribbed steel, eave to ridge. */
function slope(k: Kit, eave0: V3, eave1: V3, ridge1: V3, ridge0: V3, out: V3): void {
  const roof: Look = { tex: 'corrugated', tint: '#dfe3e2', ground: 0.01 };
  const run = Math.hypot(...sub(eave1, eave0)) * FT, up = Math.hypot(...sub(ridge0, eave0)) * FT;
  const uv: V2[] = [[0, 0], [run / 2.6, 0], [run / 2.6, up / 2.6], [0, up / 2.6]];
  k.face(roof, [eave0, eave1, ridge1, ridge0], uv, out);
  const d: V3 = [0, -1, 0];
  const under: Look = { tex: 'weathered', tint: '#8d8478', ground: 0.01 };
  k.face(under, [eave0, eave1, ridge1, ridge0].map((q) => go(q as V3, d, 1.2)), uv, [-out[0], -out[1], -out[2]]);
}

function shed(k: Kit, p: Prop): void {
  const { w, l, h } = p;
  const over = Math.min(7, w * 0.07);
  const rise = Math.min(h * 0.36, w * 0.3);
  const wall = h - rise - 1.5;
  const { look, uv } = siding(p);
  const a = w / 2, b = l / 2, f = Math.min(5, h * 0.05);
  // Blocks it stands on.
  k.block({ tex: 'block', ground: 0.2 }, [0, f / 2, 0], w - 2, f, l - 2, 3.2);
  for (const s of [-1, 1]) {
    const side: V3[] = [[s * a, f, -b], [s * a, f, b], [s * a, wall, b], [s * a, wall, -b]];
    k.face(look, side, side.map((q) => uv(q[2] + 40, q[1])), [s, 0, 0]);
    const gable: V3[] = [[-a, f, s * b], [a, f, s * b], [a, wall, s * b], [0, h - 1.5, s * b], [-a, wall, s * b]];
    k.face(look, gable, gable.map((q) => uv(q[0], q[1])), [0, 0, s]);
    for (const q of [-1, 1]) {
      k.board(WHITE, [q * (a - 1.4), f, s * (b + 0.5)], [q * (a - 1.4), wall, s * (b + 0.5)], 3.6, 1, X);
      k.board(WHITE, [q * (a + 0.5), f, s * (b - 1.2)], [q * (a + 0.5), wall, s * (b - 1.2)], 3.6, 1, Z);
    }
  }
  const drop = (rise / a) * over, e = b + over;
  for (const s of [-1, 1]) {
    slope(k, [s * (a + over), wall - drop + 1.4, -e], [s * (a + over), wall - drop + 1.4, e], [0, h, e], [0, h, -e], [s * rise, a, 0]);
    for (const q of [-1, 1]) {
      // Barge boards up the gable.
      k.board(WHITE, [s * (a + over), wall - drop - 0.9, q * (e - 0.3)], [0, h - 2.2, q * (e - 0.3)], 4, 1, Y);
    }
    k.board(WHITE, [s * (a + over - 0.4), wall - drop - 1.2, -e], [s * (a + over - 0.4), wall - drop - 1.2, e], 4, 1, Y);
  }
  k.rod(PIPE, [[0, h - 0.3, -e - 0.3], [0, h - 0.3, e + 0.3]], 1.6, 8);

  // Door and window share the front.
  const dw = Math.min(36, w * 0.36), dh = Math.min(76, wall - f - 5), dx = w * 0.17, z = b + 0.2;
  const n = Math.max(3, Math.round(dw / 6));
  for (let i = 0; i < n; i++) {
    const x = dx - dw / 2 + (dw / n) * (i + 0.5);
    k.board(WHITE, [x, f + 1, z + 0.5], [x, f + 1 + dh, z + 0.5], dw / n - 0.25, 0.9, X);
  }
  const trim: Look = { ...WHITE, tint: '#dcd8cc' };
  for (const y of [f + 5, f + dh - 5]) k.board(trim, [dx - dw / 2, y, z + 1.3], [dx + dw / 2, y, z + 1.3], 4.4, 0.9, Y);
  k.board(trim, [dx - dw / 2 + 2, f + 7, z + 1.25], [dx + dw / 2 - 2, f + dh - 7, z + 1.25], 4, 0.8, Y);
  for (const s of [-1, 1]) k.board(WHITE, [dx + s * (dw / 2 + 1.8), f, z + 0.8], [dx + s * (dw / 2 + 1.8), f + dh + 5, z + 0.8], 3.4, 1.6, X);
  k.board(WHITE, [dx - dw / 2 - 3.5, f + dh + 3.2, z + 0.9], [dx + dw / 2 + 3.5, f + dh + 3.2, z + 0.9], 3.6, 2, Y);
  for (const y of [f + 9, f + dh - 9]) k.board(IRON, [dx + dw / 2 + 1, y, z + 1.9], [dx + dw / 2 - dw * 0.3, y, z + 1.9], 1.4, 0.3, Y);
  k.rod(IRON, [[dx - dw / 2 + 3, f + dh * 0.44, z + 1.2], [dx - dw / 2 + 3, f + dh * 0.44, z + 2.8], [dx - dw / 2 + 3, f + dh * 0.53, z + 2.8], [dx - dw / 2 + 3, f + dh * 0.53, z + 1.2]], 0.4, 5);
  // A step.
  k.block({ tex: 'stone', tint: '#d8d4ca', ground: 0.1 }, [dx, 1.6, b + 7], dw + 6, 3.2, 12, 2.6);
  const ww = Math.min(26, w * 0.24);
  window_(k, -w * 0.25, f + dh * 0.64, b, ww, Math.min(ww * 1.1, dh * 0.42));
}

/** Soft gray-green clapboard: plainly a house, and quiet behind flowers. */
const HOUSE = '#c9d2cb';
/** A piece of the house: stone foot, siding, one window, and the eave with its gutter. */
function wall(k: Kit, p: Prop): void {
  const { w, l, h } = p;
  const { look, uv } = siding({ ...p, color: p.color ?? HOUSE });
  const b = l / 2, foot = Math.min(16, h * 0.13), eave = Math.min(12, h * 0.12);
  const rise = Math.min(h * 0.16, (l + eave) * 0.5), top = h - rise;
  k.block({ tex: 'stone', ground: 0.3 }, [0, foot / 2, 0], w, foot, l, 3);
  k.board(WHITE, [-w / 2, foot + 0.4, b + 0.2], [w / 2, foot + 0.4, b + 0.2], 1.6, 2.4, Y);
  for (const s of [-1, 1]) {
    const f: V3[] = [[-w / 2, foot, s * (b - 0.8)], [w / 2, foot, s * (b - 0.8)], [w / 2, s > 0 ? top : h - 1, s * (b - 0.8)], [-w / 2, s > 0 ? top : h - 1, s * (b - 0.8)]];
    k.face(look, f, f.map((q) => uv(q[0], q[1])), [0, 0, s]);
    const e: V3[] = [[(s * w) / 2, foot, -b + 0.8], [(s * w) / 2, foot, b - 0.8], [(s * w) / 2, top, b - 0.8], [(s * w) / 2, h - 1, -b + 0.8]];
    k.face(look, e, e.map((q) => uv(q[2] + 30, q[1])), [s, 0, 0]);
    k.board(WHITE, [s * (w / 2 - 2), foot, b - 0.4], [s * (w / 2 - 2), top, b - 0.4], 4.4, 1, X);
    k.board(WHITE, [s * (w / 2 + 0.3), foot, b - 1.9], [s * (w / 2 + 0.3), top, b - 1.9], 3.6, 1, Z);
    k.board(WHITE, [s * (w / 2 + 2.6), top - 2.4, b + eave], [s * (w / 2 + 2.6), h - 2.4, -b], 5, 1.1, Y);
  }
  k.board(WHITE, [-w / 2, top - 3, b - 0.3], [w / 2, top - 3, b - 0.3], 5.4, 1, Y);
  const o = w / 2 + 3;
  slope(k, [-o, top, b + eave], [o, top, b + eave], [o, h, -b], [-o, h, -b], [0, l, rise]);
  const soffit: V3[] = [[-w / 2, top - 2.5, b - 0.8], [w / 2, top - 2.5, b - 0.8], [w / 2, top - 2.5, b + eave], [-w / 2, top - 2.5, b + eave]];
  k.face(WHITE, soffit, soffit.map((q): V2 => [(q[0] * FT) / 3, (q[2] * FT) / 2.4]), [0, -1, 0]);
  k.board(WHITE, [-o, top - 2.2, b + eave - 0.3], [o, top - 2.2, b + eave - 0.3], 4.6, 1, Y);
  k.rod({ ...WHITE, tint: '#f2efe6' }, [[-o - 0.5, top - 1.4, b + eave + 2], [o + 0.5, top - 1.4, b + eave + 2]], 2, 8);
  const ww = Math.min(38, w * 0.3), wh = Math.min(54, (top - foot) * 0.5);
  window_(k, 0, foot + (top - foot) * 0.54, b - 0.8, ww, wh);
}

/** An oak barrel on blocks, or a plastic drum when it has a color, with the downspout coming in behind. */
function barrel(k: Kit, p: Prop): void {
  const r = Math.min(p.w, p.l) / 2, base = Math.min(7, p.h * 0.18), H = p.h - base;
  const bulge = (t: number) => r * (p.color ? 0.97 : 0.86 + 0.14 * Math.sin(Math.PI * t));
  k.block({ tex: 'block', ground: 0.25 }, [0, base / 2, 0], r * 1.9, base, r * 1.9, 2.6);
  const at = (t: number): V2 => [bulge(t), base + t * H];
  const ts = Array.from({ length: 13 }, (_, i) => i / 12);
  const skin: Look = p.color ? { tex: 'painted', tint: p.color, ground: 0.5 } : { tex: 'weathered', tint: '#d8b48c', ground: 0.5 };
  if (p.color) {
    k.turn(skin, 0, 0, ts.flatMap((t, i): V2[] => (i % 4 === 2 ? [[-1.4, 0], [-0.8, 0], [-0.4, 0.5], [0.4, 0.5], [0.8, 0], [1.4, 0]].map(([d, o]): V2 => [bulge(t) + o!, base + t * H + d!]) : [at(t)])), 9, 30);
  } else {
    k.turn(skin, 0, 0, ts.map(at), 1.25, 3, true, 40);
    for (const t of [0.05, 0.27, 0.73, 0.95]) {
      const y = base + t * H, d = Math.min(1, H * 0.03);
      k.turn(IRON, 0, 0, [[bulge(t - 0.02) + 0.05, y - d], [bulge(t) + 0.28, y - d], [bulge(t) + 0.28, y + d], [bulge(t + 0.02) + 0.05, y + d]], 2.4, 2);
    }
  }
  // Lid, set a little below the rim.
  const rim = bulge(1), lid: Look = p.color ? { ...skin, ground: 0.01 } : { tex: 'weathered', tint: '#b99470', ground: 0.01 };
  const ring = (rr: number, y: number): V3[] => Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * Math.PI * 2) * rr, y, Math.sin((i / 28) * Math.PI * 2) * rr]);
  const top = ring(rim - 1, p.h - 0.9);
  k.face(lid, top, top.map((q): V2 => (p.color ? [0.3 + (q[0] * FT) / 9, 0.12 + (q[2] * FT) / 30] : [(q[0] * FT) / 3, (q[2] * FT) / (22 / 12)])), Y);
  k.turn(lid, 0, 0, [[rim, p.h], [rim - 1, p.h], [rim - 1, p.h - 1]], 3, 3);
  // Spigot low on the front.
  const sy = base + H * 0.14, sz = bulge(0.14);
  k.rod(BRASS, [[0, sy, sz - 1], [0, sy, sz + 2.1], [0, sy - 0.2, sz + 2.8], [0, sy - 0.8, sz + 3.3], [0, sy - 2, sz + 3.45]], 0.55, 12);
  k.rod(BRASS, [[0, sy + 0.4, sz + 1.6], [0, sy + 1.8, sz + 1.6]], 0.3, 6);
  k.rod({ ...BRASS, tint: '#a8402f' }, [[-1.3, sy + 1.9, sz + 1.6], [1.3, sy + 1.9, sz + 1.6]], 0.36, 6);
  // Downspout elbow.
  const d = -r * 0.55;
  k.rod(PIPE, [[0, p.h - 1, d], [0, p.h + 3.2, d], [0, p.h + 4.4, d - 0.5], [0, p.h + 5.2, d - 1.6], [0, p.h + 7.4, -r - 0.6], [0, p.h + 8.3, -r - 1.7], [0, p.h + 9.6, -r - 2.2], [0, p.h + 18, -r - 2.2]], 1.5, 12);
}

/** Three pallets wired into a U with a few boards across the front, and what is rotting inside. */
function compost(k: Kit, { w, l, h }: Prop): void {
  const a = w / 2, b = l / 2;
  const pallet = (p0: V3, p1: V3, out: V3, high: number) => {
    const along = sub(p1, p0), n = Math.max(2, Math.round(Math.hypot(...along) / 20) + 1);
    for (let i = 0; i < n; i++) {
      const q = go(p0, along, 0.03 + (i / (n - 1)) * 0.94);
      k.board(GRAY, [q[0], -1, q[2]], [q[0], high + k.off(0.3), q[2]], 1.6, 3, along);
    }
    const slats = Math.max(1, Math.round(high / 6));
    for (let i = 0; i < slats; i++) {
      const y = 2.6 + (i * (high - 4.6)) / Math.max(1, slats - 1);
      for (const s of i % 2 ? [1] : [1, -1]) {
        const o = go([0, 0, 0], out, s * 1.9);
        k.board(GRAY, [p0[0] + o[0], y + k.off(0.25), p0[2] + o[2]], [p1[0] + o[0], y + k.off(0.25), p1[2] + o[2]], 3.5, 0.75, Y);
      }
    }
  };
  pallet([-a, 0, -b + 2], [a, 0, -b + 2], [0, 0, -1], h);
  pallet([-a + 2, 0, -b + 3], [-a + 2, 0, b], [-1, 0, 0], h);
  pallet([a - 2, 0, -b + 3], [a - 2, 0, b], [1, 0, 0], h);
  for (const [i, y] of [3, 9, 15].entries()) if (y < h * 0.5) k.board(GRAY, [-a + 0.5, y, b + 0.4], [a - 0.5, y + (i === 2 ? 0.8 : 0), b + 0.4], 4.2, 0.8, Y);
  // Three heaps of different stuff that poke through each other.
  const heap = (look: Look, seed: number, lift: number, size: number) => {
    const N = 36, W = a - 3.2, L = b - 2;
    const y = (i: number, j: number, fine = 0.9) => {
      const x = (i / N) * 2 - 1, z = (j / N) * 2 - 1;
      const bump = Math.sin(x * 4.1 + seed) * Math.cos(z * 3.7 + seed * 2.3) * 1.9 + Math.sin(x * 9.3 - seed * 1.7 + z * 7.9) * 0.9
        + Math.sin(x * 23 + seed * 5 + Math.sin(z * 17)) * Math.sin(z * 21 - seed * 3 + Math.sin(x * 13)) * fine;
      return h * (0.42 + 0.3 * (1 - x * x) * (1 - 0.55 * (z + 0.25) ** 2)) + bump + lift;
    };
    const P = (i: number, j: number): V3 => [((i / N) * 2 - 1) * W, y(i, j), ((j / N) * 2 - 1) * L];
    const nrm = (i: number, j: number): V3 => unit([-(y(i + 1, j, 0.2) - y(i - 1, j, 0.2)) / ((4 * W) / N), 1, -(y(i, j + 1, 0.2) - y(i, j - 1, 0.2)) / ((4 * L) / N)]);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const pts = c.map(([s, t]) => P(s, t));
      k.face(look, pts, pts.map((q): V2 => [(q[0] * FT) / size + seed, (q[2] * FT) / size]), Y, c.map(([s, t]) => nrm(s, t)));
    }
  };
  const rot: Look = { tex: 'soil', tint: new THREE.Color(1.5, 1.42, 1.1), ground: 0.3 };
  k.block(rot, [0, h * 0.2, 0.5], 2 * a - 6.4, h * 0.4, 2 * b - 5, 1.9);
  heap(rot, 1.3, 0.7, 1.9);
  heap({ tex: 'leaves', tint: '#9a8f66', ground: 0.01 }, 4.1, -0.7, 2.2);
  heap({ tex: 'straw', tint: '#9c8a62', ground: 0.01 }, 7.7, -0.5, 2.6);
}

/** A cedar potting bench. The work top is at the prop's height; the back board stands above it. */
function bench(k: Kit, { w, l, h }: Prop): void {
  const a = w / 2, b = l / 2;
  const planks = (y: number, x0: number, x1: number, z0: number, z1: number, t: number, wide = 5.4) => {
    const n = Math.max(1, Math.round((z1 - z0) / wide)), d = (z1 - z0) / n;
    for (let i = 0; i < n; i++) k.board(CEDAR, [x0 + k.off(0.15), y, z0 + d * (i + 0.5)], [x1 + k.off(0.15), y, z0 + d * (i + 0.5)], d - 0.22, t, Z);
  };
  const back = Math.min(18, h * 0.5);
  const legs = Math.max(2, Math.ceil(w / 76) + 1);
  for (let i = 0; i < legs; i++) {
    const x = -a + 2.6 + (i / (legs - 1)) * (w - 5.2);
    k.board(CEDAR, [x, -0.5, b - 2.4], [x, h - 1.1, b - 2.4], 2.6, 2.6, X);
    k.board(CEDAR, [x, -0.5, -b + 1.6], [x, h + back, -b + 1.6], 2.6, 2.6, X);
    k.board(CEDAR, [x + 1.9, h - 3, -b + 1], [x + 1.9, h - 3, b - 1.4], 3.4, 1, Y);
    k.board(CEDAR, [x + 1.9, h * 0.22, -b + 1], [x + 1.9, h * 0.22, b - 1.4], 2.6, 1, Y);
  }
  planks(h - 0.55, -a, a, -b + 3.1, b + 0.6, 1.1);
  k.board(CEDAR, [-a + 1.2, h - 3, b - 0.7], [a - 1.2, h - 3, b - 0.7], 3.6, 0.9, Y);
  planks(h * 0.22 + 1.8, -a + 1, a - 1, -b + 1, b - 1.4, 0.9, 4.6);
  const rows = Math.max(2, Math.round(back / 5.6));
  for (let i = 0; i < rows; i++) {
    const y = h + 0.3 + (back / rows) * (i + 0.5);
    k.board(CEDAR, [-a + 0.6 + k.off(0.2), y, -b + 3.3], [a - 0.6 + k.off(0.2), y, -b + 3.3], back / rows - 0.25, 0.9, Y);
  }
  k.board(CEDAR, [-a - 0.3, h + back + 0.7, -b + 3.4], [a + 0.3, h + back + 0.7, -b + 3.4], 6, 0.9, Z);
  // Clay pots waiting on the lower shelf.
  const clay: Look = { tex: 'terracotta', ground: 0.01, both: true };
  const y0 = h * 0.22 + 2.3;
  const pot = (x: number, z: number, y: number, r: number) => k.turn(clay, x, z, [[r * 0.66, y], [r * 0.93, y + r * 1.35], [r * 1.06, y + r * 1.35], [r * 1.08, y + r * 1.85], [r * 0.95, y + r * 1.85], [r * 0.8, y + r * 0.6], [0.05, y + r * 0.6]], 1.6, 1.6, false, 20);
  const r = Math.min(3.6, (h * 0.78 - 8) / 4.6, l * 0.2);
  if (r > 1.2) {
    for (let i = 0; i < 3; i++) pot(-a + 9, 0.6, y0 + i * r * 0.75, r);
    pot(-a + 9 + r * 2.5, 1.6, y0, r * 0.9);
    if (w > 40) pot(a - 10, 0.2, y0, r * 1.25);
  }
}

/** Middles of whole stones in the flagstone painting, as texture shares. */
const FLAGS: V2[] = [[0.486, 0.462], [0.487, 0.962], [0.987, 0.964], [0.987, 0.462], [0.266, 0.895], [0.266, 0.395], [0.763, 0.879]];

function path(k: Kit, p: Prop): void {
  const turned = p.l > p.w, long = Math.max(p.w, p.l), wide = Math.min(p.w, p.l);
  const look: Look = { tex: 'flagstone', ground: 0.02, tint: '#f0ece2' };
  const lanes = Math.max(1, Math.round(wide / 24)), n = Math.max(1, Math.round(long / 21));
  const lane = wide / lanes, step = long / n, lift = Math.max(0.7, p.h);
  for (let q = 0; q < lanes; q++) for (let i = 0; i < n; i++) {
    const cx = -long / 2 + step * (i + 0.5) + (q % 2 ? step * 0.2 : 0) * (i < n - 1 ? 1 : 0) + k.off(0.8);
    const cz = -wide / 2 + lane * (q + 0.5) + k.off(lane * 0.07);
    const rx = step * 0.44, rz = lane * 0.45, N = 7, spin = k.rnd() * 7;
    const [fu, fv] = FLAGS[(i * 2 + q * 3 + Math.floor(k.rnd() * 2)) % FLAGS.length]!;
    // Corners pushed about, then each one rounded off.
    const rough = Array.from({ length: N }, (_, j): V2 => { const t = ((j + k.off(0.3)) / N) * Math.PI * 2, r = 0.95 + k.off(0.1); return [Math.cos(t) * r, Math.sin(t) * r]; });
    const pts = rough.flatMap((c, j): V2[] => { const d = rough[(j + 1) % N]!; return [[c[0] * 0.86 + d[0] * 0.14, c[1] * 0.86 + d[1] * 0.14], [c[0] * 0.14 + d[0] * 0.86, c[1] * 0.14 + d[1] * 0.86]]; });
    const y = lift + k.off(0.15);
    const at = (c: V2, s: number, h: number): V3 => { const x = cx + c[0] * rx * s, z = cz + c[1] * rz * s; return turned ? [z, h, x] : [x, h, z]; };
    const uv = (c: V2, s: number): V2 => [fu + (c[0] * Math.cos(spin) - c[1] * Math.sin(spin)) * s * 0.096, fv + (c[0] * Math.sin(spin) + c[1] * Math.cos(spin)) * s * 0.096];
    k.face(look, pts.map((c) => at(c, 0.93, y)), pts.map((c) => uv(c, 0.93)), Y);
    pts.forEach((c, j) => {
      const d = pts[(j + 1) % pts.length]!;
      const out: V3 = turned ? [c[1], 0.9, c[0]] : [c[0], 0.9, c[1]];
      k.face(look, [at(c, 0.93, y), at(d, 0.93, y), at(d, 1, y - 0.45), at(c, 1, y - 0.45)], [uv(c, 0.93), uv(d, 0.93), uv(d, 1), uv(c, 1)], out);
      k.face(look, [at(c, 1, y - 0.45), at(d, 1, y - 0.45), at(d, 1.01, -1), at(c, 1.01, -1)], [uv(c, 1), uv(d, 1), uv(d, 1.04), uv(c, 1.04)], [out[0], 0, out[2]]);
    });
  }
}

/** A hose bib on a post. */
function spigot(k: Kit, { w, l, h }: Prop): void {
  const post = Math.min(5.5, Math.max(3, Math.min(w, l) * 0.7)), z = post / 2;
  k.board(GRAY, [0, -2, 0], [0, h - 1, 0], post, post, X);
  k.block(GRAY, [0, h - 0.5, 0], post + 1, 1, post + 1);
  const y = h * 0.78;
  k.rod(PIPE, [[0, -1, z + 0.9], [0, y - 0.8, z + 0.9], [0, y, z + 1.3], [0, y, z + 2]], 0.55, 8);
  for (const t of [0.25, 0.6]) {
    k.board(PIPE, [-1.5, h * t, z + 0.1], [1.5, h * t, z + 0.1], 0.8, 0.2, Y);
    k.rod(PIPE, [[-0.75, h * t, z + 0.2], [-0.7, h * t, z + 1.1], [-0.4, h * t, z + 1.5], [0.4, h * t, z + 1.5], [0.7, h * t, z + 1.1], [0.75, h * t, z + 0.2]], 0.2, 6);
  }
  k.rod(BRASS, [[0, y, z + 1.6], [0, y, z + 3.5], [0, y - 0.25, z + 4.3], [0, y - 0.9, z + 4.9], [0, y - 2.3, z + 5.1]], 0.6, 12);
  k.rod(BRASS, [[0, y - 2.1, z + 5.05], [0, y - 2.9, z + 5.2]], 0.86, 8);
  k.rod(BRASS, [[0, y + 0.3, z + 3], [0, y + 2, z + 3.2]], 0.32, 6);
  const wheel = Array.from({ length: 13 }, (_, i): V3 => [Math.cos((i / 12) * Math.PI * 2) * 1.35, y + 2.1, z + 3.2 + Math.sin((i / 12) * Math.PI * 2) * 1.35]);
  const red: Look = { ...BRASS, tint: '#a8402f' };
  k.rod(red, wheel, 0.28, 6);
  for (const q of [0, 1]) k.rod(red, q ? [[-1.3, y + 2.1, z + 3.2], [1.3, y + 2.1, z + 3.2]] : [[0, y + 2.1, z + 1.9], [0, y + 2.1, z + 4.5]], 0.22, 5);
}

const TREE_VERT = /* glsl */ `
  uniform vec3 uSize; uniform float uTime, uWind; uniform vec3 uSunDir;
  varying vec2 vP; varying float vUp;
  void main() {
    // Like the plants: flat, turned to whoever is looking, and to the sun when the sun is looking.
    vec3 at = modelMatrix[3].xyz;
    float up = position.y, r = uSize.z;
    vP = vec2(position.x + 0.5, up); vUp = up;
    float lx = position.x * uSize.x, ly = up * uSize.y;
    lx += (sin(uTime * 0.7 + at.x) * 0.6 + sin(uTime * 1.7 + up * 5.0) * 0.4) * uWind * 0.05 * up * up;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    float s = clamp(back.y, 0.0, 1.0), c = sqrt(1.0 - s * s);
    float tall = uSize.y / (uSize.y + 2.0 * r);
    vec3 P = at + right * lx + camUp * (ly * mix(1.0, clamp(c / 0.94, 0.3, 1.05), tall));
    vec3 level = vec3(back.x, 0.0, back.z) / max(length(back.xz), 0.001);
    // The trunk stands where it stands; only the crown reaches out toward the eye.
    vec3 Q = at + right * lx + level * r * 0.8 * smoothstep(0.24, 0.5, up) + vec3(0.0, ly + 0.02, 0.0);
    vec4 mvPosition = viewMatrix * vec4(P, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vec4 q = projectionMatrix * viewMatrix * vec4(Q, 1.0);
    gl_Position.z = q.z / q.w * gl_Position.w;
    #ifdef PAINT
      vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
      vec4 worldPosition = vec4(at + right * lx * 0.5 + vec3(0.0, ly, 0.0) + uSunDir * (r * mix(0.25, 1.5, smoothstep(0.2, 0.45, up)) + 0.3), 1.0);
      #include <shadowmap_vertex>
    #endif
  }`;
const TREE_SAMPLE = /* glsl */ `
  uniform sampler2D uSpring, uSummer, uFall, uWinter; uniform vec4 uMix;
  varying vec2 vP; varying float vUp;
  vec4 tree(sampler2D noise, vec2 p) {
    // The change moves through the crown in patches, leaf bunch by leaf bunch.
    vec4 n = texture2D(noise, p * 0.9) - 0.5;
    vec4 w = uMix * exp(n * 7.0 * step(0.001, 1.0 - max(max(uMix.x, uMix.y), max(uMix.z, uMix.w))));
    w /= max(w.x + w.y + w.z + w.w, 0.001);
    vec4 a = texture2D(uSpring, p), b = texture2D(uSummer, p), c = texture2D(uFall, p), d = texture2D(uWinter, p);
    // Bare twigs are a hair wide; without this they drop out at a distance.
    d.a = min(1.0, d.a * 1.9);
    float al = a.a * w.x + b.a * w.y + c.a * w.z + d.a * w.w;
    return vec4((a.rgb * a.a * w.x + b.rgb * b.a * w.y + c.rgb * c.a * w.z + d.rgb * d.a * w.w) / max(al, 0.001), al);
  }`;

function tree(p: Prop, art: Art): PropMesh {
  const group = new THREE.Group();
  const spread = Math.max(p.w, p.l) * FT, high = p.h * FT;
  // The crown fills 96% of the picture's width and the tree 98% of its height.
  const H = high / 0.98, W = spread / 0.96;
  const mix = new THREE.Vector4(0, 1, 0, 0);
  const own = {
    uSpring: { value: art.picture('things/tree-spring.webp') },
    uSummer: { value: art.picture('things/tree-summer.webp') },
    uFall: { value: art.picture('things/tree-fall.webp') },
    uWinter: { value: art.picture('things/tree-winter.webp') },
    uMix: { value: mix },
    uThin: { value: 0 },
    uSize: { value: new THREE.Vector3(W, H, spread / 2) },
    uSunDir: shared.uSun,
  };
  const g = new THREE.PlaneGeometry(1, 1, 1, 14).translate(0, 0.5, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    lights: true, uniforms: withLights(own), defines: { PAINT: 1 }, side: THREE.DoubleSide, alphaToCoverage: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: VERT_PARS + TREE_VERT,
    fragmentShader: /* glsl */ `
      ${FRAG_PARS}
      ${TREE_SAMPLE}
      uniform float uThin;
      void main() {
        vec4 t = tree(uNoise, vP);
        float a = clamp((t.a - 0.4) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0) * (1.0 - 0.76 * uThin * smoothstep(0.0, 0.07, vUp));
        if (a < 0.02) discard;
        vec3 paint = t.rgb * mix(0.72, 1.0, smoothstep(0.0, 0.12, vUp));
        float n = texture2D(uNoise, vP * 2.3).g;
        // Snow lies along the top of each limb.
        float above = uSnow > 0.01 ? tree(uNoise, vP + vec2(0.003, 0.011)).a : 1.0;
        paint = mix(paint, vec3(0.90, 0.94, 0.98), uSnow * (1.0 - above) * smoothstep(0.25, 0.5, n + 0.15 * vUp) * smoothstep(0.15, 0.35, vUp));
        gl_FragColor = vec4(paint * mix(uShade * 1.15, uLight * 1.04, getShadowMask()), a);
        #include <colorspace_fragment>
      }`,
  }));
  m.customDepthMaterial = new THREE.ShaderMaterial({
    uniforms: { ...own, uTime: shared.uTime, uWind: shared.uWind, uNoise: shared.uNoise }, side: THREE.DoubleSide,
    vertexShader: TREE_VERT,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform sampler2D uNoise;
      ${TREE_SAMPLE}
      void main() {
        if (tree(uNoise, vP).a < 0.4) discard;
        gl_FragColor = vec4(1.0);
      }`,
  });
  // The depth material goes when the tree's own material does.
  const depth = m.customDepthMaterial;
  m.material.addEventListener('dispose', () => depth.dispose());
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  group.add(m);
  return {
    group, key: propKey(p),
    season: (s) => { mix.set(s.spring, Math.max(0, 1 - s.spring - s.fall - s.dormant), s.fall, s.dormant); },
    thin: (v) => { own.uThin.value = v; },
  };
}

/** Poured concrete in panels, or paving slabs when it has been given a color. Lies almost flat on the grass. */
function patio(k: Kit, p: Prop): void {
  const look: Look = { tex: 'stone', tint: p.color ?? '#e4e1d8', ground: 0.02 };
  const nx = Math.max(1, Math.round(p.w / 48)), nz = Math.max(1, Math.round(p.l / 48));
  const a = p.w / nx, b = p.l / nz, h = Math.max(0.8, p.h);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    k.block(look, [-p.w / 2 + a * (i + 0.5), h / 2 + k.off(0.06), -p.l / 2 + b * (j + 0.5)], a - 0.7, h, b - 0.7, 5.5);
  }
}

/** A deck or balcony railing: posts, two rails and slim pickets that let most of the light through. */
function railing(k: Kit, p: Prop): void {
  const look: Look = p.color ? { ...WHITE, tint: p.color } : WHITE;
  const { w, h } = p, bays = Math.max(1, Math.ceil(w / 72));
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + 1.75 + (i / bays) * (w - 3.5);
    k.board(look, [x, 0, 0], [x, h + 1, 0], 3.5, 3.5, X);
    k.block(look, [x, h + 1.5, 0], 4.6, 1, 4.6);
  }
  k.board(look, [-w / 2, h - 1, 0], [w / 2, h - 1, 0], 2.2, 3.2, Y);
  k.board(look, [-w / 2, 4, 0], [w / 2, 4, 0], 2.2, 1.6, Y);
  const n = Math.max(2, Math.round(w / 5));
  for (let i = 1; i < n; i++) { const x = -w / 2 + (w / n) * i; k.board(look, [x, 4, 0], [x, h - 1.5, 0], 1.2, 1.2, X); }
}

const BUILD: Record<Exclude<Prop['what'], 'tree'>, (k: Kit, p: Prop) => void> = {
  aframe, trellis, arch, fence, shed, wall, barrel, compost, bench, path, spigot, patio, railing,
};

export function buildProp(p: Prop, art: Art): PropMesh {
  if (p.what === 'tree') return tree(p, art);
  const k = new Kit(art, 1000 + Math.round(p.w * 7 + p.l * 13 + p.h * 3));
  BUILD[p.what](k, p);
  const group = k.build();
  if (p.h < 20 || ['aframe', 'trellis', 'arch'].includes(p.what)) return { group, key: propKey(p) };
  return {
    group, key: propKey(p),
    thin: (v) => group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (!m?.uniforms?.uThin || m.uniforms.uThin.value === v) return;
      m.uniforms.uThin.value = v;
      if (m.transparent !== v > 0) { m.transparent = v > 0; m.needsUpdate = true; }
    }),
  };
}
