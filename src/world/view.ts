// The camera: looks down at the garden like a person standing at its edge, or from a ladder.
import * as THREE from 'three';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export interface Pose { x: number; z: number; dist: number; yaw: number; pitch: number }

export class View {
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.5, 400);
  /** Where we are, and where we are heading. */
  now: Pose = { x: 0, z: 0, dist: 34, yaw: 0, pitch: 0.72 };
  want: Pose = { ...this.now };
  minDist = 5;
  maxDist = 120;
  /** Pixels of screen hidden behind panels, so the garden centers in what is left. */
  inset = { left: 0, right: 0, top: 0, bottom: 0 };
  size = { w: 1, h: 1 };
  still = false;

  resize(w: number, h: number): void {
    // When only the height changes (a phone's shelf going up or down) things keep their size on screen,
    // so the garden does not swell past the sides.
    if (this.size.h > 1 && Math.abs(w - this.size.w) < 2 && h > 1) {
      const k = h / this.size.h;
      this.now.dist *= k;
      this.want.dist = clamp(this.want.dist * k, this.minDist, this.maxDist);
    }
    this.size = { w, h };
    this.apply();
  }

  step(dt: number): boolean {
    const k = this.still ? 1 : 1 - Math.exp(-dt * 11);
    let moving = false;
    for (const p of ['x', 'z', 'dist', 'yaw', 'pitch'] as const) {
      const d = this.want[p] - this.now[p];
      if (Math.abs(d) > 1e-4) { this.now[p] += d * k; moving = true; } else this.now[p] = this.want[p];
    }
    if (moving) this.apply();
    return moving;
  }

  apply(): void {
    const { x, z, dist, yaw, pitch } = this.now;
    const c = this.camera;
    const { w, h } = this.size;
    const i = this.inset;
    // Shift the picture so that the middle of the free area is the middle of the garden.
    c.aspect = w / h;
    c.setViewOffset(w, h, -(i.left - i.right) / 2, -(i.top - i.bottom) / 2, w, h);
    // From a ladder you look down at the soil. Standing on the grass you look across, and the view widens.
    const low = clamp((0.5 - pitch) / 0.36, 0, 1), s = low * low * (3 - 2 * low), up = 2.5 * s;
    c.fov = 26 + 14 * s;
    c.position.set(x + Math.sin(yaw) * Math.cos(pitch) * dist, up + Math.sin(pitch) * dist, z + Math.cos(yaw) * Math.cos(pitch) * dist);
    c.up.set(0, 1, 0);
    c.lookAt(x, up, z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  zoomAt(factor: number, sx: number, sy: number): void {
    const before = this.groundAt(sx, sy, this.want);
    this.want.dist = clamp(this.want.dist * factor, this.minDist, this.maxDist);
    const after = this.groundAt(sx, sy, this.want);
    if (before && after) { this.want.x += before.x - after.x; this.want.z += before.z - after.z; }
  }
  orbit(dx: number, dy: number): void {
    this.want.yaw -= dx * 0.006;
    this.want.pitch = clamp(this.want.pitch + dy * 0.005, 0.07, 1.22);
  }
  /** Drag the ground itself: the point under the finger stays under the finger. */
  pan(fromX: number, fromY: number, toX: number, toY: number): void {
    const a = this.groundAt(fromX, fromY, this.want), b = this.groundAt(toX, toY, this.want);
    if (!a || !b) return;
    this.want.x += a.x - b.x;
    this.want.z += a.z - b.z;
    if (!this.still) { this.now.x = this.want.x; this.now.z = this.want.z; this.apply(); }
  }

  private probe = new THREE.PerspectiveCamera(26, 1, 0.5, 400);
  /** Ask a question of the camera as it will stand in another pose, without moving it. */
  from<T>(pose: Pose, ask: () => T): T {
    const keep = this.now, cam = this.camera;
    const me = this as { camera: THREE.PerspectiveCamera };
    this.now = pose;
    me.camera = this.probe;
    this.apply();
    const r = ask();
    me.camera = cam;
    this.now = keep;
    return r;
  }
  private groundAt(sx: number, sy: number, pose: Pose): THREE.Vector3 | null {
    return this.from(pose, () => this.hit(sx, sy, 0));
  }
  /**
   * Move just far enough that these points (feet) stand inside a box of the screen. Measured from where
   * the camera is heading, so asking again while it is still on its way adds nothing.
   */
  show(points: [number, number, number][], box: { x0: number; x1: number; y0: number; y1: number }): boolean {
    return this.from({ ...this.want }, () => {
      const p = points.map(([x, y, z]) => this.project(x, y, z));
      const off = (lo: number, hi: number, a: number, b: number) => (hi - lo > b - a ? (lo + hi - a - b) / 2 : lo < a ? lo - a : hi > b ? hi - b : 0);
      const dx = off(Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), box.x0, box.x1);
      const dy = off(Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y)), box.y0, box.y1);
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return false;
      const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
      const a = this.hit(cx, cy, 0), b = this.hit(cx + dx, cy + dy, 0);
      if (!a || !b) return false;
      this.want.x += b.x - a.x;
      this.want.z += b.z - a.z;
      return true;
    });
  }

  ray(sx: number, sy: number): THREE.Ray {
    const c = new THREE.Raycaster();
    c.setFromCamera(new THREE.Vector2((sx / this.size.w) * 2 - 1, -(sy / this.size.h) * 2 + 1), this.camera);
    return c.ray;
  }
  /** Where the line of sight through a screen point meets the plane `y` feet up. */
  hit(sx: number, sy: number, y: number): THREE.Vector3 | null {
    const r = this.ray(sx, sy);
    return r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }
  /** Feet to screen pixels. */
  project(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  /** Bring a box of ground (feet) into the free part of the screen. */
  frame(b: { x0: number; x1: number; z0: number; z1: number; top?: number }, snap = false): void {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const fw = Math.max(200, this.size.w - this.inset.left - this.inset.right);
    const fh = Math.max(160, this.size.h - this.inset.top - this.inset.bottom);
    const half = Math.tan((26 * Math.PI) / 360);
    const { yaw, pitch } = this.want;
    const w = Math.abs((b.x1 - b.x0) * Math.cos(yaw)) + Math.abs((b.z1 - b.z0) * Math.sin(yaw));
    const d = Math.abs((b.x1 - b.x0) * Math.sin(yaw)) + Math.abs((b.z1 - b.z0) * Math.cos(yaw));
    const tall = d * Math.sin(pitch) + (b.top ?? 3) * Math.cos(pitch);
    const byH = tall / (2 * half * (fh / this.size.h));
    const byW = w / (2 * half * (fw / this.size.h));
    this.want.dist = clamp(Math.max(byH, byW) + (d * Math.cos(pitch)) / 2, this.minDist, this.maxDist);
    this.want.x = cx;
    this.want.z = cz - (b.top ?? 3) * 0.25;
    if (snap) { this.now = { ...this.want }; this.apply(); }
  }
}
