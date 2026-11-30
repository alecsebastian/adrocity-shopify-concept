import { Color } from 'three';
import { IRONBOW } from '../../data/products';

// The ironbow colour map in three flavours: CSS (sRGB hex), JS sampler, and GLSL.

export { sampleIronbow, ironbowCss } from '../ramp';

const toVec = (hex: string, linear: boolean) => {
  // three's Color stores linear values when ColorManagement is enabled (default)
  const c = new Color(hex);
  if (!linear) c.convertLinearToSRGB();
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

function glslRamp(name: string, linear: boolean) {
  const lines: string[] = [];
  lines.push(`vec3 ${name}(float t) {`);
  lines.push('  t = clamp(t, 0.0, 1.0);');
  for (let i = 0; i < IRONBOW.length - 1; i++) {
    const [p0, c0] = IRONBOW[i];
    const [p1, c1] = IRONBOW[i + 1];
    lines.push(
      `  if (t <= ${p1.toFixed(3)}) return mix(${toVec(c0, linear)}, ${toVec(c1, linear)}, (t - ${p0.toFixed(3)}) / ${(p1 - p0).toFixed(3)});`,
    );
  }
  lines.push('  return vec3(1.0);');
  lines.push('}');
  return lines.join('\n');
}

// Shared noise helpers used by thermal shading, the backdrop and the sauce flecks.
export const NOISE_GLSL = /* glsl */ `
float irHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float irHash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float irNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(irHash3(i + vec3(0,0,0)), irHash3(i + vec3(1,0,0)), f.x),
                 mix(irHash3(i + vec3(0,1,0)), irHash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(irHash3(i + vec3(0,0,1)), irHash3(i + vec3(1,0,1)), f.x),
                 mix(irHash3(i + vec3(0,1,1)), irHash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

export const IRONBOW_GLSL_LINEAR = glslRamp('ironbowLinear', true);
export const IRONBOW_GLSL_SRGB = glslRamp('ironbowSRGB', false);
