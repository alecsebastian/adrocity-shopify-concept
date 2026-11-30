import { Vector4, type Material, type WebGLProgramParametersWithUniforms, type IUniform } from 'three';
import { IRONBOW_GLSL_LINEAR, NOISE_GLSL } from './ironbow';

/**
 * Thermal ("infrared") shading.
 *
 * Every visible material is patched so a fragment can be rendered either as the normal
 * lit PBR result or as a heat reading mapped through the ironbow LUT. Which one is decided
 * per pixel by the lens: a screen-space circle (uLens: x, y, radius, feather in device px,
 * GL coordinates). The whole-screen "flip" is the same lens with a huge radius, so the
 * effect costs one pass and a few ALU ops per fragment.
 */
export const thermalUniforms = {
  uLens: { value: new Vector4(-9999, -9999, 0, 40) },
  /** Whole frame in infrared, room included (the flip, the 404). */
  uIrAll: { value: 0 },
  /** Objects only in infrared (the header IR toggle). */
  uIrObjects: { value: 0 },
  uTime: { value: 0 },
};

export type ThermalKind = 'solid' | 'glass' | 'sauce' | 'wax' | 'label';

export interface ThermalOptions {
  heat: IUniform<number>;
  /** Per-object infrared amount (spectrum ghosts, hover reads). */
  irSelf?: IUniform<number>;
  kind: ThermalKind;
  /** How much the reading varies with facing (rim cooler). */
  rim?: number;
  /** Object-space vertical heat gradient (heat rises). */
  rise?: number;
  /** Extra shader chunks for the sauce (flecks, inner glow). */
  sauce?: { flecks: boolean; glow: IUniform<any>; deep: IUniform<any>; scale?: number };
}

const THERMAL_PARS = /* glsl */ `
uniform vec4 uLens;
uniform float uIrAll;
uniform float uIrObjects;
uniform float uIrSelf;
uniform float uTime;
uniform float uHeat;
varying vec3 vIrObj;
${NOISE_GLSL}
${IRONBOW_GLSL_LINEAR}
/** The camera itself: the hand-held lens and the whole-frame flip. Full thermal replacement. */
float irLensOnly() {
  float d = length(gl_FragCoord.xy - uLens.xy);
  float m = 1.0 - smoothstep(uLens.z - uLens.w, uLens.z, d);
  return max(m, uIrAll);
}
/** Objects shown "in infrared" outside the lens (spectrum ghosts, header toggle): graded, detail kept. */
float irSelfMask() {
  return max(uIrObjects, uIrSelf);
}
/** Soft highlight knee: heat may glow, but never clips to flat white. */
vec3 irKnee(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  const float k = 0.86;
  if (m > k) c *= (k + (1.0 - exp(-(m - k) * 3.0)) * (0.97 - k)) / m;
  return c;
}
`;

export function thermalize<T extends Material>(material: T, opts: ThermalOptions): T {
  const rim = (opts.rim ?? 0.3).toFixed(3);
  const rise = (opts.rise ?? 0.12).toFixed(3);
  const kind = opts.kind;
  const prev = material.onBeforeCompile;
  // graded IR = ramp(heat) * (floor + gain * lit luminance): labels keep their type, sauce keeps its body
  const grade = ({ label: [0.4, 1.4], sauce: [0.78, 0.9], wax: [0.62, 1.0], solid: [0.55, 1.1], glass: [0.6, 1.0] } as const)[kind];

  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    prev?.call(material, shader, renderer);
    shader.uniforms.uLens = thermalUniforms.uLens;
    shader.uniforms.uIrAll = thermalUniforms.uIrAll;
    shader.uniforms.uIrObjects = thermalUniforms.uIrObjects;
    shader.uniforms.uIrSelf = opts.irSelf ?? { value: 0 };
    shader.uniforms.uTime = thermalUniforms.uTime;
    shader.uniforms.uHeat = opts.heat;
    if (opts.sauce) {
      shader.uniforms.uSauceGlow = opts.sauce.glow;
      shader.uniforms.uSauceDeep = opts.sauce.deep;
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIrObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIrObj = position;');

    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${THERMAL_PARS}`);

    if (opts.sauce) {
      // Seeds and chilli flakes suspended in the sauce, plus light bleeding through thin edges.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSauceGlow;\nuniform vec3 uSauceDeep;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            // Opaque fermented puree: broad colour drift (fresher orange-red pockets, darker roasted
            // patches), mottled pulp, irregular pepper-skin flakes and pale chilli seeds.
            vec3 p = vIrObj * ${(opts.sauce.scale ?? 1).toFixed(3)};
            float drift = irNoise(p * 4.0 + 3.7);
            float pulp = irNoise(p * 12.0) * 0.6 + irNoise(p * 31.0) * 0.4;
            vec3 base = diffuseColor.rgb * mix(0.52, 1.2, smoothstep(0.25, 0.75, pulp));
            base = mix(base, base * vec3(1.3, 0.92, 0.72), smoothstep(0.55, 0.82, drift) * 0.7);
            base = mix(base, base * vec3(0.62, 0.48, 0.44), smoothstep(0.45, 0.18, drift) * 0.55);
            vec3 wp = p * 46.0 + (vec3(irNoise(p * 70.0), irNoise(p * 70.0 + 9.1), irNoise(p * 70.0 + 4.7)) - 0.5) * 1.1;
            vec3 ci = floor(wp); vec3 cf = fract(wp);
            vec3 cc = vec3(irHash3(ci + 3.1), irHash3(ci + 7.3), irHash3(ci + 11.7)) * 0.6 + 0.2;
            float fr = 0.09 + 0.24 * irHash3(ci) * irHash3(ci + 5.5);
            float flake = step(0.38, irHash3(ci + 17.0)) * (1.0 - smoothstep(fr * 0.7, fr, length(cf - cc)));
            // seeds: flat pale discs, sparse, a little elongated
            vec3 sp = p * 64.0;
            vec3 si = floor(sp); vec3 sf = fract(sp);
            vec3 sc = vec3(irHash3(si + 1.3), irHash3(si + 2.9), irHash3(si + 6.1)) * 0.6 + 0.2;
            vec3 sd = (sf - sc) * vec3(1.0, 1.6, 1.0);
            float seed = step(0.72, irHash3(si + 23.0)) * (1.0 - smoothstep(0.1, 0.15, length(sd)));
            vec3 flakeCol = mix(base * 2.2, vec3(0.6, 0.14, 0.03), 0.8);
            base = mix(base, flakeCol, flake * 0.85);
            base = mix(base, vec3(0.78, 0.62, 0.36), seed * 0.9);
            // thick centre carries colour, grazing edges fall to the deep tone
            float facingC = abs(dot(normalize(vNormal), normalize(vViewPosition)));
            diffuseColor.rgb = mix(uSauceDeep, base, smoothstep(0.05, 0.75, facingC));
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
            // light passing through the body of the sauce
            // only a little: the sauce is an opaque purée, not a jelly
            totalEmissiveRadiance += uSauceGlow * pow(facing, 2.5) * 0.16;
          }`,
        );
    }

    // IR composite happens after tone mapping so the LUT colours land exactly.
    const solidIr = /* glsl */ `
      {
        float lensM = irLensOnly();
        float selfM = irSelfMask();
        if (lensM > 0.001 || selfM > 0.001) {
          vec3 vd = normalize(vViewPosition);
          float facing = abs(dot(normalize(normal), vd));
          float h = 0.06 + uHeat * 0.98 * mix(1.0 - ${rim}, 1.0, pow(facing, 0.7));
          h += (vIrObj.y - 0.8) * ${rise};
          ${kind === 'label' ? 'h += (0.75 - dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * 0.16;' : ''}
          h += (irNoise(vIrObj * 5.0 + vec3(0.0, -uTime * 0.35, uTime * 0.1)) - 0.5) * 0.09;
          float grain = 0.96 + 0.08 * irHash(gl_FragCoord.xy * 0.5 + fract(uTime) * 91.0);
          vec3 full = irKnee(ironbowLinear(h) * grain);
          vec3 orig = gl_FragColor.rgb;
          float lum = dot(orig, vec3(0.2126, 0.7152, 0.0722));
          // graded: the heat colour carried by the object's own light. Never past the amber
          // end of the ramp, and lit highlights (glass glints, label paper) still show through.
          vec3 graded = ironbowLinear(min(h, 0.84)) * (${grade[0].toFixed(2)} + ${grade[1].toFixed(2)} * lum);
          graded += max(orig - 0.55, 0.0) * 0.6;
          graded = irKnee(graded);
          ${
            kind === 'glass'
              ? `gl_FragColor.rgb = mix(gl_FragColor.rgb, irKnee(gl_FragColor.rgb * (0.55 + ironbowLinear(min(h, 0.8)) * 1.3)), selfM * 0.85);
          gl_FragColor = mix(gl_FragColor, vec4(full * 0.18, 0.18), lensM);`
              : `gl_FragColor.rgb = mix(orig, graded, selfM);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, full, lensM);
          gl_FragColor.a = mix(gl_FragColor.a, 1.0, max(lensM, selfM));`
          }
        }
      }
    `;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `#include <tonemapping_fragment>\n${solidIr}`,
    );
  };

  // Programs must differ per kind so three does not share a cached program between them.
  const key = `thermal-${kind}-${opts.sauce ? 's' + (opts.sauce.scale ?? 1) : ''}-${rim}-${rise}`;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}${key}`;
  return material;
}
