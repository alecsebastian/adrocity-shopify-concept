import { IRONBOW } from '../data/products';

// Ironbow ramp sampling with no three.js dependency (used by the lite tier too).
const hexRGB = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** sRGB 0..1 sample of the ramp, for canvas and CSS. */
export function sampleIronbow(t: number): [number, number, number] {
  t = Math.min(1, Math.max(0, t));
  for (let i = 0; i < IRONBOW.length - 1; i++) {
    const [p0, c0] = IRONBOW[i];
    const [p1, c1] = IRONBOW[i + 1];
    if (t <= p1) {
      const k = (t - p0) / (p1 - p0);
      const a = hexRGB(c0);
      const b = hexRGB(c1);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
  }
  return [1, 1, 1];
}

export function ironbowCss(t: number) {
  const [r, g, b] = sampleIronbow(t);
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

