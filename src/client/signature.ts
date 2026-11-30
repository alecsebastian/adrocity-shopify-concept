import type { Sauce } from '../data/products';
import { sampleIronbow } from './ramp';

// Deterministic PRNG shared with the 3D code (kept here so it has no three.js dependency).
export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth seeded field used for the heat signature. Gaussian hotspots plus value noise. */
export function makeField(seed: number, level: number) {
  const rnd = mulberry32(seed);
  const spots = Array.from({ length: 3 + Math.floor(rnd() * 2) }, (_, i) => ({
    x: 0.5 + (rnd() - 0.5) * (i === 0 ? 0.2 : 0.6),
    y: 0.5 + (rnd() - 0.5) * (i === 0 ? 0.2 : 0.6),
    s: i === 0 ? 0.2 + rnd() * 0.06 : 0.08 + rnd() * 0.1,
    a: i === 0 ? 1 : 0.35 + rnd() * 0.4,
  }));
  const G = 32;
  const grid = new Float32Array((G + 1) * (G + 1)).map(() => rnd());
  const vnoise = (x: number, y: number) => {
    x *= G * 0.25;
    y *= G * 0.25;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const at = (a: number, b: number) => grid[((b % G) + G) % G * (G + 1) + (((a % G) + G) % G)];
    return (
      at(xi, yi) * (1 - u) * (1 - v) + at(xi + 1, yi) * u * (1 - v) + at(xi, yi + 1) * (1 - u) * v + at(xi + 1, yi + 1) * u * v
    );
  };
  const peak = 0.3 + level * 0.14; // hotter sauces climb further up the scale
  return (x: number, y: number) => {
    let h = 0;
    for (const s of spots) {
      const dx = x - s.x;
      const dy = y - s.y;
      h += s.a * Math.exp(-(dx * dx + dy * dy) / (2 * s.s * s.s));
    }
    h = h * 0.85 + (vnoise(x, y) - 0.5) * 0.28 + (vnoise(x * 2.3 + 7, y * 2.3 + 3) - 0.5) * 0.12;
    return Math.max(0, Math.min(1, 0.08 + h * peak));
  };
}

/** Marching squares contour segments for one iso level. */
function contours(f: (x: number, y: number) => number, n: number, iso: number) {
  const vals = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vals[j * (n + 1) + i] = f(i / n, j / n);
  const segs: number[] = [];
  const lerp = (a: number, b: number) => (iso - a) / (b - a);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = vals[j * (n + 1) + i];
      const b = vals[j * (n + 1) + i + 1];
      const c = vals[(j + 1) * (n + 1) + i + 1];
      const d = vals[(j + 1) * (n + 1) + i];
      const code = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const x = i / n;
      const y = j / n;
      const s = 1 / n;
      const T: [number, number] = [x + s * lerp(a, b), y];
      const R: [number, number] = [x + s, y + s * lerp(b, c)];
      const B: [number, number] = [x + s * lerp(d, c), y + s];
      const L: [number, number] = [x, y + s * lerp(a, d)];
      const add = (p: [number, number], q: [number, number]) => segs.push(p[0], p[1], q[0], q[1]);
      switch (code) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(T, R); break;
        case 5: add(L, T); add(B, R); break;
        case 6: case 9: add(T, B); break;
        case 7: case 8: add(L, T); break;
        case 10: add(T, R); add(L, B); break;
      }
    }
  }
  return segs;
}

const signatureCache = new Map<string, HTMLCanvasElement>();

/** The heat signature as its own canvas (also used in the DOM on product pages). */
export function heatSignatureCanvas(s: Sauce, size = 512, opts: { lines?: boolean; bg?: string } = {}) {
  const key = `${s.slug}-${size}-${opts.lines}-${opts.bg}`;
  const hit = signatureCache.get(key);
  if (hit) return hit;
  const f = makeField(s.seed, s.level);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  // banded fill at sensor resolution, upscaled soft
  const n = 120;
  const small = document.createElement('canvas');
  small.width = small.height = n;
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(n, n);
  const bands = 14;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = Math.round(f(i / n, j / n) * bands) / bands;
      const [r, g, b] = sampleIronbow(v);
      const o = (j * n + i) * 4;
      img.data[o] = r * 255;
      img.data[o + 1] = g * 255;
      img.data[o + 2] = b * 255;
      img.data[o + 3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.drawImage(small, 0, 0, size, size);
  if (opts.lines !== false) {
    ctx.strokeStyle = 'rgba(10,6,12,0.55)';
    ctx.lineWidth = Math.max(1, size / 420);
    ctx.beginPath();
    for (let k = 1; k < bands; k++) {
      const segs = contours(f, 96, k / bands + 0.0001);
      for (let i = 0; i < segs.length; i += 4) {
        ctx.moveTo(segs[i] * size, segs[i + 1] * size);
        ctx.lineTo(segs[i + 2] * size, segs[i + 3] * size);
      }
    }
    ctx.stroke();
  }
  signatureCache.set(key, cv);
  return cv;
}

