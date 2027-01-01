// What you see when you stand in the garden and look up: farm country under an open sky. Four paintings
// of the same hills, one for each season, wrapped round the yard and mirrored so that they join themselves.
import * as THREE from 'three';
import { shared } from './paint';
import type { Season } from './props';

const R = 172, PARTS = 4;
type Kind = 'spring' | 'fall' | 'bare';

export class Horizon {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private asked = new Set<Kind>();
  private u: Record<string, { value: unknown }>;
  /** `picture` fetches a painting; the other seasons are only fetched once they are about to be seen. */
  constructor(private picture: (path: string) => THREE.Texture) {
    const wide = (2 * Math.PI * R) / PARTS, tall = wide * (734 / 1316);
    const summer = this.wrap('horizon');
    this.u = { summer: { value: summer }, spring: { value: summer }, fall: { value: summer }, bare: { value: summer }, uMix: { value: new THREE.Vector3() }, uLight: shared.uLight, uSnow: shared.uSnow };
    const g = new THREE.CylinderGeometry(R, R, tall, 64, 1, true);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: this.u,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D summer, spring, fall, bare; uniform vec3 uLight, uMix; uniform float uSnow; varying vec2 vUv;
        void main() {
          vec2 at = vec2(vUv.x * ${PARTS.toFixed(1)} + 0.5, vUv.y);
          vec3 c = texture2D(summer, at).rgb * (1.0 - uMix.x - uMix.y - uMix.z);
          c += texture2D(spring, at).rgb * uMix.x + texture2D(fall, at).rgb * uMix.y + texture2D(bare, at).rgb * uMix.z;
          float land = smoothstep(0.02, 0.10, max(c.r, c.g) - c.b * 1.02) * step(vUv.y, 0.45);
          float l = dot(c, vec3(0.3, 0.6, 0.1));
          c = mix(c, mix(vec3(0.66, 0.71, 0.79), vec3(0.93, 0.95, 0.98), smoothstep(0.05, 0.26, l)), uSnow * 0.85 * land);
          c *= mix(vec3(1.0), uLight / 1.16, 0.12 + 0.45 * land);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.position.y = tall / 2 - 0.235 * tall;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.visible = false;
  }
  private wrap(name: string): THREE.Texture {
    const t = this.picture(`sky/${name}.webp`);
    t.wrapS = THREE.MirroredRepeatWrapping;
    return t;
  }
  /** How much of each season there is. A painting that has not arrived yet leaves its share to summer. */
  show(s: Season): void {
    if (!this.mesh.visible) return;
    const want = { spring: s.spring, fall: s.fall, bare: s.dormant } as const, mix = this.u.uMix!.value as THREE.Vector3;
    const got = (k: Kind): number => {
      if (want[k] < 0.01) return 0;
      if (!this.asked.has(k)) { this.asked.add(k); this.u[k]!.value = this.wrap(k); }
      const img = (this.u[k]!.value as THREE.Texture).image as { width?: number } | null | undefined;
      return img?.width ? want[k] : 0;
    };
    const a = got('spring'), b = got('fall'), c = got('bare'), all = Math.max(1, a + b + c);
    mix.set(a / all, b / all, c / all);
  }
}
