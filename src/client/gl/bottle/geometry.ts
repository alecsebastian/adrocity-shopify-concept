import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, LatheGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../signature';
export { mulberry32 };

/**
 * Ironbow 150 ml woozy. Origin at the base centre, Y up, total height 1.85 units.
 *
 * Every profile here was measured from the master product shot
 * (references/bottle/red-shift-front.png): rows and half-widths in image pixels,
 * converted with PX. The same numbers drove the Blender study, so the real-time bottle
 * and the study share one silhouette.
 */
const BASE_ROW = 1168; // image row of the glass base
const TOP_ROW = 70; // image row of the top of the wax seal
export const PX = 1.85 / (BASE_ROW - TOP_ROW); // units per image pixel
const Y = (row: number) => (BASE_ROW - row) * PX;
const R = (px: number) => px * PX;

export const DIM = {
  R: R(137), // body radius
  neckR: R(57),
  fill: Y(322), // sauce level, in the neck
  labelBottom: Y(1092),
  labelTop: Y(700),
  labelArc: (300 / 360) * Math.PI * 2,
  bandBottom: Y(309),
  bandTop: Y(284),
  waxSkirt: Y(250), // lowest edge of the wax skirt, between drips
  waxDripLow: Y(440), // lowest drip tip
  capTop: Y(TOP_ROW),
  height: 1.85,
};

/** Outer glass silhouette: [image row, half-width px], base to lip. */
const OUTER: [number, number][] = [
  [1168, 0], [1168, 116], [1165, 130], [1158, 135.5], [1146, 137],
  [1120, 137], [1040, 137], [940, 137], [840, 137], [760, 137], [720, 137],
  [700, 137], [690, 136.6], [680, 136], [660, 134.5], [640, 131], [620, 125.5], [600, 116],
  [580, 103.5], [560, 91], [540, 80], [520, 71.5], [500, 66.5], [480, 63], [460, 61],
  [440, 59.6], [420, 58.8], [400, 58.2], [330, 57.2], [205, 56.2], [195, 61], [186, 61], [180, 57], [176, 52],
];
const WALL_BODY = 4.5;
const WALL_NECK = 4;
const BASE_THICK = 30;

const wallAt = (row: number) => {
  let t = Math.min(1, Math.max(0, (row - 480) / 200));
  t = t * t * (3 - 2 * t);
  return WALL_NECK + (WALL_BODY - WALL_NECK) * t;
};

/** Densify a polyline profile with Catmull-Rom so the lathe is smooth between measurements. */
function smoothProfile(pts: Vector2[], per = 4) {
  const out: Vector2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push(new Vector2(Math.max(0, f(p0.x, p1.x, p2.x, p3.x)), f(p0.y, p1.y, p2.y, p3.y)));
    }
  }
  out.push(pts[pts.length - 1].clone());
  return out;
}

let cache: Record<string, BufferGeometry> | null = null;

export function bottleGeometries(segments = 72) {
  if (cache) return cache;

  // Glass: one closed profile, outer wall up to the lip, then down the inside to a thick base.
  const outer = OUTER.map(([row, r]) => new Vector2(R(r), Y(row)));
  const innerBottom = Y(BASE_ROW - BASE_THICK);
  const inner: Vector2[] = [new Vector2(R(52 - 5), Y(176))];
  const floorRow = BASE_ROW - BASE_THICK;
  const innerWall = OUTER.slice(4, -3)
    .filter(([row]) => row < floorRow - 8)
    .map(([row, r]) => new Vector2(R(Math.max(1, r - wallAt(row))), Y(row)));
  inner.push(...smoothProfile(innerWall, 3).reverse());
  inner.push(new Vector2(R(137 - WALL_BODY - 6), innerBottom + R(5)));
  inner.push(new Vector2(R(137 - WALL_BODY - 14), innerBottom));
  inner.push(new Vector2(0, innerBottom + R(3)));
  const glass = new LatheGeometry([...outer.slice(0, 4), ...smoothProfile(outer.slice(4, -3), 3), ...outer.slice(-3), ...inner], segments);

  // Sauce: the inside of the glass up to the fill line, with a shallow meniscus.
  const gap = R(1.2);
  const sp: Vector2[] = [new Vector2(0, innerBottom + R(3) + gap), new Vector2(R(137 - WALL_BODY - 14) - gap, innerBottom + gap)];
  for (const [row, r] of OUTER.slice(4, -3)) {
    if (row < 322 || row >= BASE_ROW - BASE_THICK - 8) continue;
    sp.push(new Vector2(R(Math.max(1, r - wallAt(row))) - gap, Y(row)));
  }
  const rf = R(57.2 - WALL_NECK) - gap;
  const body = sp.filter((p) => p.y < DIM.fill - R(2));
  body.push(new Vector2(rf, DIM.fill - R(2)), new Vector2(rf - R(3), DIM.fill), new Vector2(rf * 0.5, DIM.fill - R(1.2)), new Vector2(0, DIM.fill - R(1.5)));
  const sauce = new LatheGeometry([body[0], body[1], ...smoothProfile(body.slice(2, -3), 3), ...body.slice(-3)], Math.max(48, segments / 2));

  // Label: 300 degree wrap centred on +Z (towards the camera).
  const label = new CylinderGeometry(DIM.R + 0.0012, DIM.R + 0.0012, DIM.labelTop - DIM.labelBottom, segments + 32, 1, true, -DIM.labelArc / 2, DIM.labelArc);
  label.translate(0, (DIM.labelTop + DIM.labelBottom) / 2, 0);

  // Neck band, a full wrap; u = 0.5 faces the camera.
  const band = new CylinderGeometry(DIM.neckR + 0.0012, DIM.neckR + 0.0012, DIM.bandTop - DIM.bandBottom, segments, 1, true, Math.PI, Math.PI * 2);
  band.translate(0, (DIM.bandTop + DIM.bandBottom) / 2, 0);

  cache = { glass, sauce, label, band };
  return cache;
}

/** One wax drip: angle (0 faces the camera, + is the viewer's right), tip row, width and bulb in px. */
export interface Drip {
  deg: number;
  end: number;
  w: number;
  bulb: number;
}

/** The drips on the master shot. */
export const MASTER_DRIPS: Drip[] = [
  { deg: -62, end: 436, w: 11, bulb: 21 },
  { deg: -12, end: 288, w: 13, bulb: 15 },
  { deg: 30, end: 304, w: 13.5, bulb: 16 },
  { deg: 150, end: 300, w: 7, bulb: 9 },
  { deg: -140, end: 290, w: 7, bulb: 9 },
];

/** Seeded drips for the other sauces: one long run near the front, a few short ones. */
function seededDrips(seed: number): Drip[] {
  const rnd = mulberry32(seed * 977 + 13);
  const long = -80 + rnd() * 160;
  const out: Drip[] = [{ deg: long, end: 360 + rnd() * 80, w: 10 + rnd() * 1.5, bulb: 18 + rnd() * 4 }];
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    out.push({ deg: long + 40 + (i * 300) / n + rnd() * 30, end: 268 + rnd() * 40, w: 8 + rnd() * 2.5, bulb: 11 + rnd() * 4 });
  }
  return out;
}

/** Wax cap and skirt, measured from the master: [image row, half-width px], top to bottom. */
const CAP: [number, number][] = [
  [70, 0], [70.5, 30], [71.5, 48], [73, 56], [75.5, 62], [80, 67], [88, 71.5], [100, 74.5], [120, 75.5],
  [140, 76], [155, 77.5], [166, 78], [175, 76], [183, 72], [190, 68], [198, 66], [215, 65.5], [235, 65.5],
  [244, 64.5], [250, 62], [254, 59], [256, 57],
];

/** Lofted drip tube hugging the neck, tapering, swelling into a rounded bulb. */
function dripGeometry(d: Drip, seg = 26, ring = 14) {
  const A = (d.deg * Math.PI) / 180;
  const rad = new Vector3(Math.sin(A), 0, Math.cos(A));
  const tan = new Vector3(Math.cos(A), 0, -Math.sin(A));
  // start inside the skirt so the drip grows out of it instead of sitting on top of it
  const zTop = Y(226);
  const zEnd = Y(d.end);
  const w0 = R(d.w);
  const wb = R(d.bulb);
  const length = zTop - zEnd;
  // [height, half-width across the glass, depth off the glass]
  const rings: [number, number, number][] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const z = zTop - (length - wb) * t;
    // fillet: widest where the drip leaves the skirt, easing into the stem (no knob)
    const below = Math.min(1, Math.max(0, (DIM.waxSkirt - z) / R(20)));
    const fillet = (1 - below) * (1 - below);
    let w = w0 * (1 - 0.14 * t) * (1 + 0.5 * fillet);
    const sw = Math.max(0, (t - 0.7) / 0.3);
    w += (wb - w) * sw * sw;
    const inSkirt = Math.min(1, Math.max(0, (z - DIM.waxSkirt) / R(18)));
    const depth = (w0 * (1 - 0.14 * t) + (wb - w0) * sw * sw) * 0.6 * (1 - 0.5 * inSkirt);
    rings.push([z, w, depth]);
  }
  const [zl, wl, dl] = rings[rings.length - 1];
  for (let j = 1; j <= 7; j++) {
    const a = (j / 7) * (Math.PI / 2);
    rings.push([zl - wl * Math.sin(a) * 1.05, wl * Math.cos(a) + 1e-5, dl * Math.cos(a) + 1e-5]);
  }
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new Vector3();
  rings.forEach(([z, w, depth], i) => {
    const wob = Math.sin((z - zEnd) / R(38) + d.deg) * R(3) * Math.min(1, Math.max(0, (DIM.waxSkirt - z) / R(30)));
    // hug the glass: the inner face sits just inside the neck wall
    const c = rad.clone().multiplyScalar(DIM.neckR + depth * 0.75).addScaledVector(tan, wob);
    c.y = z;
    for (let k = 0; k < ring; k++) {
      const th = (k / ring) * Math.PI * 2;
      v.copy(c).addScaledVector(tan, Math.cos(th) * w).addScaledVector(rad, Math.sin(th) * depth);
      pos.push(v.x, v.y, v.z);
    }
    if (i > 0) {
      for (let k = 0; k < ring; k++) {
        const a = (i - 1) * ring + k, b = (i - 1) * ring + ((k + 1) % ring), cc = i * ring + ((k + 1) % ring), dd = i * ring + k;
        // outward-facing winding (the wax is single-sided; inward faces made drips look hollow)
        idx.push(a, b, dd, b, cc, dd);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Hand-dipped wax seal: the measured cap and skirt revolved, plus drip tubes.
 * `preset` lets the hero sauce use the master's exact drips; others are seeded.
 */
export function waxGeometry(seed: number, segs = 96, preset?: Drip[]) {
  const pts = smoothProfile(CAP.map(([row, r]) => new Vector2(R(r), Y(row))), 3).reverse();
  // each part keeps its own smooth normals; merging non-indexed copies preserves them
  const cap = new LatheGeometry(pts, segs);
  const drips = (preset ?? seededDrips(seed)).map((d) => dripGeometry(d));
  return mergeGeometries([cap.toNonIndexed(), ...drips.map((g) => g.toNonIndexed())]);
}
