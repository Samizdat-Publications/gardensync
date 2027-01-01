// The yard: lawn, with mulch paths that wrap round whatever beds are there. The edge between the two is
// ragged, the way a real mulch edge is, and it moves with the beds.
import * as THREE from 'three';
import type { Garden } from '../garden/model';
import { outline } from '../garden/shapes';
import { FRAG_PARS, VERT_PARS, withLights } from './paint';

const SPAN = 420; // feet of ground drawn
const MASK = 1024;

export class Ground {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private key = '';

  constructor(tex: Record<'lawn' | 'mulch' | 'leaves', THREE.Texture>) {
    this.canvas.width = this.canvas.height = MASK;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.ShaderMaterial({
      lights: true,
      uniforms: withLights({
        uLawn: { value: tex.lawn },
        uMulch: { value: tex.mulch },
        uLeafTex: { value: tex.leaves },
        uMask: { value: this.tex },
        uBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      }),
      vertexShader: /* glsl */ `
        ${VERT_PARS}
        varying vec3 vW;
        void main() {
          vec3 transformedNormal = normalMatrix * normal;
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vW = worldPosition.xyz;
          vec4 mvPosition = viewMatrix * worldPosition;
          gl_Position = projectionMatrix * mvPosition;
          #include <shadowmap_vertex>
        }`,
      fragmentShader: /* glsl */ `
        ${FRAG_PARS}
        uniform sampler2D uLawn, uMulch, uLeafTex, uMask; uniform vec4 uBox; uniform float uDormant, uLeaves;
        varying vec3 vW;
        void main() {
          vec2 p = vW.xz;
          vec4 big = texture2D(uNoise, p * 0.021);
          vec4 mid = texture2D(uNoise, p * 0.13 + big.rg * 0.1);
          // Two sizes of the same strokes at different angles, so no tile shows.
          vec2 q = mat2(0.819, -0.574, 0.574, 0.819) * p;
          vec3 fine = mix(texture2D(uLawn, p * 0.155).rgb, texture2D(uLawn, q * 0.097).rgb, smoothstep(0.35, 0.65, mid.b));
          // The lawn is the quiet part of the picture: keep the strokes, drop most of their contrast.
          vec3 broad = texture2D(uLawn, p * 0.155, 5.5).rgb;
          vec3 grass = mix(broad, fine, 0.42) * vec3(1.28, 1.2, 0.98);
          grass *= 0.74 + 0.5 * big.r;
          grass = mix(grass, grass * vec3(1.28, 1.06, 0.62), smoothstep(0.42, 0.85, big.g) * 0.6);
          grass = mix(grass, grass * vec3(0.72, 0.9, 0.95), smoothstep(0.5, 0.9, mid.a * 0.5 + big.b * 0.55) * 0.5);
          float lum = dot(grass, vec3(0.3, 0.6, 0.1));
          grass = mix(grass, vec3(1.35, 1.12, 0.62) * (lum + 0.05), uDormant * (0.65 + 0.35 * mid.r));
          // Two falls of leaves, turned against each other, so the same leaf never lies twice in a row.
          vec2 w = mat2(0.342, -0.940, 0.940, 0.342) * p;
          vec3 leaf = mix(texture2D(uLeafTex, p * 0.31 + big.rg * 0.2).rgb, texture2D(uLeafTex, w * 0.262 + big.gb * 0.24 + 0.41).rgb, step(0.5, mid.b * 0.55 + big.a * 0.45));
          float isLeaf = smoothstep(0.02, 0.12, leaf.r - leaf.g);
          grass = mix(grass, leaf, isLeaf * min(1.0, uLeaves * 8.0) * smoothstep(1.0 - uLeaves, 1.25 - uLeaves, mid.g + 0.2));

          vec2 m = (p - uBox.xy) * uBox.zw;
          float mask = (m.x < 0.0 || m.y < 0.0 || m.x > 1.0 || m.y > 1.0) ? 0.0 : texture2D(uMask, vec2(m.x, 1.0 - m.y)).r;
          vec3 bark = mix(texture2D(uMulch, p * 0.44).rgb, texture2D(uMulch, q * 0.36 + 0.3).rgb, smoothstep(0.4, 0.6, mid.r));
          bark = mix(texture2D(uMulch, p * 0.44, 5.0).rgb, bark, 0.66) * vec3(1.1, 1.04, 1.06);
          bark *= 0.78 + 0.46 * mid.a;
          float rough = (mid.g - 0.5) * 0.34 + (dot(bark, vec3(0.5)) - 0.12) * 0.9;
          float edge = smoothstep(0.46, 0.54, mask + rough * (1.0 - abs(mask * 2.0 - 1.0)));
          vec3 paint = mix(grass * mix(1.0, 0.72, smoothstep(0.1, 0.5, mask)), bark, edge);
          paint *= mix(1.0, 0.72, uWet * edge);
          // Thin snow lies in patches with clean edges, white where it lies at all. A see-through veil of it looks like sand.
          float cover = smoothstep(0.0, 0.05, uSnow) * smoothstep(0.66, 0.76, mid.b * 0.6 + big.b * 0.3 + fine.g * 0.12 - edge * 0.1 + uSnow * 1.3);
          paint = mix(paint, vec3(0.80, 0.87, 0.95) * (0.9 + 0.13 * mid.r), cover);
          vec3 c = inLight(paint, mix(uSun.y, max(uSun.y, 0.34), cover), getShadowMask());
          // Far off, the lawn settles into the color of the painted field behind it.
          float far = smoothstep(50.0, 165.0, distance(vW.xz, cameraPosition.xz)) * smoothstep(0.34, 0.16, cameraPosition.y / max(1.0, distance(vW, cameraPosition)));
          c = mix(c, mix(vec3(0.42, 0.47, 0.13), vec3(0.50, 0.44, 0.24), uDormant) * mix(uLight, vec3(1.0), 0.5) * 0.92 * (0.9 + 0.2 * big.r), far * 0.9 * (1.0 - uSnow));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN).rotateX(-Math.PI / 2), mat);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Redraw the paths when a bed moved. */
  lay(g: Garden, center: THREE.Vector3, pathIn = 20): void {
    this.mesh.position.set(Math.round(center.x / 20) * 20, 0, Math.round(center.z / 20) * 20);
    const key = g.beds.map((b) => `${b.x},${b.y},${b.w},${b.l},${b.rot},${b.shape},${b.arm ?? ''}`).join('|') + pathIn;
    if (key === this.key) return;
    this.key = key;
    const c = this.canvas.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.filter = 'none';
    c.fillStyle = '#000';
    c.fillRect(0, 0, MASK, MASK);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    // Bark goes round beds. Pots stand straight on the grass or the patio.
    const beds = g.beds.filter((b) => Math.max(b.w, b.l) >= 34);
    for (const b of beds) {
      const r = Math.hypot(b.w, b.l) / 2;
      x0 = Math.min(x0, b.x - r); x1 = Math.max(x1, b.x + r);
      y0 = Math.min(y0, b.y - r); y1 = Math.max(y1, b.y + r);
    }
    if (!Number.isFinite(x0)) { x0 = y0 = -60; x1 = y1 = 60; }
    const m = pathIn * 2.6;
    const size = Math.max(x1 - x0, y1 - y0) + 2 * m;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const k = MASK / size;
    c.filter = `blur(${Math.max(1, pathIn * 0.34 * k).toFixed(1)}px)`;
    c.translate(MASK / 2, MASK / 2);
    c.scale(k, k);
    c.translate(-cx, -cy);
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineJoin = 'round';
    for (const b of beds) {
      c.save();
      c.translate(b.x, b.y);
      c.rotate((b.rot * Math.PI) / 180);
      c.beginPath();
      outline(b).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fill();
      c.lineWidth = pathIn * 2;
      c.stroke();
      c.restore();
    }
    this.tex.needsUpdate = true;
    const u = this.mesh.material.uniforms;
    (u.uBox!.value as THREE.Vector4).set((cx - size / 2) / 12, (cy - size / 2) / 12, 12 / size, 12 / size);
  }
}
