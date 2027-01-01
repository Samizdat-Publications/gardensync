// What you see when you stand in the garden and look up: farm country under a summer sky. One painting,
// wrapped round the yard and mirrored so that it joins itself.
import * as THREE from 'three';
import { shared } from './paint';

const R = 172, PARTS = 4;

export class Horizon {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  constructor(picture: THREE.Texture) {
    picture.wrapS = THREE.MirroredRepeatWrapping;
    const wide = (2 * Math.PI * R) / PARTS, tall = wide * (734 / 1316);
    const g = new THREE.CylinderGeometry(R, R, tall, 64, 1, true);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { map: { value: picture }, uLight: shared.uLight, uDormant: shared.uDormant, uSnow: shared.uSnow, uSun: shared.uSun },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec3 uLight, uSun; uniform float uDormant, uSnow; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(map, vec2(vUv.x * ${PARTS.toFixed(1)} + 0.5, vUv.y)).rgb;
          float land = smoothstep(0.02, 0.10, max(c.r, c.g) - c.b * 1.02) * step(vUv.y, 0.45);
          float l = dot(c, vec3(0.3, 0.6, 0.1));
          c = mix(c, vec3(1.18, 1.0, 0.72) * l, uDormant * 0.75 * land);
          c = mix(c, mix(vec3(0.78, 0.83, 0.9), vec3(0.93, 0.95, 0.98), smoothstep(0.05, 0.3, l)), uSnow * 0.8 * land);
          // Winter sky is paler; low sun warms everything a little.
          c = mix(c, vec3(0.72, 0.78, 0.83), uDormant * 0.45 * (1.0 - land));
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
}
