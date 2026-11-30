import {
  BackSide,
  CanvasTexture,
  Color,
  CustomBlending,
  FrontSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Plane,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Material,
  type WebGLRenderer,
  type IUniform,
} from 'three';
import type { Sauce } from '../../../data/products';
import { bottleGeometries, DIM, MASTER_DRIPS, waxGeometry } from './geometry';
import { buildLabelTextures } from './label';
import { thermalize, thermalUniforms } from '../thermal';
import { IRONBOW_GLSL_SRGB } from '../ironbow';
import type { Tier } from '../../tier';

/**
 * Thin glass without a transmission pass: the shader outputs premultiplied colour where
 * RGB is only the specular reflection and alpha is a fresnel term. With ONE /
 * ONE_MINUS_SRC_ALPHA blending the result is "what is behind, darkened at grazing angles,
 * plus reflections", which is how thin flint glass actually reads.
 */
function glassMaterial(side: typeof FrontSide | typeof BackSide, tier: Tier, heat: IUniform<number>, irSelf: IUniform<number>) {
  const m = new MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.04,
    clearcoat: tier === 'high' ? 1 : 0,
    clearcoatRoughness: 0.03,
    ior: 1.5,
    specularIntensity: 1,
    envMapIntensity: side === BackSide ? 0.15 : 0.3,
    transparent: true,
    depthWrite: false,
    side,
  });
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  // NB: do not set premultipliedAlpha here; the shader already outputs premultiplied colour
  // and three would multiply RGB by alpha a second time, wiping out the reflections.
  const base = side === BackSide ? 0.02 : 0.035;
  const edge = side === BackSide ? 0.2 : 0.32;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      {
        vec3 vdir = normalize(vViewPosition);
        float ndv = clamp(abs(dot(normal, vdir)), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 2.6);
        vec3 spec = reflectedLight.indirectSpecular + reflectedLight.directSpecular * 0.15;
        // studio strips locked to the camera, as in a product shoot
        vec3 nv = normalize(normal);
        float vy = 1.0 - smoothstep(0.55, 0.95, abs(nv.y));
        float d1 = abs(nv.x + 0.4);
        float d2 = (nv.x - 0.7) / 0.035;
        float s1 = (1.0 - smoothstep(0.06, 0.14, d1)) * 0.9;
        float s2 = exp(-d2 * d2) * 0.22;
        spec += vec3(1.0, 0.985, 0.96) * (s1 + s2) * vy * ${side === BackSide ? '0.04' : '0.55'};
        #ifdef USE_CLEARCOAT
          spec += (clearcoatSpecularIndirect + clearcoatSpecularDirect) * material.clearcoat;
        #endif
        spec *= mix(1.0, 0.45, fres);
        float a = clamp(${base.toFixed(3)} + fres * ${edge.toFixed(3)}, 0.0, 0.92);
        vec3 tint = vec3(0.10, 0.12, 0.11) * a;
        gl_FragColor = vec4(tint + spec * ${side === BackSide ? '0.45' : '0.7'}, a);
      }`,
    );
  };
  m.customProgramCacheKey = () => `glass-${side}-${tier}`;
  return thermalize(m, { heat, irSelf, kind: 'glass' });
}

/** Contact shadow, plus a warm footprint when seen in infrared. */
function shadowMaterial(heat: IUniform<number>, irSelf: IUniform<number>) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(0.35, 'rgba(0,0,0,0.6)');
  grd.addColorStop(0.7, 'rgba(0,0,0,0.12)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(c);
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: {
      map: { value: tex },
      uOpacity: { value: 0.55 },
      uHeat: heat,
      uLens: thermalUniforms.uLens,
      uIrAll: thermalUniforms.uIrAll,
      uIrObjects: thermalUniforms.uIrObjects,
      uIrSelf: irSelf,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uOpacity; uniform float uHeat; uniform vec4 uLens; uniform float uIrAll; uniform float uIrObjects; uniform float uIrSelf;
      varying vec2 vUv;
      ${IRONBOW_GLSL_SRGB}
      void main() {
        float a = texture2D(map, vUv).a;
        float d = length(gl_FragCoord.xy - uLens.xy);
        float ir = max(max(1.0 - smoothstep(uLens.z - uLens.w, uLens.z, d), uIrAll), max(uIrObjects, uIrSelf));
        vec4 vis = vec4(0.0, 0.0, 0.0, a * uOpacity);
        float h = 0.12 + a * uHeat * 0.55;
        vec4 irc = vec4(ironbowSRGB(h) * a * 0.8, a * 0.8);
        gl_FragColor = mix(vis, irc, ir);
      }`,
  });
}

export class Bottle {
  readonly sauce: Sauce;
  readonly root = new Group(); // placed by rigs (position, scale)
  readonly spin = new Group(); // rotation/tilt around the bottle's own centre
  readonly heat: IUniform<number>;
  /** 0 = visible light, 1 = seen in infrared. Per bottle. */
  readonly irSelf: IUniform<number> = { value: 0 };
  private labelHeat: IUniform<number>;
  private waxHeat: IUniform<number>;
  readonly shadow: Mesh;
  private wax: Mesh;
  /** World-space plane used by the dip sequence to reveal the wax. Off by default. */
  readonly waxClip = new Plane(new Vector3(0, -1, 0), 1e6);
  private materials: Material[] = [];
  private textures: { dispose(): void }[] = [];
  /** Normalised height so rigs can size bottles to DOM boxes. */
  static readonly HEIGHT = DIM.height;

  constructor(sauce: Sauce, renderer: WebGLRenderer, tier: Tier) {
    this.sauce = sauce;
    this.heat = { value: sauce.heat };
    this.labelHeat = { value: sauce.heat * 0.86 };
    this.waxHeat = { value: sauce.heat * 0.6 };
    const g = bottleGeometries(tier === 'high' ? 96 : 64);
    const tex = buildLabelTextures(sauce, renderer, tier === 'high' ? 2048 : 1024);
    this.textures.push(tex.label, tex.labelMask, tex.band, tex.bandMask);

    const Std = tier === 'high' ? MeshPhysicalMaterial : MeshStandardMaterial;

    // Sauce
    const sauceMat = new Std({
      color: new Color(sauce.sauce),
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 0.25,
    });
    const glow = { value: new Color(sauce.sauce).multiplyScalar(0.12) };
    const deep = { value: new Color(sauce.sauceDeep) };
    thermalize(sauceMat, { heat: this.heat, irSelf: this.irSelf, kind: 'sauce', rim: 0.25, sauce: { flecks: true, glow, deep } });
    const sauceMesh = new Mesh(g.sauce, sauceMat);
    sauceMesh.renderOrder = 0;

    // Label: paper, ink and foil from one packed mask
    const labelMat = new MeshStandardMaterial({
      map: tex.label,
      roughnessMap: tex.labelMask,
      metalnessMap: tex.labelMask,
      bumpMap: tex.labelMask,
      bumpScale: tier === 'high' ? 1.2 : 0.8,
      roughness: 1,
      metalness: 1,
      envMapIntensity: 0.95,
    });
    thermalize(labelMat, { heat: this.labelHeat, irSelf: this.irSelf, kind: 'label', rim: 0.35 });
    const label = new Mesh(g.label, labelMat);

    const bandMat = new MeshStandardMaterial({
      map: tex.band,
      roughnessMap: tex.bandMask,
      metalnessMap: tex.bandMask,
      bumpMap: tex.bandMask,
      bumpScale: 0.6,
      roughness: 1,
      metalness: 1,
    });
    thermalize(bandMat, { heat: this.heat, irSelf: this.irSelf, kind: 'label', rim: 0.35 });
    const band = new Mesh(g.band, bandMat);

    // Wax
    const waxColour = new Color(sauce.wax);
    const waxMat = new Std({
      color: waxColour,
      // satin wax: soft broad highlight, no lacquer (matches the master)
      roughness: 0.42,
      metalness: 0,
      envMapIntensity: 0.55,
      ...(tier === 'high' ? { clearcoat: 0.18, clearcoatRoughness: 0.4, sheen: 0.3, sheenColor: new Color(sauce.wax).lerp(new Color(1, 1, 1), 0.35), sheenRoughness: 0.6 } : {}),
    });
    // a little light scattering through thin wax
    waxMat.emissive = waxColour.clone().multiplyScalar(sauce.level === 5 ? 0.02 : 0.025);
    thermalize(waxMat, { heat: this.waxHeat, irSelf: this.irSelf, kind: 'wax', rim: 0.3 });
    waxMat.clippingPlanes = [this.waxClip];
    this.wax = new Mesh(waxGeometry(sauce.seed, tier === 'high' ? 128 : 80, sauce.slug === 'red-shift' ? MASTER_DRIPS : undefined), waxMat);

    // Glass
    const glassBack = new Mesh(g.glass, glassMaterial(BackSide, tier, this.heat, this.irSelf));
    glassBack.renderOrder = 5;
    const glassFront = new Mesh(g.glass, glassMaterial(FrontSide, tier, this.heat, this.irSelf));
    glassFront.renderOrder = 6;
    glassFront.material.depthWrite = false;

    // Shadow
    this.shadow = new Mesh(new PlaneGeometry(1.1, 1.1), shadowMaterial(this.heat, this.irSelf));
    this.shadow.userData.auditSkip = true; // a soft contact shadow is not an object over text
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.002;
    this.shadow.renderOrder = -1;

    // Rotate around the visual centre, not the base.
    const pivot = new Group();
    pivot.position.y = -DIM.height * 0.5;
    pivot.add(sauceMesh, label, band, this.wax);
    if (tier === 'high') pivot.add(glassBack);
    pivot.add(glassFront);
    this.spin.position.y = DIM.height * 0.5;
    this.spin.add(pivot);
    this.root.add(this.spin, this.shadow);

    for (const m of [sauceMat, labelMat, bandMat, waxMat, glassFront.material, glassBack.material, this.shadow.material])
      this.materials.push(m as Material);
  }

  /** Multiplier on the sauce's own temperature (used for ignition / cool-down moments). */
  setHeat(k: number) {
    this.heat.value = this.sauce.heat * k;
    this.labelHeat.value = this.sauce.heat * 0.86 * k;
    this.waxHeat.value = this.sauce.heat * 0.6 * k;
  }

  /**
   * Dip sequence: wax is only shown above this height in the bottle's own units
   * (0 = base, ~1.84 = top of the seal). Infinity shows all of it.
   */
  waxReveal = -Infinity;
  private _a = new Vector3();
  private _b = new Vector3();

  /** Called by the director after transforms are applied. */
  updateWaxClip() {
    if (!Number.isFinite(this.waxReveal)) {
      this.waxClip.set(this.waxClip.normal.set(0, -1, 0), 1e6);
      return;
    }
    const pivot = this.spin.children[0];
    pivot.updateWorldMatrix(true, false);
    pivot.localToWorld(this._a.set(0, this.waxReveal, 0));
    pivot.localToWorld(this._b.set(0, this.waxReveal + 1, 0));
    const n = this._b.sub(this._a).normalize();
    this.waxClip.setFromNormalAndCoplanarPoint(n, this._a);
  }

  set shadowOpacity(v: number) {
    (this.shadow.material as ShaderMaterial).uniforms.uOpacity.value = v;
  }

  dispose() {
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.wax.geometry.dispose();
    this.shadow.geometry.dispose();
  }
}
