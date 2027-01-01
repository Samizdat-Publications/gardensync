// A little soil thrown up where something is planted or a bed is set down. It answers the hand, so it
// is over in half a second and never plays by itself.
import * as THREE from 'three';
import { shared } from './paint';

const LIFE = 0.62, EACH = 30, MOST = 24;

export class Puff {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private from = { value: -10 };
  /** Pixels a one foot thing covers at a distance of one foot. */
  readonly px = { value: 1500 };
  constructor() {
    const g = new THREE.BufferGeometry(), n = EACH * MOST;
    for (const k of ['position', 'go']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('bit', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, uniforms: { uTime: shared.uTime, uFrom: this.from, uLight: shared.uLight, uPx: this.px },
      vertexShader: /* glsl */ `
        attribute vec3 go; attribute vec2 bit; varying float vA; varying float vS; uniform float uTime, uFrom, uPx;
        void main() {
          float t = (uTime - uFrom) / ${LIFE.toFixed(2)};
          float s = t * ${LIFE.toFixed(2)};
          vec3 p = position + go * s + vec3(0.0, -5.2 * s * s, 0.0);
          p.y = max(p.y, position.y);
          vA = t < 0.0 || t > 1.0 ? 0.0 : 1.0 - smoothstep(0.55, 1.0, t);
          vS = bit.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(bit.x * uPx / gl_Position.w, 2.0, 22.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vS; uniform vec3 uLight;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          if (vA <= 0.0 || length(q) + 0.05 * sin(atan(q.y, q.x) * 3.0 + vS * 40.0) > 0.42) discard;
          gl_FragColor = vec4(mix(vec3(0.045, 0.022, 0.011), vec3(0.22, 0.125, 0.068), vS) * uLight, vA);
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.visible = false;
  }
  /** Feet, at the top of the soil. Many plants share the soil that one would throw. */
  at(spots: readonly (readonly [number, number, number])[], spread = 0.12): void {
    const g = this.points.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, go = g.getAttribute('go') as THREE.BufferAttribute, bit = g.getAttribute('bit') as THREE.BufferAttribute;
    const list = spots.length > MOST ? spots.filter((_, i) => i % Math.ceil(spots.length / MOST) === 0) : spots;
    const each = Math.max(5, Math.min(EACH, Math.round(70 / list.length)));
    let n = 0;
    for (const [x, y, z] of list) {
      for (let i = 0; i < each; i++, n++) {
        const a = Math.random() * Math.PI * 2, r = Math.random();
        pos.setXYZ(n, x + Math.cos(a) * spread * r, y + 0.02, z + Math.sin(a) * spread * r);
        go.setXYZ(n, Math.cos(a) * (0.6 + r * 1.5), 1 + Math.random() * 1.7, Math.sin(a) * (0.6 + r * 1.5) + 0.3);
        bit.setXY(n, 0.05 + Math.random() ** 2 * 0.13, Math.random());
      }
    }
    for (const b of [pos, go, bit]) b.needsUpdate = true;
    g.setDrawRange(0, n);
    this.from.value = shared.uTime.value;
    this.points.visible = true;
  }
  /** True while there is still soil in the air. */
  step(): boolean {
    if (this.points.visible && shared.uTime.value - this.from.value > LIFE) this.points.visible = false;
    return this.points.visible;
  }
}
