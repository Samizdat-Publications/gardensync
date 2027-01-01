// Hours of direct sun at any spot, with the plants and structures that stand in the way.
import type { SunRay } from './sun';

export interface Caster {
  id: string;
  x: number;
  y: number;
  /** Ground level of the thing: the soil height of its bed. */
  base: number;
  h: number;
  r: number;
  /** Share of direct light stopped by a full crossing, 0 to 1. */
  density: number;
  /** Solid boxes (sheds, fences) use half sizes and a rotation instead of a radius. */
  box?: { hx: number; hy: number; rot: number };
  /** Trees have a clear trunk: the crown starts this high, as wide at the bottom as in the middle. */
  clear?: number;
  /** Tall and narrow, like a caged tomato or a pole of beans: as wide at the top as in the middle. */
  column?: boolean;
}

/** Share of light that gets past one caster along one ray from (x, y, z). */
export function passes(c: Caster, x: number, y: number, z: number, s: SunRay): number {
  if (c.h <= 0) return 1;
  const top = c.base + c.h;
  if (z >= top) return 1;
  if (c.box) {
    const a = (-c.box.rot * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    const px = (x - c.x) * ca - (y - c.y) * sa;
    const py = (x - c.x) * sa + (y - c.y) * ca;
    const dx = s.x * ca - s.y * sa;
    const dy = s.x * sa + s.y * ca;
    let t0 = 0;
    let t1 = (top - z) / s.z;
    for (const [p, d, half] of [[px, dx, c.box.hx], [py, dy, c.box.hy]] as const) {
      if (Math.abs(d) < 1e-6) {
        if (Math.abs(p) > half) return 1;
      } else {
        const a0 = (-half - p) / d, a1 = (half - p) / d;
        t0 = Math.max(t0, Math.min(a0, a1));
        t1 = Math.min(t1, Math.max(a0, a1));
      }
    }
    return t1 > t0 ? 1 - c.density : 1;
  }
  if (c.column) {
    const f = Math.hypot(s.x, s.y);
    if (f < 1e-6) return 1;
    const ux = s.x / f, uy = s.y / f;
    const gx = c.x - x, gy = c.y - y;
    const mid = gx * ux + gy * uy;
    const off = Math.abs(gx * uy - gy * ux);
    if (off >= c.r) return 1;
    const half = Math.sqrt(c.r * c.r - off * off);
    const climb = s.z / f;
    const from = Math.max(0, mid - half), to = Math.min(mid + half, (top - z) / climb);
    if (to <= from) return 1;
    return Math.pow(1 - c.density, Math.min(1, (to - from) / (2 * c.r)) * 1.25);
  }
  if (c.clear !== undefined) return Math.pow(1 - c.density, Math.min(1.6, crownPath(c, c.clear, x, y, z, s)));
  // Leaves of a plant are an upright egg. Light is lost in proportion to how much of it the ray crosses.
  const low = c.base;
  const rz = (top - low) / 2;
  const r = Math.max(0.5, c.r);
  const ox = (x - c.x) / r, oy = (y - c.y) / r, oz = (z - (low + rz)) / rz;
  const dx = s.x / r, dy = s.y / r, dz = s.z / rz;
  const A = dx * dx + dy * dy + dz * dz;
  const B = ox * dx + oy * dy + oz * dz;
  const C = ox * ox + oy * oy + oz * oz - 1;
  const D = B * B - A * C;
  if (D <= 0) return 1;
  const q = Math.sqrt(D);
  const far = (-B + q) / A;
  if (far <= 0) return 1;
  const near = Math.max(0, (-B - q) / A);
  const through = Math.min(1, ((far - near) * Math.sqrt(A)) / 2);
  return Math.pow(1 - c.density, through * 1.25);
}

/**
 * How much of a tree's crown a ray goes through, where 1 is most of the way from the lowest branches to
 * the top. The crown is a drum with a dome on it: a maple or an oak with room to spread keeps its wide
 * skirt low, so standing under the tips of the branches is already standing in the shade.
 */
function crownPath(c: Caster, clear: number, x: number, y: number, z: number, s: SunRay): number {
  const low = c.base + clear, top = c.base + c.h;
  const tall = top - low, knee = low + tall * 0.5, rz = top - knee;
  const r = Math.max(0.5, c.r);
  const px = x - c.x, py = y - c.y;
  let long = 0;
  // The drum.
  const a = s.x * s.x + s.y * s.y, b = px * s.x + py * s.y, k = px * px + py * py - r * r;
  const d = b * b - a * k;
  if (a < 1e-9 ? k < 0 : d > 0) {
    const q = Math.sqrt(Math.max(0, d));
    const from = Math.max(0, a < 1e-9 ? 0 : (-b - q) / a, (low - z) / s.z);
    const to = Math.min(a < 1e-9 ? Infinity : (-b + q) / a, (knee - z) / s.z);
    if (to > from) long += to - from;
  }
  // The dome.
  const ox = px / r, oy = py / r, oz = (z - knee) / rz;
  const dx = s.x / r, dy = s.y / r, dz = s.z / rz;
  const A = dx * dx + dy * dy + dz * dz, B = ox * dx + oy * dy + oz * dz, C = ox * ox + oy * oy + oz * oz - 1;
  const D = B * B - A * C;
  if (D > 0) {
    const q = Math.sqrt(D);
    const from = Math.max(0, (-B - q) / A, (knee - z) / s.z), to = (-B + q) / A;
    if (to > from) long += to - from;
  }
  return long / (0.7 * tall);
}

/** Direct sun in hours at a point. `skip` leaves one caster out (a plant does not shade itself). */
export function sunHoursAt(x: number, y: number, z: number, rays: readonly SunRay[], casters: readonly Caster[], skip?: string): number {
  let total = 0;
  for (const s of rays) {
    let light = 1;
    for (const c of casters) {
      if (c.id === skip) continue;
      // Quick reject: the ray can only meet things it is heading toward, within reach of the height gap.
      const gx = c.x - x, gy = c.y - y;
      const reach = (c.base + c.h - z) / s.z;
      const size = c.box ? Math.hypot(c.box.hx, c.box.hy) : c.r;
      const along = gx * s.x + gy * s.y;
      const flat = Math.hypot(s.x, s.y);
      if (along < -size * flat || along / (flat || 1) - size > reach * flat) continue;
      if (Math.abs(gx * s.y - gy * s.x) > size * (flat || 1)) { if (flat > 0.05) continue; }
      light *= passes(c, x, y, z, s);
      if (light < 0.03) break;
    }
    total += light * s.hours;
  }
  return total;
}

/** Who takes the light here: hours lost to each caster on its own, largest first. */
export function shadeBlame(x: number, y: number, z: number, rays: readonly SunRay[], casters: readonly Caster[], skip?: string): { id: string; hours: number }[] {
  return casters
    .filter((c) => c.id !== skip)
    .map((c) => ({ id: c.id, hours: rays.reduce((sum, s) => sum + (1 - passes(c, x, y, z, s)) * s.hours, 0) }))
    .filter((b) => b.hours > 0.15)
    .sort((a, b) => b.hours - a.hours);
}
