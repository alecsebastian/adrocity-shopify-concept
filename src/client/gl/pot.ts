import {
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type IUniform,
} from 'three';
import { thermalize } from './thermal';
import { mulberry32 } from './bottle/geometry';

/**
 * Wax pot for the dip sequence: a speckled stoneware crock (revolved profile with a thick
 * rolled rim and a foot) holding molten wax. The wax surface ripples outward from wherever
 * the bottle breaks it. Units: pot height = 1.
 */
export class WaxPot {
  readonly root = new Group();
  readonly ripple = { value: 0 } as IUniform<number>;
  readonly time = { value: 0 } as IUniform<number>;
  private heat: IUniform<number> = { value: 0.78 };
  private waxHeat: IUniform<number> = { value: 0.9 };

  constructor(waxColour: string) {
    // outer + inner wall in one profile so the rim has real thickness
    const p: Vector2[] = [];
    const v = (r: number, y: number) => p.push(new Vector2(r, y));
    v(0, 0.02);
    v(0.6, 0.0);
    v(0.66, 0.035); // foot
    v(0.64, 0.07);
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      // gentle belly, narrowing towards the shoulder
      const r = 0.64 + Math.sin(t * Math.PI * 0.85) * 0.09 - t * 0.06;
      v(r, 0.07 + t * 0.78);
    }
    // rolled rim
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      v(0.62 + Math.sin(a) * 0.045, 0.88 + (1 - Math.cos(a)) * 0.055);
    }
    v(0.565, 0.92);
    v(0.56, 0.5);
    v(0.5, 0.12);
    v(0, 0.12);
    const geo = new LatheGeometry(p, 72);

    // speckled stoneware texture
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#4a3b33';
    g.fillRect(0, 0, 512, 256);
    const rnd = mulberry32(7);
    for (let i = 0; i < 2200; i++) {
      const dark = rnd() > 0.35;
      g.fillStyle = dark ? `rgba(20,14,10,${0.3 + rnd() * 0.5})` : `rgba(210,190,160,${0.15 + rnd() * 0.3})`;
      const s = rnd() * 2.2 + 0.4;
      g.fillRect(rnd() * 512, rnd() * 256, s, s);
    }
    // glaze runs: darker streaks from the rim
    for (let i = 0; i < 60; i++) {
      const x = rnd() * 512;
      const l = 30 + rnd() * 110;
      const grd = g.createLinearGradient(0, 256, 0, 256 - l);
      grd.addColorStop(0, 'rgba(25,18,14,0.5)');
      grd.addColorStop(1, 'rgba(25,18,14,0)');
      g.fillStyle = grd;
      g.fillRect(x, 256 - l, 3 + rnd() * 6, l);
    }
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = RepeatWrapping;
    const potMat = new MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0, envMapIntensity: 0.9, side: DoubleSide });
    thermalize(potMat, { heat: this.heat, kind: 'solid', rim: 0.3, rise: 0.25 });
    const pot = new Mesh(geo, potMat);

    // molten wax with an animated ripple in the normal
    const waxMat = new MeshPhysicalMaterial({
      color: new Color(waxColour),
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.2,
    });
    waxMat.emissive = new Color(waxColour).multiplyScalar(0.12);
    const prev = waxMat.onBeforeCompile;
    waxMat.onBeforeCompile = (sh, r) => {
      sh.uniforms.uRipple = this.ripple;
      sh.uniforms.uPT = this.time;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRipple; uniform float uPT;')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec2 q = vIrObj.xy;
            float d = length(q);
            float w = sin(d * 70.0 - uPT * 9.0) * exp(-d * 4.0) * uRipple;
            vec2 grad = (d > 0.0001 ? q / d : vec2(0.0)) * w * 0.5;
            normal = normalize(normal + vec3(grad.x, grad.y, 0.0));
          }`,
        );
      prev?.call(waxMat, sh, r);
    };
    thermalize(waxMat, { heat: this.waxHeat, kind: 'solid', rim: 0.1 });
    const surface = new Mesh(new CircleGeometry(0.565, 64), waxMat);
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = 0.8;

    this.root.add(pot, surface);
    this.root.visible = false;
  }
}
