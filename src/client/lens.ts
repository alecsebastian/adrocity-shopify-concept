import { Vector3 } from 'three';
import type { Stage } from './gl/stage';
import type { Director } from './gl/director';
import { sauces } from '../data/products';

type Mode = 'off' | 'cursor';

/** Where the lens rests: a centre and the largest radius that keeps it inside its box. */
export interface Rest {
  x: number;
  y: number;
  maxR: number;
  /** the arrival scan: down the bottle at full size, before gliding aside to rest */
  scan?: { x: number; y0: number; y1: number; r: number };
}

interface Override {
  x: number;
  y: number;
  r: number;
  /** 0..1, how much the override wins over the cursor lens */
  w: number;
}

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/**
 * The thermal lens. On pointer devices it follows the cursor inside an "area" (the hero);
 * otherwise it sits at a deliberate resting point on the bottle (fully on screen, inside
 * the bottle's own lane, never over the headline). On arrival it scans down the bottle
 * once so what it does is visible before anyone reads the hint. Touch drags it.
 * It shrinks away over links and buttons so it never hides something you are about to click.
 * Pages can override it (the flip dilates it to fill the screen).
 */
export class Lens {
  private mode: Mode = 'off';
  private area: HTMLElement | null = null;
  private focus: (() => Rest) | null = null;
  private modeT = -1;
  private tagW = 120;
  private hudFlip = false;
  /** at rest (not following a cursor or finger): readout sits under the ring and says how to use it */
  private resting = false;
  private lastTx = -999;
  private lastTy = -999;
  private px = -999;
  private py = -999;
  private inside = false;
  private overInteractive = false;
  private dragging = false;
  private lastMove = 0;
  x = -999;
  y = -999;
  r = 0;
  baseR = 130;
  override: Override | null = null;
  private hudRead: HTMLElement;
  private hudRing: HTMLElement;
  private lastRead = '';
  private lastReadT = 0;
  private v = new Vector3();

  constructor(
    private stage: Stage,
    private director: Director,
    private hud: HTMLElement,
  ) {
    this.hudRead = hud.querySelector('[data-lens-read]') as HTMLElement;
    this.hudRing = hud.querySelector('[data-lens-ring]') as HTMLElement;
    // the lens radius follows the fluid root size (8rem / 5.75rem at a 16px root)
    const sizeLens = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      this.baseR = Math.round((stage.caps.touch ? 5.75 : 8) * rem);
    };
    sizeLens();
    addEventListener('resize', sizeLens, { passive: true });
    addEventListener('pointermove', this.onMove, { passive: true });
    addEventListener('pointerdown', this.onDown, { passive: true });
    addEventListener('pointerup', () => (this.dragging = false), { passive: true });
    addEventListener('pointercancel', () => (this.dragging = false), { passive: true });
    document.addEventListener('pointerleave', () => (this.inside = false));
    stage.onTick((t, dt) => this.tick(t, dt));
  }

  setMode(mode: Mode, area: HTMLElement | null = null, focus: (() => Rest) | null = null) {
    this.mode = mode;
    this.area = area;
    this.focus = focus;
    this.modeT = -1;
    if (mode === 'off') this.override = null;
  }

  get radius() {
    return this.r;
  }

  private onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && this.area && this.area.contains(e.target as Node)) {
      const el = e.target as HTMLElement;
      if (!el.closest('a,button,input,select,label,textarea')) this.dragging = true;
    }
    this.onMove(e);
  };

  private onMove = (e: PointerEvent) => {
    this.px = e.clientX;
    this.py = e.clientY;
    this.lastMove = performance.now();
    const target = e.target as HTMLElement | null;
    // the whole header (and its gaps between links) is a no-lens zone, as is anything clickable
    this.overInteractive = !!target?.closest?.('a,button,input,select,label,textarea,[role="button"],[data-header],.menu');
    if (this.area) {
      const r = this.area.getBoundingClientRect();
      this.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    }
  };

  private tick(t: number, dt: number) {
    const st = this.stage;
    let tx = this.x;
    let ty = this.y;
    let tr = 0;

    if (this.mode === 'cursor' && this.area) {
      const ar = this.area.getBoundingClientRect();
      const areaVisible = ar.bottom > 0 && ar.top < st.h;
      const touch = st.caps.touch;
      const idle = performance.now() - this.lastMove > 2600;
      if (this.modeT < 0) this.modeT = t;
      this.resting = false;
      if (areaVisible && (touch || idle || !this.inside) && !this.dragging && this.focus) {
        // 1. scan: grow over the bottle and read down the neck and shoulder, at full size
        // 2. glide aside and settle just clear of the glass, so the bottle stays unobstructed
        // 3. rest, breathing slightly, with a readout that says what it is for
        const f = this.focus();
        const rest = Math.min(this.baseR, f.maxR);
        const since = t - this.modeT - 0.4;
        const sc = f.scan;
        if (sc && since < 2.6) {
          const a = Math.max(0, Math.min(1, since / 1.6));
          const e = a * a * (3 - 2 * a);
          const g = Math.max(0, Math.min(1, (since - 1.6) / 1.0));
          const ge = g * g * (3 - 2 * g);
          const grow = Math.min(1, Math.max(0, since / 0.4));
          tx = sc.x + (f.x - sc.x) * ge;
          ty = sc.y0 + (sc.y1 - sc.y0) * e;
          ty += (f.y - ty) * ge;
          tr = since <= 0 ? 0 : (sc.r + (rest - sc.r) * ge) * grow;
        } else {
          tx = f.x;
          ty = f.y;
          tr = rest * (1 + Math.sin(t * 1.6) * 0.015);
          this.resting = true;
        }
        if (!touch && this.inside && !idle) {
          tr = 0;
          this.resting = false;
        }
      }
      if (areaVisible && this.inside && !touch && !idle) {
        tx = this.px;
        ty = this.py;
        tr = this.overInteractive ? 0 : this.baseR;
      }
      if (this.dragging) {
        tx = this.px;
        ty = this.py - 40; // keep the lens above the finger
        tr = this.baseR * 1.1;
      }
    }

    // carried with a target that moves smoothly (the page scrolling under a resting lens)
    if (this.lastTx > -900 && tr > 0 && Math.abs(tx - this.lastTx) < st.h * 0.34 && Math.abs(ty - this.lastTy) < st.h * 0.34) {
      this.x += tx - this.lastTx;
      this.y += ty - this.lastTy;
    }
    this.lastTx = tr > 0 ? tx : -999;
    this.lastTy = ty;

    // first frame: jump into place
    if (this.x < -900) {
      this.x = tx;
      this.y = ty;
    }
    // following a pointer: tight. At rest: still tight enough to stay with the page as it scrolls.
    const k = this.dragging || (!st.caps.touch && this.inside) ? 16 : 12;
    this.x = damp(this.x, tx, k, dt);
    this.y = damp(this.y, ty, k, dt);
    // collapse almost instantly when leaving room for a control; grow back gently
    this.r = damp(this.r, tr, tr < this.r ? 30 : 7, dt);

    let x = this.x;
    let y = this.y;
    let r = this.r;
    const o = this.override;
    if (o && o.w > 0) {
      x += (o.x - x) * o.w;
      y += (o.y - y) * o.w;
      r += (o.r - r) * o.w;
    }
    st.setLens(x, y, r, Math.max(1.5, r * 0.012));

    // HUD only for the hand-held lens, not for the full-screen flip
    const hudOn = r > 8 && (!o || o.w < 0.2) && r < 400;
    // leaving the hero: the readout goes at once (no fade over the next section's copy)
    if (!hudOn && this.hud.classList.contains('is-on') && this.mode === 'cursor' && this.area && this.area.getBoundingClientRect().bottom < 0) this.hud.style.transition = 'none';
    else if (hudOn) this.hud.style.transition = '';
    this.hud.classList.toggle('is-on', hudOn);
    if (hudOn) {
      // compositor-only writes: no width/height changes, so no layout per frame
      this.hud.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      this.hudRing.style.transform = `scale(${r / 100})`;
      // at rest the readout sits centred under the ring (it never covers the bottle);
      // in use it sits bottom right of the ring, or bottom left near the screen edge
      const flip = x + r * 0.72 + this.tagW > st.w - 8;
      this.hudFlip = flip;
      this.hudRead.style.transform = this.resting
        ? `translate(${-this.tagW / 2}px, ${r + 10}px)`
        : `translate(${flip ? -r * 0.72 - this.tagW : r * 0.72}px, ${r * 0.62}px)`;
      if (t - this.lastReadT > 0.14) {
        this.lastReadT = t;
        this.updateReading(x, y, t);
      }
    }
  }

  /** What is under the crosshair? Projected bottle bounds, no raycasting needed. */
  private updateReading(x: number, y: number, t: number) {
    let hit: (typeof sauces)[number] | null = null;
    for (const b of this.stage.existingBottles()) {
      if (!b.root.visible) continue;
      b.spin.getWorldPosition(this.v);
      const c = this.stage.worldToScreen(this.v);
      const hPx = (b.root.scale.y * 1.85) / this.stage.wpp;
      const wPx = hPx * 0.26;
      if (Math.abs(x - c.x) < wPx / 2 && Math.abs(y - c.y) < hPx / 2) {
        hit = b.sauce;
        break;
      }
    }
    const jitter = (Math.sin(t * 7.3) * 0.5 + Math.sin(t * 3.1) * 0.5) * 0.4;
    const how = this.stage.caps.touch ? 'Drag to read' : 'Move to read';
    const text = hit
      ? `<strong>${(hit.reading + jitter).toFixed(1)}°</strong>${hit.name}`
      : `<strong>${(21.4 + jitter * 0.5).toFixed(1)}°</strong>${this.resting ? how : 'Ambient'}`;
    if (text !== this.lastRead) {
      this.hudRead.innerHTML = text;
      this.lastRead = text;
      this.tagW = this.hudRead.offsetWidth || this.tagW;
    }
  }
}
