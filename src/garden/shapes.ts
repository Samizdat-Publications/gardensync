// Outlines for every bed shape, in the bed's own coordinates (inches, origin at the centre).
import type { Bed, Material, Shape } from './model';

export type Pt = [number, number];

/** Wall thickness by material, inches. Gardeners measure the outside; plants get the inside. */
export const WALL: Record<Material, number> = {
  cedar: 1.5, weathered: 1.5, painted: 1.5, galvanized: 0.6, corrugated: 1.2, block: 8, brick: 4, stone: 6,
  terracotta: 0.9, glazed: 0.9, plastic: 0.4, bucket: 0.3, fabric: 0.3, barrel: 1, mound: 0,
};

function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

/** The outline, shrunk inward by `inset` inches. Counter-clockwise in a y-down plane does not matter here. */
export function outline(b: Pick<Bed, 'shape' | 'w' | 'l' | 'arm'>, inset = 0): Pt[] {
  const w = Math.max(0.5, b.w - 2 * inset);
  const l = Math.max(0.5, b.l - 2 * inset);
  const x = w / 2;
  const y = l / 2;
  const T = Math.PI * 2;
  switch (b.shape) {
    case 'rect':
      return [[-x, -y], [x, -y], [x, y], [-x, y]];
    case 'round':
      return arc(0, 0, x, x, 0, T, 48).slice(0, -1);
    case 'oval':
      return arc(0, 0, x, y, 0, T, 56).slice(0, -1);
    case 'pill': {
      // A stock tank: straight sides, round ends along the longer axis.
      if (w >= l) return [...arc(x - y, 0, y, y, -Math.PI / 2, Math.PI / 2, 20), ...arc(-(x - y), 0, y, y, Math.PI / 2, Math.PI * 1.5, 20)];
      return [...arc(0, y - x, x, x, 0, Math.PI, 20), ...arc(0, -(y - x), x, x, Math.PI, T, 20)];
    }
    case 'hex':
      return [0, 1, 2, 3, 4, 5].map((i) => [x * Math.cos((i * T) / 6), (y / Math.sin(Math.PI / 3)) * Math.sin((i * T) / 6)] as Pt);
    case 'octagon': {
      const k = Math.tan(Math.PI / 8);
      return [[-x * k, -y], [x * k, -y], [x, -y * k], [x, y * k], [x * k, y], [-x * k, y], [-x, y * k], [-x, -y * k]];
    }
    case 'triangle': {
      // A right-angled corner bed. Inset must move the long side too, so work it from the true edges.
      const W = b.w, L = b.l, h = Math.hypot(W, L);
      const px = -W / 2 + inset, py = -L / 2 + inset;
      const c = W * L - inset * h; // L*X + W*Y = c, with X, Y measured from the corner
      return [[px, py], [-W / 2 + (c - W * inset) / L, py], [px, -L / 2 + (c - L * inset) / W]];
    }
    case 'ell': {
      const a = Math.max(1, (b.arm ?? Math.min(b.w, b.l) / 2) - 2 * inset);
      return [[-x, -y], [-x + a, -y], [-x + a, y - a], [x, y - a], [x, y], [-x, y]];
    }
    case 'you': {
      const a = Math.max(1, (b.arm ?? b.w / 4) - 2 * inset);
      return [[-x, -y], [-x + a, -y], [-x + a, y - a], [x - a, y - a], [x - a, -y], [x, -y], [x, y], [-x, y]];
    }
    case 'keyhole': {
      // A circle with a wedge cut out on the near side to stand in.
      const half = Math.min(0.9, Math.asin(Math.min(0.95, ((b.arm ?? 18) / 2 + inset) / x)));
      const r0 = Math.max(4, x * 0.28);
      return [...arc(0, 0, x, x, Math.PI / 2 + half, Math.PI / 2 - half + T, 48), ...arc(0, 0, r0, r0, Math.PI / 2 - half + T, Math.PI / 2 + half, 4)];
    }
  }
}

export function inside(poly: readonly Pt[], px: number, py: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Distance from a point to the nearest edge. */
export function edgeDistance(poly: readonly Pt[], px: number, py: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j]!;
    const [bx, by] = poly[i]!;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return best;
}

export function polyArea(poly: readonly Pt[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j]![0] * poly[i]![1] - poly[i]![0] * poly[j]![1];
  return Math.abs(a) / 2;
}

const soilMemo = new WeakMap<Bed, Pt[]>();
/** The soil you can plant in. */
export function soilOutline(b: Bed): Pt[] {
  let p = soilMemo.get(b);
  if (!p) soilMemo.set(b, (p = outline(b, WALL[b.material])));
  return p;
}

/** Pots and buckets narrow toward the bottom; beds do not. */
const TAPER: Partial<Record<Material, number>> = { terracotta: 0.78, glazed: 0.8, bucket: 0.88, plastic: 0.82 };

/** Height of the soil's surface above the ground, inches: it sits an inch or two below the rim. */
export function soilDepth(b: Bed): number {
  return b.h <= 2 ? b.h : Math.max(1, b.h - (b.h > 14 ? 2 : 1));
}
/** The box of a bed on legs is much shallower than the bed is tall. */
export const boxDepth = (b: Bed): number => Math.min(b.h, b.box ?? (b.preset === 'table-bed' ? 10 : b.h));
/** How thick the layer of soil is, inches. */
export function soilThick(b: Bed): number {
  return boxDepth(b) < b.h ? Math.max(1, boxDepth(b) - 1) : soilDepth(b);
}
/** Depth roots can use: beds open to the ground get a foot of whatever is below. */
export function rootDepth(b: Bed): number {
  return soilThick(b) + (b.open ? 12 : 0);
}
export function soilCubicFeet(b: Bed): number {
  const t = TAPER[b.material] ?? 1;
  return (polyArea(soilOutline(b)) * soilThick(b) * (1 + t + t * t)) / 3 / 1728;
}
export function soilGallons(b: Bed): number {
  return soilCubicFeet(b) * 7.48052;
}

export function toBed(b: { x: number; y: number; rot: number }, gx: number, gy: number): Pt {
  const a = (-b.rot * Math.PI) / 180;
  const dx = gx - b.x, dy = gy - b.y;
  return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
}
export function toGarden(b: { x: number; y: number; rot: number }, lx: number, ly: number): Pt {
  const a = (b.rot * Math.PI) / 180;
  return [b.x + lx * Math.cos(a) - ly * Math.sin(a), b.y + lx * Math.sin(a) + ly * Math.cos(a)];
}

export const SHAPE_NAMES: Record<Shape, string> = {
  rect: 'Rectangle', round: 'Round', oval: 'Oval', pill: 'Stock tank', ell: 'L shape', you: 'U shape', hex: 'Six sided', octagon: 'Eight sided', triangle: 'Corner', keyhole: 'Keyhole',
};
