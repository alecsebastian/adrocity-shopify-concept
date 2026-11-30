import { Vector3 } from 'three';
import type { Stage, Rig } from './stage';
import { Bottle } from './bottle/bottle';
import { DIM } from './bottle/geometry';

/** Where a bottle should be. Position is the bottle's visual centre in world space. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** world height of the bottle */
  h: number;
  rx: number;
  ry: number;
  rz: number;
  ir: number;
  shadow: number;
}

const blank = (): Pose => ({ x: 0, y: -6, z: 0, h: 0, rx: 0, ry: 0, rz: 0, ir: 0, shadow: 0.55 });

class Actor {
  cur: Pose = blank();
  tgt: Pose = blank();
  /** damping rate; higher follows tighter */
  k = 9;
  seen = false;
  /** which choreography zone currently owns this bottle ('' = free) */
  zone = '';
  /** last frame's target, to carry the bottle along with a target that moves (scrolling) */
  last: Pose | null = null;
  constructor(readonly bottle: Bottle) {}
}

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/**
 * The director owns every bottle's motion. Page rigs only declare targets each frame
 * ("Red Shift should be here, this big, turned this way"); the director eases each bottle
 * towards its target. Because the bottles are shared across the whole visit, a route change
 * simply means new targets, so bottles physically travel from one page's layout to the next.
 */
export class Director implements Rig {
  private actors = new Map<string, Actor>();
  private active = new Set<string>();
  /** when > 0, every actor uses the slower travel rate (route changes) */
  private travel = 0;
  private tmp = new Vector3();
  reduced: boolean;

  constructor(private stage: Stage) {
    this.reduced = stage.caps.reducedMotion;
  }

  actor(slug: string) {
    let a = this.actors.get(slug);
    if (!a) {
      a = new Actor(this.stage.bottle(slug));
      this.actors.set(slug, a);
      this.stage.haloSources.push({ obj: a.bottle.spin, heat: a.bottle.sauce.heat, radius: 0.62 });
    }
    return a;
  }

  /** Declare a target for this frame. Anything not declared in a frame is sent away. */
  set(slug: string, p: Partial<Pose>, k?: number) {
    const a = this.actor(slug);
    a.zone = '';
    this.place(a, slug, p, k);
  }

  /**
   * Claim a bottle for a zone (a section's layout). Bottles never fly between zones:
   * one already in the zone moves normally; a hidden one re-appears at the target and grows
   * in place; one still visible somewhere else first shrinks where it stands. So no bottle
   * ever travels across the copy between two sections. Returns true once it is in the zone.
   */
  enter(slug: string, zone: string, p: Pose, k?: number, adopt = false) {
    const a = this.actor(slug);
    // adopt: a deliberate, choreographed journey into the zone (the flip carries Red Shift in)
    if (adopt) a.zone = zone;
    if (a.zone !== zone) {
      if (a.cur.h > p.h * 0.04 && a.seen) {
        // leaving a zone is quick: the page around it has moved on
        this.place(a, slug, { ...a.cur, h: 0 }, 32);
        return false;
      }
      Object.assign(a.cur, p, { h: a.cur.h });
      a.zone = zone;
    }
    this.place(a, slug, p, k);
    return true;
  }

  private place(a: Actor, slug: string, p: Partial<Pose>, k?: number) {
    Object.assign(a.tgt, p);
    if (k !== undefined) a.k = k;
    this.active.add(slug);
    if (!a.seen) {
      // first appearance: start from the target, tiny, so it grows in place
      Object.assign(a.cur, a.tgt, { h: 0 });
      a.seen = true;
    }
  }

  /** Place a bottle at a DOM rect (CSS px). Returns the pose for further tweaking. */
  fromRect(r: DOMRect | { left: number; top: number; width: number; height: number }, fill = 1, z = 0): Pose {
    const st = this.stage;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const k = (9 - z) / 9;
    st.screenToWorld(cx, cy, z, this.tmp);
    return {
      ...blank(),
      x: this.tmp.x,
      y: this.tmp.y,
      z,
      h: r.height * fill * st.wpp * k,
    };
  }

  /** Slow, eased travel for a short window (route changes, big moments). */
  beginTravel(seconds = 1.1) {
    this.travel = seconds;
  }

  /**
   * Like `set`, but if the bottle is currently hidden (shrunk away somewhere else) it
   * re-appears at the target, growing in place, instead of flying across the page.
   */
  appear(slug: string, p: Pose, k?: number) {
    const a = this.actor(slug);
    if (a.cur.h < p.h * 0.04) Object.assign(a.cur, p, { h: a.cur.h });
    this.set(slug, p, k);
  }

  /** Current on-screen height of a bottle (world units); 0 when hidden. */
  heightOf(slug: string) {
    return this.actors.get(slug)?.cur.h ?? 0;
  }

  snap(slug: string) {
    const a = this.actors.get(slug);
    if (a) Object.assign(a.cur, a.tgt);
  }

  update(_t: number, dt: number) {
    if (this.travel > 0) this.travel -= dt;
    for (const [slug, a] of this.actors) {
      const on = this.active.has(slug);
      if (!on) {
        // not wanted this frame: shrink away where it stands
        a.tgt.h = 0;
      }
      const k = this.reduced ? 40 : this.travel > 0 ? Math.min(a.k, 4.2) : a.k;
      const c = a.cur;
      const t = a.tgt;
      // A target that moves smoothly (it is pinned to a box that scrolls) carries the bottle
      // with it exactly; easing then only smooths real layout changes. Otherwise a bottle
      // trails its box while you scroll and can slide over the copy next to it.
      const L = a.last;
      if (on && L && L.h > 0 && this.travel <= 0) {
        const lim = this.stage.h * this.stage.wpp * 0.34;
        const dx = t.x - L.x, dy = t.y - L.y, dh = t.h - L.h;
        // position follows even while it folds away, so it shrinks where its box now is
        if (Math.abs(dx) < lim && Math.abs(dy) < lim) {
          c.x += dx;
          c.y += dy;
        }
        if (Math.abs(dh) < lim) c.h = Math.max(0, c.h + dh);
      }
      a.last = on ? { ...t } : null;
      c.x = damp(c.x, t.x, k, dt);
      c.y = damp(c.y, t.y, k, dt);
      c.z = damp(c.z, t.z, k, dt);
      c.h = damp(c.h, t.h, on ? k : Math.max(k, 7), dt);
      c.rx = damp(c.rx, t.rx, k, dt);
      c.ry = damp(c.ry, t.ry, k, dt);
      c.rz = damp(c.rz, t.rz, k, dt);
      c.ir = damp(c.ir, t.ir, 6, dt);
      c.shadow = damp(c.shadow, t.shadow, 6, dt);

      const b = a.bottle;
      const vis = c.h > 0.004;
      b.root.visible = vis;
      if (!vis) continue;
      const s = c.h / DIM.height;
      b.root.scale.setScalar(s);
      // root sits at the base; spin pivots around the visual centre
      b.root.position.set(c.x, c.y - c.h / 2, c.z);
      b.spin.rotation.set(c.rx, c.ry, c.rz);
      b.irSelf.value = c.ir;
      b.shadowOpacity = c.shadow;
      b.updateWaxClip();
    }
    this.active.clear();
  }

  /** True when at least one bottle is on screen (lets the stage idle otherwise). */
  get busy() {
    for (const a of this.actors.values()) if (a.bottle.root.visible) return true;
    return false;
  }

  dispose() {}
}

export { Bottle };
