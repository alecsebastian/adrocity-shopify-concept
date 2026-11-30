import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
  type IUniform,
} from 'three';
import { thermalize } from './thermal';
import { mulberry32 } from './bottle/geometry';

/**
 * The liquid moment: a chilli drops into a dish of sauce and throws up a crown.
 *
 * The pool is a height field on a polar grid, displaced in the vertex shader from one
 * scrubbed parameter (tau, 0 at impact, 1 when settled): a crown wall that rises with
 * spiked tips, the cavity under the impact, the Worthington jet that shoots back up,
 * and rings that run out to the rim. Normals come from the same function, so it lights
 * correctly. Droplets thrown from the crown tips are an instanced mesh on ballistic arcs.
 *
 * Units: the dish is 2 wide; the sauce surface is the disc r < POOL_R at y = SURFACE.
 */
export const POOL_R = 0.86;
export const SURFACE = 0.1;

const HEIGHT_GLSL = /* glsl */ `
uniform float uTau;
uniform float uST;
float splashH(vec2 p) {
  float r = length(p);
  float th = atan(p.y, p.x);
  float edge = 1.0 - smoothstep(0.72, 0.86, r);
  // a slow surface swell before and after
  float idle = 0.0012 * sin(r * 14.0 - uST * 1.2) * exp(-r * 2.0);
  if (uTau <= 0.0) return idle * edge;
  float tau = uTau;
  float rc = 0.1 + 0.48 * sqrt(tau);
  float w = 0.03 + 0.07 * tau;
  float rise = sin(3.14159 * clamp(tau * 1.55, 0.0, 1.0));
  // eleven tips, unevenly spaced and of uneven height, as a real crown breaks up
  float warp = th + 0.16 * sin(3.0 * th + 0.7) + 0.08 * sin(7.0 * th);
  float spikes = 1.0 + 0.75 * pow(0.5 + 0.5 * cos(11.0 * warp + 1.3), 7.0) * (0.55 + 0.45 * sin(5.0 * th + 2.0));
  float crown = 0.4 * rise * exp(-pow((r - rc) / w, 2.0)) * spikes;
  // the cavity stays above the dish floor (the sauce is shallow)
  float cav = -0.065 * exp(-pow(r / 0.2, 2.0)) * sin(3.14159 * clamp(tau * 2.6, 0.0, 1.0));
  float jt = clamp((tau - 0.36) / 0.46, 0.0, 1.0);
  float jet = 0.5 * sin(3.14159 * jt) * exp(-pow(r / (0.04 + 0.035 * jt), 2.0));
  float rip = 0.028 * sin(r * 30.0 - tau * 34.0) * exp(-r * 1.8) * smoothstep(0.25, 0.6, tau) * (1.0 - 0.7 * tau);
  return (crown + cav + jet + rip) * edge + idle;
}
vec3 splashN(vec2 p) {
  float e = 0.004;
  float dx = (splashH(p + vec2(e, 0.0)) - splashH(p - vec2(e, 0.0))) / (2.0 * e);
  float dz = (splashH(p + vec2(0.0, e)) - splashH(p - vec2(0.0, e))) / (2.0 * e);
  return normalize(vec3(-dx, 1.0, -dz));
}
`;

/** Polar grid: dense near the centre where the jet and crown live. */
function poolGeometry(rings = 90, segs = 160) {
  const pos: number[] = [0, 0, 0];
  const uv: number[] = [0.5, 0.5];
  const idx: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const r = POOL_R * Math.pow(i / rings, 1.25);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      uv.push(0.5 + Math.cos(a) * 0.5 * (r / POOL_R), 0.5 + Math.sin(a) * 0.5 * (r / POOL_R));
    }
  }
  const at = (i: number, j: number) => (i === 0 ? 0 : 1 + (i - 1) * segs + (j % segs));
  for (let j = 0; j < segs; j++) idx.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Array(pos.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

interface Drop {
  th: number;
  t0: number;
  vr: number;
  vy: number;
  size: number;
}

export class Splash {
  readonly root = new Group();
  readonly tau: IUniform<number> = { value: -1 };
  readonly time: IUniform<number> = { value: 0 };
  private drops: Drop[] = [];
  private dropMesh: InstancedMesh;
  private m = new Matrix4();
  private q = new Quaternion();
  private up = new Vector3(0, 1, 0);
  private v = new Vector3();
  private p = new Vector3();
  private s = new Vector3();

  constructor(sauceColour = '#8e2a17', sauceDeep = '#3a0b07') {
    const heat = { value: 0.66 };
    // glazed stoneware dish, bone white
    const pts: Vector2[] = [];
    const v = (r: number, y: number) => pts.push(new Vector2(r, y));
    v(0, -0.03);
    v(0.66, -0.03);
    v(0.7, -0.005);
    v(0.74, 0.0);
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      v(0.74 + t * 0.26, 0.0 + Math.pow(t, 1.6) * 0.17);
    }
    for (let i = 1; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      v(1.0 - (1 - Math.cos(a)) * 0.025, 0.17 + Math.sin(a) * 0.025);
    }
    v(0.94, 0.16);
    v(POOL_R, SURFACE - 0.005);
    v(0.6, 0.03);
    v(0, 0.025);
    const dishMat = new MeshPhysicalMaterial({ color: new Color('#efe8dc'), roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.1, envMapIntensity: 1 });
    thermalize(dishMat, { heat: { value: 0.46 }, kind: 'solid', rim: 0.3 });
    const dish = new Mesh(new LatheGeometry(pts, 96), dishMat);

    // the sauce
    // the same opaque purée as in the bottles (pulp, flakes, seeds, colour drift), at the dish's
    // scale, with a soft wet sheen rather than a lacquered one
    const sauce = new MeshPhysicalMaterial({
      color: new Color(sauceColour),
      roughness: 0.34,
      clearcoat: 0.45,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.8,
    });
    const puree = { flecks: true, glow: { value: new Color(sauceColour).multiplyScalar(0.06) }, deep: { value: new Color(sauceDeep) }, scale: 0.32 };
    sauce.onBeforeCompile = (sh) => {
      sh.uniforms.uTau = this.tau;
      sh.uniforms.uST = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${HEIGHT_GLSL}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = splashN(position.xz);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += splashH(position.xz);');
    };
    sauce.customProgramCacheKey = () => 'splash-sauce';
    thermalize(sauce, { heat, kind: 'sauce', rim: 0.2, rise: 0.4, sauce: puree });
    const pool = new Mesh(poolGeometry(), sauce);
    pool.position.y = SURFACE;

    // droplets thrown from the crown tips (11, near the shader's tips), plus the jet's bead
    const rnd = mulberry32(42);
    for (let i = 0; i < 11; i++) {
      const th = (i / 11) * Math.PI * 2 - 1.3 / 11;
      // arcs capped so the whole splash (crown, jet, droplets) stays inside its own box
      this.drops.push({ th, t0: 0.1 + rnd() * 0.12, vr: 0.6 + rnd() * 0.5, vy: 1.15 + rnd() * 0.45, size: 0.025 + rnd() * 0.025 });
      if (rnd() > 0.5) this.drops.push({ th: th + 0.12, t0: 0.16 + rnd() * 0.1, vr: 0.45 + rnd() * 0.4, vy: 0.9 + rnd() * 0.4, size: 0.016 + rnd() * 0.012 });
    }
    this.drops.push({ th: 0, t0: -1, vr: 0, vy: 0, size: 0.055 }); // jet bead, special-cased
    const dropMat = new MeshPhysicalMaterial({ color: new Color(sauceColour), roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 0.9 });
    thermalize(dropMat, { heat, kind: 'sauce', rim: 0.2, sauce: { ...puree, scale: 1.4 } });
    this.dropMesh = new InstancedMesh(new SphereGeometry(1, 16, 12), dropMat, this.drops.length);
    this.dropMesh.frustumCulled = false;

    this.root.add(dish, pool, this.dropMesh);
    this.root.visible = false;
  }

  /** Scrub the splash. tau < 0: calm, waiting for the drop. 0..1: impact to settled. */
  set(tau: number, time: number) {
    this.tau.value = tau;
    this.time.value = time;
    const T = 1.15; // seconds of "physics" across the scrub
    const g = 5.2;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      let visible = false;
      if (d.t0 < 0) {
        // the bead that pinches off the top of the jet, rises a little and falls back
        const jt = (tau - 0.5) / 0.4;
        if (jt > 0 && jt < 1) {
          const y = SURFACE + 0.42 + Math.sin(jt * Math.PI) * 0.22 - jt * 0.3;
          this.p.set(0, y, 0);
          this.v.set(0, Math.cos(jt * Math.PI), 0);
          visible = y > SURFACE;
        }
      } else {
        const s = (tau - d.t0) * T;
        if (tau > 0 && s > 0) {
          const rc = 0.1 + 0.48 * Math.sqrt(d.t0);
          const r = rc + d.vr * s;
          const y = SURFACE + 0.36 + d.vy * s - 0.5 * g * s * s;
          this.p.set(Math.cos(d.th) * r, y, Math.sin(d.th) * r);
          this.v.set(Math.cos(d.th) * d.vr, d.vy - g * s, Math.sin(d.th) * d.vr);
          // absorbed when it lands back in the sauce, gone when it leaves the dish
          visible = (y > SURFACE + 0.01 || r > POOL_R) && y > -0.2 && r < 1.3;
        }
      }
      if (visible) {
        const sp = this.v.length();
        this.q.setFromUnitVectors(this.up, sp > 1e-4 ? this.v.clone().divideScalar(sp) : this.up);
        const stretch = 1 + Math.min(1.6, sp * 0.35);
        this.s.set(d.size / Math.sqrt(stretch), d.size * stretch, d.size / Math.sqrt(stretch));
        this.m.compose(this.p, this.q, this.s);
      } else {
        this.m.makeScale(0, 0, 0);
      }
      this.dropMesh.setMatrixAt(i, this.m);
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;
  }

  /** Height of the surface at a point (JS mirror of the shader, for floating things). */
  heightAt(x: number, z: number) {
    const r = Math.hypot(x, z);
    const tau = this.tau.value;
    const t = this.time.value;
    const edge = 1 - Math.min(1, Math.max(0, (r - 0.72) / 0.14));
    const idle = 0.0012 * Math.sin(r * 14 - t * 1.2) * Math.exp(-r * 2);
    if (tau <= 0) return SURFACE + idle * edge;
    const rip = 0.028 * Math.sin(r * 30 - tau * 34) * Math.exp(-r * 1.8) * (1 - 0.7 * tau);
    return SURFACE + rip * edge + idle;
  }
}
