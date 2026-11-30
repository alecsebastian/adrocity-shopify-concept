import { mulberry32 } from '../signature';

/**
 * Sauce splatter marks, drawn as SVG: the 3D splash throws droplets, and these are where they land
 * on the page. Each mark is procedural (seeded): an irregular main blot with spikes thrown in the
 * direction of travel, satellite droplets and a few tadpole streaks trailing back along the path,
 * a darker drying rim, flecks of pulp and a wet highlight.
 *
 * Marks are flat page decoration (aria-hidden, no pointer events) and are placed only where they
 * cannot cover words: around the dish and on the corners of the big step numerals.
 */

const TAU = Math.PI * 2;

/** Closed smooth path through points (Catmull-Rom to cubic Bezier). */
function smoothPath(pts: [number, number][]) {
  const n = pts.length;
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d + 'Z';
}

/**
 * One splat in a 100 x 100 box, centred, travelling towards +x (rotate the element to aim it).
 * `spread` 0..1: how far satellites are thrown (bigger impacts throw further).
 */
export function splatSVG(seed: number, colour: string, deep: string, spread = 0.6) {
  const rnd = mulberry32(seed * 7919 + 17);
  const cx = 42, cy = 50;
  const R = 17 + rnd() * 4;
  // main blot: lumpy rim, with spikes biased forward
  const pts: [number, number][] = [];
  const N = 30;
  // a few rounded lobes thrown forward (long thin spikes read as a star, not as sauce)
  const spikes = Array.from({ length: 3 + Math.floor(rnd() * 3) }, () => ({ a: (rnd() - 0.5) * 1.8, w: 0.2 + rnd() * 0.15, l: 0.18 + rnd() * 0.35 }));
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    let r = R * (1 + (rnd() - 0.5) * 0.08 + 0.07 * Math.sin(a * 3 + seed));
    // forward stretch
    r *= 1 + 0.25 * Math.max(0, Math.cos(a));
    for (const s of spikes) {
      let da = Math.abs(((a - s.a + Math.PI) % TAU + TAU) % TAU - Math.PI);
      r += R * s.l * Math.exp(-((da / s.w) ** 2));
    }
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const main = smoothPath(pts);
  // satellites: mostly forward, shrinking with distance
  let sats = '';
  const ns = 7 + Math.floor(rnd() * 6);
  for (let i = 0; i < ns; i++) {
    const a = (rnd() - 0.5) * (rnd() < 0.75 ? 1.6 : 5.5);
    const dist = R * (1.35 + rnd() * 2.2 * spread);
    const r = Math.max(1.1, R * 0.26 * (1 - (dist / (R * 3.6)) * 0.6) * (0.5 + rnd() * 0.7));
    const x = cx + Math.cos(a) * dist, y = cy + Math.sin(a) * dist;
    if (rnd() < 0.3) {
      // a tadpole: elongated along its path, head forward
      const L = r * (2.2 + rnd() * 1.5);
      const deg = (a * 180) / Math.PI;
      sats += `<ellipse cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" rx="${(L / 2).toFixed(2)}" ry="${(r * 0.7).toFixed(2)}" transform="rotate(${deg.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})"/>`;
    } else sats += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}"/>`;
  }
  // pulp flecks inside the blot
  let flecks = '';
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU, d = rnd() * R * 0.7;
    flecks += `<ellipse cx="${(cx + Math.cos(a) * d).toFixed(2)}" cy="${(cy + Math.sin(a) * d).toFixed(2)}" rx="${(0.6 + rnd() * 1.3).toFixed(2)}" ry="${(0.4 + rnd() * 0.6).toFixed(2)}" transform="rotate(${(rnd() * 180).toFixed(0)})"/>`;
  }
  const id = `sp${seed}`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
<defs>
<radialGradient id="${id}g" cx="40%" cy="45%" r="60%"><stop offset="0" stop-color="${colour}"/><stop offset="0.75" stop-color="${colour}"/><stop offset="1" stop-color="${deep}"/></radialGradient>
</defs>
<g fill="${deep}" opacity="0.55" transform="translate(0.6 0.9)"><path d="${main}"/>${sats}</g>
<g fill="url(#${id}g)"><path d="${main}"/>${sats}</g>
<g fill="#e0712c" opacity="0.55">${flecks}</g>
<ellipse cx="${(cx - R * 0.35).toFixed(2)}" cy="${(cy - R * 0.4).toFixed(2)}" rx="${(R * 0.32).toFixed(2)}" ry="${(R * 0.14).toFixed(2)}" fill="#fff" opacity="0.32" transform="rotate(-24 ${(cx - R * 0.35).toFixed(2)} ${(cy - R * 0.4).toFixed(2)})"/>
</svg>`;
}

export interface SplatSpec {
  /** where it goes: an element, and a point on it as fractions of its box */
  target: HTMLElement;
  x: number;
  y: number;
  /** size in em of the target's font (numerals) or in % of the target's width (boxes) */
  size: string;
  /** direction it was thrown (deg, 0 = right) */
  dir: number;
  /** splash progress at which it lands (0..1) */
  at: number;
  seed: number;
  spread?: number;
}

/** The marks for one page; `update(tau)` shows each once the splash has thrown it. */
export class Splatters {
  private marks: { el: HTMLElement; at: number }[] = [];
  private shown = new Set<HTMLElement>();

  constructor(specs: SplatSpec[], colour: string, deep: string) {
    for (const s of specs) {
      const el = document.createElement('span');
      el.className = 'splat';
      el.setAttribute('aria-hidden', 'true');
      el.style.left = `${s.x * 100}%`;
      el.style.top = `${s.y * 100}%`;
      el.style.width = s.size;
      el.style.setProperty('--dir', `${s.dir}deg`);
      el.innerHTML = splatSVG(s.seed, colour, deep, s.spread ?? 0.6);
      if (getComputedStyle(s.target).position === 'static') s.target.style.position = 'relative';
      s.target.appendChild(el);
      this.marks.push({ el, at: s.at });
    }
  }

  update(tau: number) {
    for (const m of this.marks) {
      const on = tau >= m.at;
      if (on === this.shown.has(m.el)) continue;
      m.el.classList.toggle('is-on', on);
      if (on) this.shown.add(m.el);
      else this.shown.delete(m.el);
    }
  }

  dispose() {
    this.marks.forEach((m) => m.el.remove());
    this.marks = [];
  }
}
