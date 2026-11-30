import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type IUniform,
  type Material,
} from 'three';
import { thermalize } from '../thermal';
import { mulberry32 } from '../bottle/geometry';

/**
 * Procedural ingredients: every flavour's headline ingredients as real objects.
 * All of them come out of one generator, a surface swept along a curved spine with a
 * radius that varies along the length (t) and around it (theta): lobes, wrinkles,
 * shoulders and tips. Units: the longest dimension of each object is about 1.
 */

type Spine = (t: number) => Vector3;
type Radius = (t: number, th: number) => number;
/** Vertex colour multiplier: a number (1 = base colour, < 1 darker) or an RGB triple. */
type Tint = (t: number, th: number, p: Vector3) => number | [number, number, number];

const TAU = Math.PI * 2;
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cheap smooth value noise on the (t, theta) surface, seeded. */
function surfNoise(seed: number) {
  const rnd = mulberry32(seed);
  const N = 12; // low frequency: broad variation, never speckle
  const tab = Array.from({ length: N * N }, () => rnd());
  return (u: number, v: number) => {
    const x = (u % 1 + 1) % 1 * N;
    const y = (v % 1 + 1) % 1 * N;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => tab[((j % N) * N + (i % N)) % (N * N)];
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/** Sweep a closed surface along a spine, with rotation-minimising frames. */
export function sweep(spine: Spine, radius: Radius, nT = 56, nTh = 40, tint?: Tint) {
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // frames
  const P: Vector3[] = [];
  const T: Vector3[] = [];
  for (let i = 0; i <= nT; i++) {
    const t = i / nT;
    P.push(spine(t));
    const e = 1e-3;
    T.push(spine(Math.min(1, t + e)).sub(spine(Math.max(0, t - e))).normalize());
  }
  let N = new Vector3(1, 0, 0);
  if (Math.abs(N.dot(T[0])) > 0.9) N.set(0, 0, 1);
  N.sub(T[0].clone().multiplyScalar(N.dot(T[0]))).normalize();
  const Ns: Vector3[] = [];
  for (let i = 0; i <= nT; i++) {
    if (i > 0) {
      N.sub(T[i].clone().multiplyScalar(N.dot(T[i]))).normalize();
    }
    Ns.push(N.clone());
  }
  const v = new Vector3();
  for (let i = 0; i <= nT; i++) {
    const t = i / nT;
    const B = new Vector3().crossVectors(T[i], Ns[i]).normalize();
    for (let j = 0; j <= nTh; j++) {
      const th = (j / nTh) * TAU;
      const r = Math.max(0, radius(t, th));
      v.copy(P[i]).addScaledVector(Ns[i], Math.cos(th) * r).addScaledVector(B, Math.sin(th) * r);
      pos.push(v.x, v.y, v.z);
      uv.push(th / TAU, t);
      const k = tint ? tint(t, th, v) : 1;
      if (typeof k === 'number') col.push(k, k, k);
      else col.push(k[0], k[1], k[2]);
    }
  }
  const row = nTh + 1;
  for (let i = 0; i < nT; i++) {
    for (let j = 0; j < nTh; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      // cross(theta step, spine step) points outward
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the seam column shares positions but not normals: average them so no crease shows
  const n = g.getAttribute('normal');
  for (let i = 0; i <= nT; i++) {
    const a = i * row, b = i * row + nTh;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

interface Skin {
  colour: string;
  rough: number;
  coat?: number;
  sheen?: number;
}

function skin(s: Skin, heat: IUniform<number>): Material {
  const m = new MeshPhysicalMaterial({
    color: new Color(s.colour),
    roughness: s.rough,
    metalness: 0,
    clearcoat: s.coat ?? 0,
    clearcoatRoughness: 0.12,
    sheen: s.sheen ?? 0,
    sheenRoughness: 0.5,
    sheenColor: new Color(s.colour).lerp(new Color('#ffffff'), 0.4),
    envMapIntensity: 0.9,
    vertexColors: true,
  });
  return thermalize(m, { heat, kind: 'solid', rim: 0.35, rise: 0.05 });
}

// ---------------------------------------------------------------------------
// Chillies
// ---------------------------------------------------------------------------

interface ChilliSpec {
  len: number;
  R: number;
  bend: number;
  lobes: number;
  lobeAmp: number;
  wrinkle: number;
  /** radius envelope along the pod, 0..1 */
  body: (t: number) => number;
  skin: Skin;
  stem: string;
  tail?: number;
}

const CHILLI: Record<string, ChilliSpec> = {
  fresno: {
    len: 1, R: 0.15, bend: 0.12, lobes: 3, lobeAmp: 0.05, wrinkle: 0.015,
    body: (t) => Math.pow(sstep(0, 0.07, t), 0.6) * Math.pow(1 - t, 0.75) * (1 + 0.12 * Math.sin(t * 3.2)),
    skin: { colour: '#c21d16', rough: 0.22, coat: 1 }, stem: '#4d6a26',
  },
  habanero: {
    // the lantern: broad shoulders, creased lobes, drawn down to a little pointed tip
    len: 0.82, R: 0.3, bend: 0.16, lobes: 4, lobeAmp: 0.13, wrinkle: 0.015,
    body: (t) => Math.pow(sstep(0, 0.1, t), 0.5) * (t < 0.3 ? 1 : Math.pow(1 - sstep(0.3, 1, t), 0.7)) * (1 + 0.08 * Math.sin(t * 9)) + 0.02,
    skin: { colour: '#d0301a', rough: 0.2, coat: 1 }, stem: '#577530',
  },
  bonnet: {
    len: 0.46, R: 0.36, bend: 0.0, lobes: 4, lobeAmp: 0.2, wrinkle: 0.02,
    body: (t) => Math.pow(sstep(0, 0.12, t), 0.45) * Math.pow(Math.sin(Math.min(1, t) * Math.PI), 0.35) * (1 - 0.1 * t),
    skin: { colour: '#f0a51c', rough: 0.25, coat: 1 }, stem: '#5d7a2e',
  },
  reaper: {
    len: 0.7, R: 0.27, bend: 0.1, lobes: 3, lobeAmp: 0.08, wrinkle: 0.16, tail: 0.32,
    body: (t) => Math.pow(sstep(0, 0.08, t), 0.5) * Math.pow(Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.86), 0.6) * (t > 0.78 ? 0.35 * (1 - sstep(0.78, 1, t)) + 0.04 : 1),
    skin: { colour: '#a8110c', rough: 0.3, coat: 0.8 }, stem: '#5a6d2a',
  },
  morita: {
    len: 0.78, R: 0.15, bend: 0.15, lobes: 2, lobeAmp: 0.06, wrinkle: 0.2,
    body: (t) => Math.pow(sstep(0, 0.08, t), 0.6) * Math.pow(1 - t, 0.55),
    skin: { colour: '#4b1d22', rough: 0.62, coat: 0.2, sheen: 0.4 }, stem: '#6d5a3c',
  },
};

function chilli(kind: keyof typeof CHILLI, seed: number, heat: IUniform<number>) {
  const c = CHILLI[kind];
  const nz = surfNoise(seed);
  const spine: Spine = (t) => {
    const y = -t * c.len;
    let x = Math.sin(t * Math.PI * 0.5) ** 2 * c.bend;
    // the Reaper's scorpion tail hooks at the tip
    if (c.tail) x += sstep(0.72, 1, t) ** 2 * c.tail * 0.6;
    return new Vector3(x, y, Math.sin(t * 2.3 + seed) * c.bend * 0.25);
  };
  const radius: Radius = (t, th) => {
    // rounded lobes with creases between them, twisting slightly down the pod
    const lobe = 1 + c.lobeAmp * (2 * Math.pow(Math.abs(Math.cos((c.lobes * th) / 2 + t * 0.7)), 0.6) - 1.2);
    // smooth skins get a faint unevenness; the Reaper is lumpy; the dried morita is creased
    // noise period is 1/12 of the input: ~6 lumps around, ~5 along
    const lumps = (nz(th / TAU * 0.5, t * 0.42) - 0.5) * 2;
    const creases = kind === 'morita' ? 0.6 * Math.sin(th * 9 + t * 22 + nz(t, th) * 6) : 0;
    const wr = 1 + c.wrinkle * (lumps + creases);
    return c.R * c.body(t) * lobe * wr;
  };
  const tint: Tint = (t, th) => 0.82 + 0.18 * nz(th / TAU * 2 + 0.3, t * 3) - (kind === 'morita' ? 0.15 * nz(th, t * 7) : 0);
  const pod = new Mesh(sweep(spine, radius, 64, 44, tint), skin(c.skin, heat));

  // calyx: a lobed collar hugging the shoulder, and a curved stem
  const calyxSpine: Spine = (t) => new Vector3(0, 0.03 - t * 0.07, 0);
  // a small cup hugging the shoulder (a big flat star reads as a strawberry)
  const calyxR: Radius = (t, th) => c.R * Math.min(0.42, 0.55 * c.body(0.12)) * (0.7 + 0.45 * t) * (1 + 0.1 * Math.cos(5 * th)) * Math.pow(Math.sin(Math.min(1, t) * Math.PI * 0.95 + 0.05), 0.5);
  const stemMat = skin({ colour: c.stem, rough: 0.55, sheen: 0.3 }, heat);
  const calyx = new Mesh(sweep(calyxSpine, calyxR, 10, 30), stemMat);
  const stemSpine: Spine = (t) => new Vector3(Math.sin(t * 1.4) * 0.06, 0.02 + t * 0.2, Math.sin(seed) * t * 0.04);
  const stemR: Radius = (t) => (0.032 - 0.01 * t) * (t > 0.96 ? 0.6 : 1) * sstep(-0.05, 0.04, t);
  const stem = new Mesh(sweep(stemSpine, stemR, 16, 12), stemMat);
  const g = new Group();
  g.add(pod, calyx, stem);
  // centre the object on its middle so it spins about itself
  g.children.forEach((m) => (m.position.y += c.len * 0.45));
  return g;
}

// ---------------------------------------------------------------------------
// Round things: tomato, garlic, limes, plums, beans, seeds
// ---------------------------------------------------------------------------

function roundFruit(o: { R: number; flat: number; lobes: number; lobeAmp: number; wrinkle: number; skin: Skin; seed: number; heat: IUniform<number>; char?: number; top?: string }) {
  const nz = surfNoise(o.seed);
  const spine: Spine = (t) => new Vector3(0, o.R * o.flat * (1 - 2 * t), 0);
  const radius: Radius = (t, th) => {
    const s = Math.sin(t * Math.PI);
    // a true ellipsoid (a power of sin made lemon points at the poles)
    const env = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (1 - 0.08 * Math.pow(1 - t, 4));
    const lobe = 1 + o.lobeAmp * Math.cos(o.lobes * th) * s;
    const wr = 1 + o.wrinkle * (nz(th / TAU * 1.3, t * 1.1) - 0.5) * 2;
    return o.R * env * lobe * wr;
  };
  const tint: Tint = (t, th) => {
    let k = 0.88 + 0.12 * nz(th / TAU, t);
    // roasted: a few broad blistered patches, not specks
    if (o.char) k *= 1 - o.char * sstep(0.72, 0.9, nz(th / TAU + 0.37, t * 0.8 + 0.2));
    return k;
  };
  const g = new Group();
  g.add(new Mesh(sweep(spine, radius, 40, 48, tint), skin(o.skin, o.heat)));
  if (o.top) {
    // star calyx
    const cs: Spine = (t) => new Vector3(0, o.R * o.flat * 0.98 + t * 0.03, 0);
    const cr: Radius = (t, th) => o.R * 0.48 * (1 - t) * Math.pow(Math.max(0, Math.cos(2.5 * th)), 3) + 0.014;
    const m = skin({ colour: o.top, rough: 0.6, sheen: 0.3 }, o.heat);
    g.add(new Mesh(sweep(cs, cr, 6, 60), m));
    const ss: Spine = (t) => new Vector3(0, o.R * o.flat + t * 0.1, 0);
    g.add(new Mesh(sweep(ss, (t) => 0.025 * sstep(-0.1, 0.05, t), 6, 10), m));
  }
  return g;
}

function garlicBulb(seed: number, heat: IUniform<number>, black = false) {
  const nz = surfNoise(seed);
  const n = 7; // cloves
  const spine: Spine = (t) => new Vector3(Math.sin(t * 2) * 0.02, -0.4 + t * 1.0, 0);
  const hump = (th: number) => Math.pow(Math.abs(Math.cos((n * th) / 2)), 0.45);
  const radius: Radius = (t, th) => {
    // flat root plate, swollen cloves, then a drawn papery neck to a point
    const base = Math.pow(sstep(0, 0.07, t), 0.45);
    const belly = t < 0.62 ? Math.pow(Math.sin(Math.min(1, t / 0.62) * Math.PI * 0.5 + 0.35), 0.8) : 1;
    const neck = t < 0.55 ? 1 : 0.16 + 0.84 * Math.pow(1 - sstep(0.55, 1, t), 1.6);
    const cloves = 1 + 0.11 * (hump(th) - 0.7) * Math.sin(Math.min(1, t / 0.7) * Math.PI);
    return 0.44 * base * belly * neck * cloves * (1 + 0.015 * (nz(th / TAU * 2, t) - 0.5));
  };
  // purple streaks down the valleys between cloves; black garlic is just dark and glossy
  const tint: Tint = (t, th) => {
    if (black) return 0.8 + 0.2 * nz(th / TAU, t);
    const valley = 1 - hump(th);
    const streak = valley * sstep(0.08, 0.3, t) * (1 - sstep(0.6, 0.8, t));
    return [1 - 0.12 * streak, 1 - 0.38 * streak, 1 - 0.12 * streak];
  };
  const s: Skin = black ? { colour: '#1e1715', rough: 0.4, coat: 0.5 } : { colour: '#efe7d8', rough: 0.5, sheen: 0.7 };
  const g = new Group();
  g.add(new Mesh(sweep(spine, radius, 56, 84, tint), skin(s, heat)));
  // a tuft of roots under the plate
  if (!black) {
    const rm = skin({ colour: '#cdbb9b', rough: 0.8 }, heat);
    const rnd = mulberry32(seed + 5);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * TAU;
      const root = sweep(
        (t) => new Vector3(Math.cos(a) * (0.04 + t * 0.12), -0.4 - t * 0.1, Math.sin(a) * (0.04 + t * 0.12)),
        (t) => 0.012 * (1 - t) + 0.002,
        6,
        6,
      );
      g.add(new Mesh(root, rm));
    }
  }
  return g;
}

/** A small handful of roasted beans (one bean on its own reads as a dark egg at this size). */
function coffeeBeans(seed: number, heat: IUniform<number>) {
  const rnd = mulberry32(seed + 11);
  const g = new Group();
  const n = 5;
  for (let i = 0; i < n; i++) {
    const b = coffeeBean(seed + i, heat);
    const a = (i / n) * Math.PI * 2 + rnd() * 0.6;
    const rr = i === 0 ? 0 : 0.26 + rnd() * 0.08;
    b.position.set(Math.cos(a) * rr, (rnd() - 0.5) * 0.18, Math.sin(a) * rr);
    b.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    b.scale.setScalar(0.42 + rnd() * 0.06);
    g.add(b);
  }
  return g;
}

function coffeeBean(seed: number, heat: IUniform<number>) {
  const geo = new SphereGeometry(0.5, 40, 28);
  const p = geo.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.x *= 1;
    v.y *= 0.72;
    v.z *= 0.42;
    // the crease down the flat face
    if (v.z > 0) v.z -= 0.09 * Math.exp(-((v.y / 0.06) ** 2)) * (1 - (v.x / 0.5) ** 2);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new Float32BufferAttribute(new Array(p.count * 3).fill(1), 3));
  const g = new Group();
  g.add(new Mesh(geo, skin({ colour: '#3a2216', rough: 0.35, coat: 0.6 }, heat)));
  g.rotation.z = seed;
  return g;
}

function seedCluster(seed: number, heat: IUniform<number>, colour: string, n = 9) {
  const rnd = mulberry32(seed);
  const geo = new SphereGeometry(0.11, 18, 12);
  geo.setAttribute('color', new Float32BufferAttribute(new Array(geo.getAttribute('position').count * 3).fill(1), 3));
  const mat = skin({ colour, rough: 0.4, coat: 0.4 }, heat);
  const g = new Group();
  for (let i = 0; i < n; i++) {
    const m = new Mesh(geo, mat);
    const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.34;
    m.position.set(Math.cos(a) * r, (rnd() - 0.5) * 0.3, Math.sin(a) * r);
    m.scale.setScalar(0.8 + rnd() * 0.4);
    g.add(m);
  }
  return g;
}

/** A citrus wheel: rind on the edge, segments and pith on the faces (canvas texture). */
function citrusWheel(seed: number, heat: IUniform<number>, flesh: string, rind: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g2 = c.getContext('2d')!;
  g2.fillStyle = rind;
  g2.fillRect(0, 0, 512, 512);
  g2.fillStyle = '#f3e6cf';
  g2.beginPath();
  g2.arc(256, 256, 236, 0, TAU);
  g2.fill();
  const rnd = mulberry32(seed);
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + 0.05, a1 = ((i + 1) / n) * TAU - 0.05;
    const grd = g2.createRadialGradient(256, 256, 20, 256, 256, 222);
    grd.addColorStop(0, '#e8b9a8');
    grd.addColorStop(0.25, flesh);
    grd.addColorStop(1, new Color(flesh).multiplyScalar(0.8 + rnd() * 0.2).getStyle());
    g2.fillStyle = grd;
    g2.beginPath();
    g2.moveTo(256 + Math.cos((a0 + a1) / 2) * 16, 256 + Math.sin((a0 + a1) / 2) * 16);
    g2.arc(256, 256, 220, a0, a1);
    g2.closePath();
    g2.fill();
    // juice vesicles
    for (let k = 0; k < 40; k++) {
      const a = a0 + rnd() * (a1 - a0), r = 40 + rnd() * 170;
      g2.fillStyle = `rgba(255,220,220,${0.04 + rnd() * 0.07})`;
      g2.beginPath();
      g2.ellipse(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 2 + rnd() * 4, 6 + rnd() * 8, a, 0, TAU);
      g2.fill();
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const face = new MeshPhysicalMaterial({ map: tex, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 });
  thermalize(face, { heat, kind: 'solid', rim: 0.2 });
  const edge = new MeshPhysicalMaterial({ color: new Color(rind), roughness: 0.45, envMapIntensity: 0.8 });
  thermalize(edge, { heat, kind: 'solid', rim: 0.3 });
  const geo = new CylinderGeometry(0.5, 0.5, 0.12, 64, 1);
  const m = new Mesh(geo, [edge, face, face]);
  const g = new Group();
  g.add(m);
  return g;
}

/** Turmeric: a knobbly rhizome with branching fingers. */
function turmeric(seed: number, heat: IUniform<number>) {
  const nz = surfNoise(seed);
  const s: Skin = { colour: '#b8692b', rough: 0.7, sheen: 0.4 };
  const finger = (len: number, r: number, bend: number) =>
    sweep(
      (t) => new Vector3(-0.5 + t * len, Math.sin(t * Math.PI) * bend, 0),
      (t, th) => r * Math.pow(Math.sin(Math.min(1, t) * Math.PI), 0.45) * (1 + 0.12 * Math.sin(t * 26)) * (1 + 0.06 * (nz(th / TAU * 3, t * 5) - 0.5)),
      40,
      24,
      (t) => 0.8 + 0.2 * Math.sin(t * 26) ** 2,
    );
  const mat = skin(s, heat);
  const g = new Group();
  g.add(new Mesh(finger(1, 0.13, 0.08), mat));
  const b = new Mesh(finger(0.45, 0.09, 0.04), mat);
  b.position.set(0.35, 0.02, 0);
  b.rotation.z = 0.9;
  g.add(b);
  return g;
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export type IngredientKind =
  | 'fresno' | 'habanero' | 'bonnet' | 'reaper' | 'morita'
  | 'tomato' | 'garlic' | 'black-garlic' | 'blood-orange' | 'coffee' | 'mustard' | 'black-lime' | 'umeboshi' | 'turmeric';

/** Which ingredients float around each sauce: the headline chilli first. */
export const SETS: Record<string, IngredientKind[]> = {
  'cold-open': ['fresno', 'blood-orange', 'fresno', 'blood-orange'],
  'smoke-signal': ['morita', 'black-garlic', 'coffee', 'coffee'],
  'red-shift': ['habanero', 'tomato', 'garlic', 'habanero'],
  afterglow: ['bonnet', 'turmeric', 'mustard', 'bonnet'],
  'white-hot': ['reaper', 'black-lime', 'umeboshi', 'reaper'],
};

/** Rough size of each kind relative to a chilli (so a mustard seed is not the size of a tomato). */
export const SIZE: Record<IngredientKind, number> = {
  fresno: 1, habanero: 0.8, bonnet: 0.75, reaper: 0.85, morita: 0.9,
  tomato: 0.85, garlic: 0.75, 'black-garlic': 0.7, 'blood-orange': 0.9, coffee: 0.6, mustard: 0.45,
  'black-lime': 0.6, umeboshi: 0.5, turmeric: 0.8,
};

export function buildIngredient(kind: IngredientKind, seed: number, heat: IUniform<number>): Group {
  switch (kind) {
    case 'fresno':
    case 'habanero':
    case 'bonnet':
    case 'reaper':
    case 'morita':
      return chilli(kind, seed, heat);
    case 'tomato':
      return roundFruit({ R: 0.5, flat: 0.78, lobes: 5, lobeAmp: 0.05, wrinkle: 0.004, skin: { colour: '#c8301f', rough: 0.16, coat: 1 }, seed, heat, char: 0.22, top: '#4a6524' });
    case 'garlic':
      return garlicBulb(seed, heat);
    case 'black-garlic':
      return garlicBulb(seed, heat, true);
    case 'blood-orange':
      return citrusWheel(seed, heat, '#8a0f20', '#d8561c');
    case 'coffee':
      return coffeeBeans(seed, heat);
    case 'mustard':
      return seedCluster(seed, heat, '#c99a2e');
    case 'black-lime':
      return roundFruit({ R: 0.5, flat: 0.95, lobes: 3, lobeAmp: 0.02, wrinkle: 0.09, skin: { colour: '#2c241d', rough: 0.75, sheen: 0.3 }, seed, heat });
    case 'umeboshi':
      return roundFruit({ R: 0.5, flat: 0.9, lobes: 2, lobeAmp: 0.03, wrinkle: 0.11, skin: { colour: '#9b2338', rough: 0.3, coat: 0.7 }, seed, heat });
    case 'turmeric':
      return turmeric(seed, heat);
  }
}
