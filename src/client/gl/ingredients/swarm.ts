import { Group, Vector3, type IUniform } from 'three';
import { sauces } from '../../../data/products';
import { mulberry32 } from '../bottle/geometry';
import type { Stage } from '../stage';
import { buildIngredient, SETS, SIZE, type IngredientKind } from './models';

/** A screen-space box (CSS px), as returned by getBoundingClientRect. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Item {
  slug: string;
  kind: IngredientKind;
  k: number; // index within its sauce's set
  obj: Group;
  seed: number;
  // target in screen space + depth, and size in px (0 = hidden)
  tx: number;
  ty: number;
  tz: number;
  ts: number;
  has: boolean;
  // current state (world)
  pos: Vector3;
  size: number;
  push: Vector3;
  spin: Vector3;
  /** composed resting orientation (radians); null = free, slow tumble */
  tr: [number, number, number] | null;
  /** last frame's target (world), to carry the item along with a moving target */
  lw: Vector3 | null;
  /** shrinking away after a hand-off, before re-appearing at its new target */
  leaving: boolean;
}

/** One place in a composed arrangement: screen px centre, depth, size px, resting orientation. */
export interface Slot {
  x: number;
  y: number;
  z: number;
  size: number;
  rot?: [number, number, number];
}

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/**
 * Where each of a sauce's four ingredients sits around its bottle, as fractions of the
 * bottle's box (x: half-widths from the centre, y: half-heights) and a depth. Two in front,
 * two behind, so they read as a cloud around the bottle rather than a ring.
 */
const ORBIT: [number, number, number][] = [
  [-0.74, -0.2, 1.1],
  [0.72, 0.18, -1.4],
  [-0.62, 0.46, -0.8],
  [0.68, -0.42, 0.6],
];

/**
 * The ingredients: every flavour's real ingredients as objects that drift, turn,
 * shy away from the cursor and travel between sections as the page scrolls.
 * A rig places them each frame with `orbit` / `place`; anything not placed shrinks away.
 */
export class Ingredients {
  readonly root = new Group();
  readonly items: Item[] = [];
  private heats = new Map<string, IUniform<number>>();
  private tmp = new Vector3();
  private sp = { x: 0, y: 0 };

  constructor(private stage: Stage) {
    sauces.forEach((s, si) => {
      const heat = { value: Math.min(0.9, s.heat * 0.92) };
      this.heats.set(s.slug, heat);
      SETS[s.slug].forEach((kind, k) => {
        const seed = si * 31 + k * 7 + 3;
        const obj = buildIngredient(kind, seed, heat);
        const rnd = mulberry32(seed);
        obj.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        obj.visible = false;
        this.root.add(obj);
        this.items.push({
          slug: s.slug, kind, k, obj, seed,
          tx: 0, ty: 0, tz: 0, ts: 0, has: false,
          pos: new Vector3(), size: 0, push: new Vector3(),
          spin: new Vector3((rnd() - 0.5) * 0.5, 0.15 + rnd() * 0.3, (rnd() - 0.5) * 0.4),
          tr: null,
          lw: null,
          leaving: false,
        });
      });
    });
  }

  /** Forget last frame's targets; anything not placed again this frame shrinks away. */
  clear() {
    for (const it of this.items) it.has = false;
  }

  /**
   * Float a sauce's ingredients around a bottle box. `amount` scales them (0 hides),
   * `limit` keeps their centres inside a box (the bottle's lane) so they never drift
   * over the copy.
   */
  orbit(slug: string, b: Box, amount = 1, opts: { limit?: Box; size?: number; t?: number } = {}) {
    const t = opts.t ?? 0;
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    for (const it of this.items) {
      if (it.slug !== slug) continue;
      const [fx, fy, z] = ORBIT[it.k];
      const ph = it.seed * 1.7;
      // a slow orbit: each one traces its own small ellipse
      let x = cx + (fx + Math.sin(t * 0.21 + ph) * 0.06) * b.width * 0.5;
      let y = cy + (fy + Math.cos(t * 0.17 + ph) * 0.05) * b.height * 0.5;
      let s = b.height * 0.15 * SIZE[it.kind] * (opts.size ?? 1) * amount;
      if (opts.limit) {
        const L = opts.limit;
        const m = s * 0.45;
        x = Math.min(L.left + L.width - m, Math.max(L.left + m, x));
        y = Math.min(L.top + L.height - m, Math.max(L.top + m, y));
      }
      this.set(it, x, y, z, s);
    }
  }

  /** Place one item exactly (screen px centre, depth, size px). */
  place(slug: string, k: number, x: number, y: number, z: number, size: number, rot?: [number, number, number]) {
    const it = this.items.find((i) => i.slug === slug && i.k === k);
    if (it) this.set(it, x, y, z, size, rot);
    return it;
  }

  /** A composed arrangement: item k of the sauce goes to slots[k]; `amount` grows or packs them away. */
  compose(slug: string, slots: Slot[], amount = 1) {
    for (const it of this.items) {
      if (it.slug !== slug) continue;
      const sl = slots[it.k];
      if (!sl) continue;
      this.set(it, sl.x, sl.y, sl.z, sl.size * amount, sl.rot);
    }
  }

  private set(it: Item, x: number, y: number, z: number, s: number, rot?: [number, number, number]) {
    it.tx = x;
    it.ty = y;
    it.tz = z;
    it.ts = s;
    it.has = s > 0.5;
    it.tr = rot ?? null;
  }

  item(slug: string, k: number) {
    return this.items.find((i) => i.slug === slug && i.k === k)!;
  }

  /** Ease towards targets, drift, spin, and shy away from the pointer. */
  update(t: number, dt: number, pointer: { x: number; y: number } | null, reduced: boolean) {
    const st = this.stage;
    for (const it of this.items) {
      const want = it.has ? it.ts : 0;
      // an item that is (all but) invisible re-appears where it is wanted and grows in place:
      // things only travel while you can see them, so they never streak across copy unseen
      if (it.has && it.size < Math.max(0.5, it.ts * 0.03)) {
        st.screenToWorld(it.tx, it.ty, it.tz, it.pos);
        it.push.set(0, 0, 0);
      }
      const bob = reduced ? 0 : 1;
      const dx = Math.sin(t * 0.6 + it.seed) * 6 * bob;
      const dy = Math.cos(t * 0.45 + it.seed * 1.3) * 9 * bob;
      st.screenToWorld(it.tx + dx, it.ty + dy, it.tz, this.tmp);
      // carried exactly with a target that moves (scrolling); easing only smooths real changes.
      // A target that jumps (a hand-off to another section's layout) is never travelled to while
      // visible: the item shrinks away where it is, then re-appears at the new spot.
      let jumped = false;
      if (it.lw && it.size > 0.5) {
        const lim = st.h * st.wpp * 0.34;
        const ddx = this.tmp.x - it.lw.x, ddy = this.tmp.y - it.lw.y;
        if (Math.abs(ddx) < lim && Math.abs(ddy) < lim) {
          it.pos.x += ddx;
          it.pos.y += ddy;
        } else jumped = true;
      }
      if (jumped || it.leaving) {
        it.leaving = it.size > 0.5;
        it.size = damp(it.size, 0, 32, dt);
        it.lw = null;
        const o = it.obj;
        o.visible = it.size > 0.5;
        if (o.visible) o.scale.setScalar(it.size * st.wpp * ((9 - it.pos.z) / 9));
        continue;
      }
      // keep following until it is gone (a shrinking item must not stay behind over moving copy)
      it.lw = it.size > 0.5 || it.has ? (it.lw ?? new Vector3()).copy(this.tmp) : null;
      // tight: they are pinned to layout targets that already move smoothly with the scroll,
      // so a soft ease would only make them trail behind (and over copy) while scrolling
      const k = 14;
      it.pos.x = damp(it.pos.x, this.tmp.x, k, dt);
      it.pos.y = damp(it.pos.y, this.tmp.y, k, dt);
      it.pos.z = damp(it.pos.z, this.tmp.z, k, dt);
      it.size = damp(it.size, want, want > it.size ? 3 : want < 0.5 ? 20 : 9, dt);

      // cursor: push away within a radius, and set it turning
      if (pointer && !reduced && it.size > 0.5) {
        const p = st.worldToScreen(it.pos, this.sp);
        const R = Math.max(110, it.size * 1.6);
        const ex = p.x - pointer.x;
        const ey = p.y - pointer.y;
        const d = Math.hypot(ex, ey);
        if (d < R && d > 0.01) {
          const f = (1 - d / R) ** 2;
          it.push.x += (ex / d) * f * 900 * dt * st.wpp;
          it.push.y -= (ey / d) * f * 900 * dt * st.wpp;
          it.spin.y += f * 3 * dt * Math.sign(ex || 1);
        }
      }
      it.push.multiplyScalar(Math.exp(-2.2 * dt));
      it.spin.y = damp(it.spin.y, 0.2 + (it.seed % 5) * 0.06, 0.8, dt);

      const o = it.obj;
      o.visible = it.size > 0.5;
      if (!o.visible) continue;
      o.position.copy(it.pos).add(it.push);
      o.scale.setScalar(it.size * st.wpp * ((9 - it.pos.z) / 9));
      if (it.tr) {
        // composed: settle into its pose with a slow sway, plus whatever the cursor gave it
        const sw = reduced ? 0 : 1;
        const kick = (it.spin.y - (0.2 + (it.seed % 5) * 0.06)) * 0.6;
        o.rotation.x = damp(o.rotation.x, it.tr[0] + Math.sin(t * 0.5 + it.seed) * 0.06 * sw, 3, dt);
        o.rotation.y = damp(o.rotation.y, it.tr[1] + Math.sin(t * 0.35 + it.seed * 2) * 0.22 * sw + kick, 3, dt);
        o.rotation.z = damp(o.rotation.z, it.tr[2] + Math.cos(t * 0.42 + it.seed) * 0.05 * sw, 3, dt);
      } else if (!reduced) {
        o.rotation.x += it.spin.x * dt;
        o.rotation.y += it.spin.y * dt;
        o.rotation.z += it.spin.z * dt * 0.5;
      }
    }
  }
}
