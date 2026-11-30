import {
  BufferGeometry,
  CustomBlending,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector4,
} from 'three';
import { thermalUniforms } from './thermal';
import { IRONBOW_GLSL_SRGB, NOISE_GLSL } from './ironbow';

export const MAX_HALOS = 8;

/**
 * The infrared room. A full-screen triangle drawn behind everything, visible only inside
 * the lens. It renders a cold, slowly convecting field, residual heat halos around each
 * object (fed from projected bottle positions), isotherm contour lines and sensor texture.
 * Outside the lens it is fully transparent so the DOM page shows through.
 */
export function createBackdrop() {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const halos = Array.from({ length: MAX_HALOS }, () => new Vector4(0, 0, 0, 0));
  const uniforms = {
    uLens: thermalUniforms.uLens,
    uIrAll: thermalUniforms.uIrAll,
    uTime: thermalUniforms.uTime,
    uRes: { value: new Vector2(1, 1) },
    uHalos: { value: halos },
    uCold: { value: 0.1 },
    uContours: { value: 1 },
  };
  const mat = new ShaderMaterial({
    uniforms,
    // Drawn first in the opaque pass (renderOrder -1000) so objects composite over it.
    transparent: false,
    depthTest: false,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uLens; uniform float uIrAll; uniform float uTime; uniform vec2 uRes;
      uniform vec4 uHalos[${MAX_HALOS}]; uniform float uCold; uniform float uContours;
      ${NOISE_GLSL}
      ${IRONBOW_GLSL_SRGB}
      void main() {
        vec2 p = gl_FragCoord.xy;
        float d = length(p - uLens.xy);
        float lens = max(1.0 - smoothstep(uLens.z - uLens.w, uLens.z, d), uIrAll);
        if (lens < 0.002) { gl_FragColor = vec4(0.0); return; }
        vec2 uv = p / uRes.y;
        // cold room: slow convection
        float h = uCold;
        h += (irNoise(vec3(uv * 2.2, uTime * 0.05)) - 0.5) * 0.08;
        h += (irNoise(vec3(uv * 6.0 + 3.0, uTime * 0.11)) - 0.5) * 0.03;
        // warmer floor, cooler ceiling
        h += (0.5 - p.y / uRes.y) * 0.05;
        // residual heat around objects
        for (int i = 0; i < ${MAX_HALOS}; i++) {
          vec4 hl = uHalos[i];
          if (hl.z <= 0.0) continue;
          vec2 q = (p - hl.xy) / hl.z;
          q.y *= 0.5;
          float k = exp(-dot(q, q) * 2.2);
          h += hl.w * k * 0.2;
        }
        h = clamp(h, 0.0, 1.0);
        // isotherm contours
        float steps = 18.0;
        float f = fract(h * steps);
        float w = fwidth(h * steps) * 1.2;
        float line = (1.0 - smoothstep(0.0, w, f)) * uContours;
        vec3 col = ironbowSRGB(h);
        col = mix(col, ironbowSRGB(h + 0.08), line * 0.55);
        // sensor: grain + faint scanlines + vignette towards the lens edge
        col *= 0.94 + 0.1 * irHash(p * 0.7 + fract(uTime * 7.0) * 61.0);
        col *= 0.97 + 0.03 * sin(p.y * 1.7);
        float edge = uIrAll > 0.5 ? 1.0 : smoothstep(uLens.z, uLens.z * 0.55, d);
        col *= mix(0.78, 1.0, edge);
        gl_FragColor = vec4(col * lens, lens);
      }`,
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, uniforms, halos };
}
