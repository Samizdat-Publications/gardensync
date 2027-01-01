// The one light model everything in the garden shares. Textures are finished paintings, so nothing here
// shines: a surface is either in the sun or in a cool tinted shadow, with one soft step between.
import * as THREE from 'three';

/** World units are feet. */
export const FT = 1 / 12;

export const shared = {
  uSun: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() },
  uLight: { value: new THREE.Color(1.06, 1.02, 0.94) },
  uShade: { value: new THREE.Color(0.36, 0.47, 0.56) },
  uTime: { value: 0 },
  uWind: { value: 1 },
  /** 0 bare, 1 covered. */
  uSnow: { value: 0 },
  /** 0 summer green, 1 winter straw. */
  uDormant: { value: 0 },
  uLeaves: { value: 0 },
  /** 0 dry, 1 just rained. */
  uWet: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
};

/** Soft cloudy noise in four channels, used for ragged edges and slow color drift. Tiles. */
export function noiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(size * size);
    for (let oct = 0, cells = 4 + c * 2, amp = 1; oct < 5; oct++, cells *= 2, amp *= 0.55) {
      const g = Array.from({ length: cells * cells }, rnd);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * cells, fy = (y / size) * cells;
          const ix = Math.floor(fx), iy = Math.floor(fy);
          const tx = fx - ix, ty = fy - iy;
          const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
          const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)]!;
          const a = at(ix, iy) * (1 - ux) + at(ix + 1, iy) * ux;
          const b = at(ix, iy + 1) * (1 - ux) + at(ix + 1, iy + 1) * ux;
          sum[y * size + x]! += amp * (a * (1 - uy) + b * uy);
        }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = ((sum[i]! - lo) / (hi - lo)) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export const LIGHT_PARS = /* glsl */ `
uniform vec3 uSun, uLight, uShade;
uniform float uSnow, uWet;
uniform sampler2D uNoise;
vec3 inLight(vec3 paint, float facing, float shadow) {
  float lit = shadow * smoothstep(-0.02, 0.38, facing);
  return paint * mix(uShade, uLight, lit);
}
`;

export const VERT_PARS = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
`;
export const FRAG_PARS = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${LIGHT_PARS}
`;

export function withLights(u: Record<string, { value: unknown }>): Record<string, { value: unknown }> {
  return { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared, ...u } as Record<string, { value: unknown }>;
}

export interface SurfaceOptions {
  map: THREE.Texture;
  tint?: THREE.ColorRepresentation;
  /** Lets a picture (bed name, stencil) be painted over the surface. */
  side?: THREE.Side;
  /** Darkens toward the ground, feet of reach. */
  ground?: number;
  /** Ribs or grain direction wants a stronger side light. */
  relief?: number;
}

/** Boards, metal, clay, stone: anything solid. UVs are already in texture repeats. */
export function surface(o: SurfaceOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    side: o.side ?? THREE.FrontSide,
    uniforms: withLights({
      map: { value: o.map },
      uTint: { value: new THREE.Color(o.tint ?? 0xffffff) },
      uGround: { value: o.ground ?? 0.5 },
      uThin: { value: 0 },
    }),
    vertexShader: /* glsl */ `
      ${VERT_PARS}
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vUv = uv;
        vec3 transformedNormal = normalMatrix * normal;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vW = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${FRAG_PARS}
      uniform sampler2D map; uniform vec3 uTint; uniform float uGround, uThin;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vec3 paint = texture2D(map, vUv).rgb * uTint;
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        float drift = texture2D(uNoise, vW.xz * 0.11 + vW.y * 0.07).r;
        paint *= 0.9 + 0.2 * drift;
        // A little grime and bounce where the wall meets the ground.
        float low = smoothstep(0.0, uGround, vW.y);
        paint *= mix(0.62, 1.0, low * 0.7 + 0.3 * smoothstep(0.0, uGround * 0.35, vW.y));
        float snow = smoothstep(0.0, 0.05, uSnow) * smoothstep(0.55, 0.8, n.y) * smoothstep(0.62, 0.76, drift + uSnow * 1.3);
        paint = mix(paint, vec3(0.82, 0.88, 0.95), snow);
        vec3 c = inLight(paint, mix(dot(n, uSun), max(dot(n, uSun), 0.34), snow), getShadowMask());
        gl_FragColor = vec4(c, 1.0 - uThin * 0.74);
        #include <colorspace_fragment>
      }`,
  });
}

/** Soil inside a bed, with room for a live overlay (sun hours, where a plant would fit). */
export function soilSurface(map: THREE.Texture, straw: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: withLights({
      map: { value: map },
      uStraw: { value: straw },
      uMulched: { value: 0 },
      uOverlay: { value: null },
      uOverlayOn: { value: 0 },
      /** Local bed x and z to overlay uv: 1/width, 1/length in feet. */
      uInv: { value: new THREE.Vector2(1, 1) },
    }),
    vertexShader: /* glsl */ `
      ${VERT_PARS}
      varying vec3 vW; varying vec2 vL; varying float vEdge;
      attribute float edge;
      void main() {
        vec3 transformedNormal = normalMatrix * normal;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vW = worldPosition.xyz; vL = position.xz; vEdge = edge;
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${FRAG_PARS}
      uniform sampler2D map, uStraw, uOverlay; uniform float uOverlayOn, uMulched; uniform vec2 uInv;
      varying vec3 vW; varying vec2 vL; varying float vEdge;
      void main() {
        vec2 p = vW.xz;
        vec3 paint = mix(texture2D(map, p * 0.52).rgb, texture2D(map, p.yx * 0.31 + 0.37).rgb, 0.35);
        vec4 n = texture2D(uNoise, p * 0.16);
        paint *= 0.82 + 0.4 * n.r;
        paint = mix(paint, texture2D(uStraw, p * 0.4).rgb, uMulched);
        paint *= mix(1.0, 0.62, uWet);
        paint *= mix(0.55, 1.0, smoothstep(0.0, 1.0, vEdge));
        float snow = smoothstep(0.0, 0.05, uSnow) * smoothstep(0.74, 0.84, n.g + uSnow * 1.3); // dark soil melts first
        paint = mix(paint, vec3(0.82, 0.88, 0.95), snow);
        vec3 c = inLight(paint, mix(uSun.y, max(uSun.y, 0.34), snow), getShadowMask());
        if (uOverlayOn > 0.001) {
          // The brush wanders a little, so one color runs into the next instead of stopping at a ruled edge.
          vec4 wob = texture2D(uNoise, p * 0.9), run = texture2D(uNoise, p * 0.33 + 0.5);
          vec4 o = texture2D(uOverlay, (vL + (wob.rg - 0.5) * 0.34) * uInv + 0.5);
          // Painted over the soil like a wash: the texture still reads through it.
          float grain = 0.75 + 0.5 * texture2D(map, p * 0.52).g / 0.14;
          c = mix(c, o.rgb * clamp(grain, 0.72, 1.18), clamp(o.a * (0.66 + 0.68 * run.g), 0.0, 1.0) * uOverlayOn);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
