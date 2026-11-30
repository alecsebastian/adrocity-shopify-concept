import { Vector3 } from 'three';
import { gsap } from 'gsap';
import { sauces } from '../../data/products';
import { reveals, countUp } from '../ui/reveal';
import { WaxPot } from '../gl/pot';
import { Ingredients, type Slot } from '../gl/ingredients/swarm';
import { SETS, SIZE } from '../gl/ingredients/models';
import { Splash, SURFACE } from '../gl/splash';
import { Splatters, type SplatSpec } from '../ui/splatter';
import { Heat } from '../gl/fx/heat';
import { FxGuard } from '../gl/fx/guard';
import { thermalUniforms } from '../gl/thermal';
import { DIM } from '../gl/bottle/geometry';
import { clamp, mix, smooth, type PageMount } from './types';

let pot: WaxPot | null = null;
let ingredients: Ingredients | null = null;
let splash: Splash | null = null;
let heat: Heat | null = null;
const heatGuard = new FxGuard('heat haze');
const HERO = 'red-shift';
const DIP = 'afterglow';

type Box = { left: number; top: number; width: number; height: number };

export const mountHome: PageMount = (ctx) => {
  const { main, stage, director, lens, caps, chrome } = ctx;
  const reduced = caps.reducedMotion;
  const cleanups: (() => void)[] = [];
  cleanups.push(reveals(main, reduced));

  const q = <T extends HTMLElement>(s: string) => main.querySelector(s) as T;
  const heroSec = q('.hero');
  const heroAnchor = q('[data-anchor="hero"]');
  const flipSec = q('.flip');
  const specSec = q('.spectrum');
  const specAnchor = q('[data-anchor="spectrum"]');
  const steps = [...main.querySelectorAll<HTMLElement>('.step')];
  const dial = [...main.querySelectorAll<HTMLElement>('.spectrum__dial li')];
  const dipSec = q('.dip');
  const dipAnchor = q('[data-anchor="dip"]');
  const dipSteps = [...main.querySelectorAll<HTMLElement>('[data-dip-step]')];
  const procSec = q('.process');
  const bundleSec = q('.bundle');
  const bundleAnchor = q('[data-anchor="bundle"]');
  const splashAnchor = q('[data-anchor="splash"]');
  const specStage = q('.spectrum__stage');
  const dipStage = q('.dip__stage');

  // ---- spectrum: which reading is active (works with or without WebGL) ----
  let activeIdx = -1;
  let a = 0; // continuous index, straight from the scroll position (drives the text)
  let av = 0; // the same, eased in time: what the bottles, ingredients and effects follow
  const dock = document.querySelector<HTMLElement>('[data-dock]');
  const computeA = () => {
    // desktop: mid-screen. Mobile: the middle of the window left between the
    // pinned bottles and the bottom dock, which is where the cards are readable.
    let mid = innerHeight * 0.5;
    if (innerWidth <= 820) {
      const stageBottom = (specAnchor.parentElement as HTMLElement).getBoundingClientRect().bottom;
      const dockTop = dock ? dock.getBoundingClientRect().top : innerHeight;
      mid = (stageBottom + dockTop) / 2;
    }
    const cs = steps.map((s) => {
      const r = s.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    if (mid <= cs[0]) return 0;
    if (mid >= cs[cs.length - 1]) return cs.length - 1;
    for (let i = 0; i < cs.length - 1; i++) {
      if (mid >= cs[i] && mid < cs[i + 1]) {
        const t = (mid - cs[i]) / (cs[i + 1] - cs[i]);
        // hold on each bottle, move between them
        // a short hold on each flavour, then a long, even transition to the next
        return i + smooth(0.12, 0.88, t);
      }
    }
    return 0;
  };
  const setActive = (i: number) => {
    if (i === activeIdx) return;
    activeIdx = i;
    dial.forEach((d, j) => d.classList.toggle('is-on', j === i));
    steps.forEach((s, j) => s.classList.toggle('is-active', j === i));
    const num = steps[i]?.querySelector<HTMLElement>('[data-count]');
    if (num && !reduced) countUp(num, Number(num.dataset.count), 0.9);
  };
  const onScroll = () => {
    a = computeA();
    setActive(Math.round(a));
    // dip step labels (without WebGL; with it, the rig sets them from the bottle's own progress)
    if (!stage) {
      const dr = dipSec.getBoundingClientRect();
      const dp = clamp(-dr.top / (dr.height - innerHeight));
      const ds = dp < 0.18 ? 0 : dp < 0.46 ? 1 : dp < 0.8 ? 2 : 3;
      dipSteps.forEach((el, j) => el.classList.toggle('is-on', j === ds));
    }
  };
  cleanups.push(ctx.scroll.on(onScroll));
  onScroll();

  // heat response: its state, for the review tools
  const fxState = ((window as any).__ironbow ??= {}).fx ?? (((window as any).__ironbow.fx = {}) as Record<string, string>);
  fxState.heat = !stage ? 'fallback (static glow)' : reduced ? 'reduced (still haze, no embers)' : 'on';

  // hash links (#spectrum) scroll smoothly
  const onHash = (e: Event) => {
    const h = (e as CustomEvent).detail as string;
    const el = main.querySelector(h);
    if (el) ctx.scroll.to(el as HTMLElement);
  };
  document.addEventListener('route:hash', onHash);
  cleanups.push(() => document.removeEventListener('route:hash', onHash));
  if (location.hash) requestAnimationFrame(() => onHash(new CustomEvent('h', { detail: location.hash })));

  if (!stage || !director || !lens) return () => cleanups.forEach((f) => f());

  // ---- WebGL choreography ----
  if (!pot) {
    pot = new WaxPot(sauces.find((s) => s.slug === DIP)!.colour);
    stage.add(pot.root);
  }
  const P = pot;
  if (!ingredients) {
    ingredients = new Ingredients(stage);
    stage.add(ingredients.root);
  }
  if (!splash) {
    splash = new Splash();
    stage.add(splash.root);
  }
  if (!heat) {
    heat = new Heat(stage);
    stage.add(heat.embers);
    if (!heat.refract) stage.add(heat.hazeMesh);
    const H = heat;
    stage.post.add((r) => H.post(r));
    stage.onTick((t, dt) => H.update(t, dt));
    stage.awake.add(() => H.active);
  }
  const ING = ingredients;
  const SPL = splash;
  const keepAwake = () => SPL.root.visible || ING.items.some((i) => i.obj.visible);
  stage.awake.add(keepAwake);
  cleanups.push(() => stage.awake.delete(keepAwake));
  let mx = 0;
  let my = 0;
  let pointer: { x: number; y: number } | null = null;
  const onPointer = (e: PointerEvent) => {
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
    pointer = { x: e.clientX, y: e.clientY };
  };
  addEventListener('pointermove', onPointer, { passive: true });
  cleanups.push(() => removeEventListener('pointermove', onPointer));

  /**
   * Lens rest: beside the bottle, its edge just clear of the glass at label height, so the neck,
   * shoulder and label stay unobstructed. It reads the heat bleeding off the bottle into the room.
   * Sized to the space between the bottle and the screen edge; the arrival scan runs down the
   * bottle itself at full size first, so what it does is shown before it parks.
   */
  const heroCenter = () => {
    const r = heroAnchor.getBoundingClientRect();
    const h = r.height;
    const cx = r.left + r.width / 2;
    const half = h * 0.125; // the bottle is a quarter as wide as it is tall
    const top = (document.querySelector<HTMLElement>('.site-header')?.offsetHeight || 56) + 8;
    const dockTop = dock && innerWidth <= 820 ? dock.getBoundingClientRect().top - 8 : innerHeight - 8;
    // ring and the readout under it stay inside the bottle's own box (and on screen), never over copy
    const yTop = Math.max(top, r.top);
    const yBot = Math.min(dockTop, r.bottom) - 48;
    // two places to rest, beside the glass: by the label (the bottle at its widest), or by the neck
    // (narrow, so there is more room, but the ring must end above the shoulder). Take the bigger ring.
    const spot = (centreY: number, halfW: number, maxR: number) => {
      const xb = cx + halfW + 8;
      let rl = Math.min(lens.baseR, (innerWidth - 8 - xb) / 2, maxR, (yBot - yTop) / 2);
      const y = clamp(centreY, yTop + rl, Math.max(yTop + rl, yBot - rl));
      return { x: xb + rl, y, rl };
    };
    const byLabel = spot(r.top + h * 0.6, half, Infinity);
    const byNeck = spot(r.top + h * 0.27, h * 0.06, h * 0.1);
    const best = byNeck.rl > byLabel.rl * 1.15 ? byNeck : byLabel;
    // too little of the bottle's box left on screen: the lens closes rather than land on copy
    if (best.rl < 28) return { x: best.x, y: yTop, maxR: 0 };
    const { x, y, rl } = best;
    const scanR = Math.max(40, Math.min(lens.baseR, r.width / 2 - 6, h * 0.2));
    return { x, y, maxR: rl, scan: { x: cx, y0: r.top + h * 0.16, y1: r.top + h * 0.5, r: scanR } };
  };
  lens.setMode(reduced ? 'off' : 'cursor', heroSec, heroCenter);

  let isMobile = innerWidth <= 820;
  // --header-h is in rem (it scales with the fluid root), so measure the header itself
  const readHeaderH = () => document.querySelector<HTMLElement>('.site-header')?.offsetHeight || 58;
  let headerH = readHeaderH();
  const onResize = () => {
    isMobile = innerWidth <= 820;
    headerH = readHeaderH();
  };
  addEventListener('resize', onResize);
  cleanups.push(() => removeEventListener('resize', onResize));
  const mobile = () => isMobile;
  // splatter marks: where the splash's droplets land on the page. Around the dish, and on the
  // corners of the big step numerals; never over words. Rebuilt when the layout changes shape.
  const nums = [...main.querySelectorAll<HTMLElement>('.process__num')];
  let splats: Splatters | null = null;
  let splatsMobile: boolean | null = null;
  const buildSplats = () => {
    if (splatsMobile === mobile()) return;
    splats?.dispose();
    splatsMobile = mobile();
    const box = splashAnchor;
    const specs: SplatSpec[] = splatsMobile
      ? [
          { target: box, x: 0.1, y: 0.86, size: '18%', dir: 200, at: 0.24, seed: 1 },
          { target: box, x: 0.9, y: 0.24, size: '13%', dir: -25, at: 0.22, seed: 2 },
          { target: box, x: 0.94, y: 0.9, size: '9%', dir: 30, at: 0.3, seed: 3, spread: 0.9 },
          { target: nums[0], x: 0.9, y: 0.25, size: '0.6em', dir: 160, at: 0.34, seed: 4 },
          { target: nums[1], x: 0.95, y: 0.2, size: '0.7em', dir: -20, at: 0.36, seed: 5 },
          { target: nums[2], x: 0.85, y: 0.75, size: '0.45em', dir: 150, at: 0.44, seed: 6, spread: 0.9 },
          { target: nums[3], x: 0.95, y: 0.22, size: '0.65em', dir: -35, at: 0.46, seed: 7 },
        ]
      : [
          { target: box, x: 0.08, y: 0.8, size: '11%', dir: 195, at: 0.24, seed: 1 },
          { target: box, x: 0.94, y: 0.3, size: '8.5%', dir: -20, at: 0.22, seed: 2 },
          { target: box, x: 0.9, y: 0.97, size: '6%', dir: 35, at: 0.3, seed: 3, spread: 0.9 },
          { target: box, x: 0.05, y: 0.4, size: '4.5%', dir: 185, at: 0.32, seed: 8 },
          { target: nums[1], x: 0.95, y: 0.22, size: '0.55em', dir: 200, at: 0.4, seed: 5 },
          { target: nums[2], x: 0.92, y: 0.18, size: '0.8em', dir: -25, at: 0.34, seed: 6 },
          { target: nums[3], x: 0.9, y: 0.8, size: '0.6em', dir: 20, at: 0.38, seed: 7, spread: 0.9 },
        ];
    splats = new Splatters(specs, '#8e2a17', '#3a0b07');
  };
  buildSplats();
  addEventListener('resize', buildSplats);
  cleanups.push(() => {
    removeEventListener('resize', buildSplats);
    splats?.dispose();
  });
  const box = (el: HTMLElement): Box => el.getBoundingClientRect();
  const sub = (b: Box, l: number, t: number, w: number, h: number): Box => ({
    left: b.left + b.width * l,
    top: b.top + b.height * t,
    width: b.width * w,
    height: b.height * h,
  });

  // ---------------------------------------------------------------------------
  // The flavour section: a shelf and a stage.
  // Every bottle stands small on its own segment of the temperature bar (the shelf);
  // the active one rises into the stage above it, large, with its ingredients composed
  // around it. Nothing overlaps: the shelf slots are the bar's own segments, and the
  // stage sits above the shelf. Phones have no room for a shelf, so there the others
  // fold away into their segment.
  // ---------------------------------------------------------------------------
  const dialItems = [...main.querySelectorAll<HTMLElement>('.spectrum__dial li')];
  interface SpecLayout {
    slots: { x: number; base: number; w: number }[];
    shelfH: number;
    hero: { cx: number; bottom: number; h: number };
    stage: Box;
  }
  const flipEyebrow = q('.flip__sticky .eyebrow');
  /** Phones: during the flip the bottles use the space above the flip copy (the stage is still below). */
  const flipBox = (): Box => {
    const top = headerH + 8;
    return { left: 0, top, width: stage.w, height: Math.max(60, flipEyebrow.getBoundingClientRect().top - 16 - top) };
  };
  // measured once per frame (the choreography, ingredients and both effects all read it)
  let layoutFrame = -1;
  let layoutCache: SpecLayout | null = null;
  let frameNo = 0;
  const specLayout = (box?: Box): SpecLayout => {
    if (!box && layoutFrame === frameNo && layoutCache) return layoutCache;
    if (!box) {
      layoutFrame = frameNo;
      layoutCache = measureSpec();
      return layoutCache;
    }
    return measureSpec(box);
  };
  const measureSpec = (box?: Box): SpecLayout => {
    if (box) {
      const cx = box.left + box.width / 2;
      const bottom = box.top + box.height;
      // too little room above the copy (it is scrolling away): the bottles fold away rather than squeeze in
      const h = box.height * 0.96 * smooth(110, 190, box.height);
      return { slots: dialItems.map(() => ({ x: cx, base: bottom, w: 0 })), shelfH: 0, hero: { cx, bottom, h }, stage: box };
    }
    const st = specStage.getBoundingClientRect();
    const pinTop = mobile() ? headerH : 0;
    // desktop: until the stage pins (and through the flip, while it is still below) use where it
    // will pin; the stage is a side column there, so nothing is in the way. Phones: the stage is
    // full width under the heading, so the bottles stay inside it as it scrolls into place.
    const shift = !mobile() && st.top > pinTop ? pinTop - st.top : 0;
    const stageBox: Box = { left: st.left, top: st.top + shift, width: st.width, height: st.height };
    const gap = mobile() ? 6 : 10;
    const slots = dialItems.map((li) => {
      const r = li.getBoundingClientRect();
      return { x: r.left + r.width / 2, base: r.top + shift - gap, w: r.width };
    });
    const shelfH = mobile() ? 0 : Math.min(stageBox.height * 0.16, slots[0].w * 2.4);
    const top = stageBox.top + Math.max(mobile() ? 6 : headerH + 10, stageBox.height * 0.05);
    const bottom = (mobile() ? slots[0].base : slots[0].base - shelfH) - stageBox.height * 0.035;
    return { slots, shelfH, hero: { cx: stageBox.left + stageBox.width / 2, bottom, h: Math.max(40, (bottom - top) * 0.95) }, stage: stageBox };
  };
  /** Bottle i between its shelf slot (lift 0) and the stage (lift 1); tuck folds it into the bar. */
  const specPose = (L: SpecLayout, i: number, lift: number, tuck = 0) => {
    const sl = L.slots[i];
    const f = lift * lift * (3 - 2 * lift);
    const x = mix(sl.x, L.hero.cx, f);
    const bottom = mix(sl.base, L.hero.bottom, f);
    const h = mix(L.shelfH * (1 - tuck), L.hero.h, f);
    const pose = director.fromRect({ left: x - 10, top: bottom - h, width: 20, height: h }, 1);
    // labels face forward at rest; a half turn as it rises, landing face on
    pose.ry = Math.sin(f * Math.PI) * 0.6;
    pose.ir = 1 - f;
    pose.shadow = 0;
    return pose;
  };
  /** How far bottle i is lifted for a continuous active index: one at a time, never both mid-air. */
  const liftOf = (i: number, act: number) => 1 - smooth(0, 0.5, Math.abs(i - act));

  /**
   * A composed still life around the active bottle: two large pieces at its feet, two behind
   * at shoulder height. dx and size in bottle heights, dy up from the bottle's base.
   */
  const COMP: [number, number, number, number][] = [
    [0.37, 0.17, 0.36, 0.9],
    [-0.38, 0.15, 0.31, 0.6],
    [-0.34, 0.6, 0.25, -1.2],
    [0.35, 0.66, 0.23, -1.4],
  ];
  const CHILLI = new Set(['fresno', 'habanero', 'bonnet', 'reaper', 'morita']);
  const restRot = (kind: string, k: number): [number, number, number] => {
    // citrus wheels face the camera (edge on they read as a white disc)
    if (kind === 'blood-orange') return k === 3 ? [1.4, 0, -0.3] : [1.2, 0, 0.35];
    if (CHILLI.has(kind)) return k % 2 === 0 ? [0.25, 0.5, -1.15] : [0.2, -0.6, 0.95];
    return [0.35, 0.4 + k, 0.15];
  };
  /** Slots for a sauce's ingredients around a bottle (screen px), fitted to the space either side. */
  const compSlots = (slug: string, cx: number, bottom: number, h: number, area: Box): Slot[] => {
    const side = Math.min(cx - area.left, area.left + area.width - cx) - 10;
    const fit = Math.min(1, side / (0.56 * h));
    return COMP.map(([dx, dy, sz, z], k) => {
      const kind = SETS[slug][k];
      return { x: cx + dx * h * fit, y: bottom - dy * h, z, size: sz * h * fit * (0.75 + 0.25 * SIZE[kind]), rot: restRot(kind, k) };
    });
  };
  /** Pack a sauce's composition into its shelf slot as it lowers (lift 0 = packed away). */
  const compAt = (slug: string, L: SpecLayout, i: number, lift: number): Slot[] => {
    const f = lift * lift * (3 - 2 * lift);
    const full = compSlots(slug, L.hero.cx, L.hero.bottom, L.hero.h, L.stage);
    // pack into the shelf bottle; on phones (no shelf) into the bottle itself, never onto the bar's labels
    const px = L.shelfH > 0 ? L.slots[i].x : L.hero.cx;
    const py = L.shelfH > 0 ? L.slots[i].base - L.shelfH / 2 : L.hero.bottom - L.hero.h / 2;
    return full.map((c) => ({ ...c, x: mix(px, c.x, f), y: mix(py, c.y, f), size: c.size * f }));
  };

  /** The dip's upright pose (shared by the dip and by Afterglow's entrance from the shelf). */
  const dipUpright = (b: Box) => {
    const bh = b.height * (mobile() ? 0.66 : 0.62);
    return { bh, x: b.left + b.width / 2, y: b.top + b.height * 0.42 };
  };

  /** After 99°: 0 while the stage is pinned, 1 once the section has mostly scrolled away. */
  const specExit = (sr: DOMRect) => smooth(stage.h * 0.98, stage.h * 0.5, sr.bottom);

  const rect = (el: HTMLElement) => el.getBoundingClientRect();
  const onScreen = (r: Box, vh: number) => r.top + r.height > 0 && r.top < vh;

  /** Ingredients and the splash, placed every frame whatever the choreography did. */
  const ingredientsAndSplash = (t: number) => {
    const vh = stage.h;
    const mid = vh * 0.5;
    const hr = rect(heroSec);
    const fr = rect(flipSec);
    const sr = rect(specSec);
    const dr = rect(dipSec);
    const br = rect(bundleSec);
    ING.clear();
    SPL.root.visible = false;

    // hero: two of Red Shift's ingredients at the bottle's left foot (the right side is the lens's)
    if (hr.top + hr.height > vh * 0.15 && fr.top > mid * 0.2) {
      const an = rect(heroAnchor);
      const h = an.height;
      const cx = an.left + an.width / 2;
      const left = cx - h * 0.125 - an.left;
      // both sit wholly left of the glass: nothing in front of the label
      const s0 = Math.min(h * 0.22, left * 1.0);
      const s2 = Math.min(h * 0.15, left * 0.8);
      ING.compose('red-shift', [
        { x: cx - h * 0.125 - s0 * 0.42 - 4, y: an.top + h - s0 * 0.58, z: 0.7, size: s0, rot: [0.25, 0.5, -1.2] },
        { x: 0, y: 0, z: 0, size: 0 },
        { x: cx - h * 0.125 - s2 * 0.55, y: an.top + h * 0.5, z: -1.1, size: s2, rot: [0.3, 0.6, 0.1] },
        { x: 0, y: 0, z: 0, size: 0 },
      ]);
    }
    // flip + spectrum: the active sauce's still life; the rest packed into their shelf slots
    if (fr.top <= mid * 0.2 && sr.bottom > mid * 0.6) {
      const inFlip = fr.bottom > mid;
      const L = inFlip && mobile() ? specLayout(flipBox()) : specLayout();
      const act = inFlip ? 2 : av;
      const fp = clamp(-fr.top / (fr.height - vh));
      const e = specExit(sr);
      sauces.forEach((s, i) => {
        let lift = liftOf(i, act);
        if (inFlip) lift = i === 2 ? smooth(0.45, 0.85, fp) : 0;
        if (i === 4) lift *= 1 - smooth(0, 0.35, e);
        ING.compose(s.slug, compAt(s.slug, L, i, lift));
      });
    }
    // the liquid moment: a Scotch bonnet drops into a dish of sauce
    const xr = rect(splashAnchor);
    if (onScreen(xr, vh) && xr.width > 0) {
      SPL.root.visible = true;
      // sized so the tallest moment (crown tips, jet, droplet arcs) fits inside the box
      const dishW = Math.min(xr.width * 0.74, xr.height * 1.12);
      const cx = xr.left + xr.width / 2;
      const cy = xr.top + xr.height * 0.68;
      stage.screenToWorld(cx, cy, 0, SPL.root.position);
      SPL.root.scale.setScalar((dishW * stage.wpp) / 2.04);
      SPL.root.rotation.set(0.62, t * 0.04, 0);
      SPL.root.updateMatrixWorld();
      // keyed to the dish's centre: the impact lands as it reaches ~70% of the screen,
      // the crown peaks around mid-screen, and it has settled by the upper third
      const xc = xr.top + xr.height * 0.68;
      const p = reduced ? 1 : clamp((vh * 0.95 - xc) / (vh * 0.62));
      const hit = 0.36;
      const tau = p < hit ? -1 : Math.min(1, (p - hit) / (1 - hit));
      SPL.set(tau, t);
      splats?.update(tau);
      // impact point and the floating spot, in screen space
      const w = (x: number, y: number, z: number) => {
        const v = SPL.root.localToWorld(new Vector3(x, y, z));
        const sc = stage.worldToScreen(v);
        return { x: sc.x, y: sc.y, z: v.z };
      };
      const size = dishW * 0.22;
      const centre = w(0, SURFACE, 0);
      if (tau < 0) {
        // falling, gathering speed
        const k = (p / hit) ** 2;
        // desktop: drops in from above, beside the headline. Mobile: the headline sits above
        // the dish, so the fall starts inside the splash's own box and never crosses the type.
        const y0 = mobile() ? xr.top + size * 0.5 : xr.top - vh * 0.2;
        ING.place('afterglow', 0, centre.x, y0 + (centre.y - size * 0.35 - y0) * k, centre.z + 0.4, size);
      } else if (tau < 0.12) {
        // under the surface
        ING.place('afterglow', 0, centre.x, centre.y + size * 0.4 * (tau / 0.12), centre.z - 0.2, size * (1 - tau / 0.12));
      } else if (tau > 0.62) {
        // bobs back up and floats
        const fx = 0.34, fz = 0.22;
        const f = w(fx, SPL.heightAt(fx, fz) - 0.02, fz);
        ING.place('afterglow', 0, f.x, f.y, f.z + 0.1, size * clamp((tau - 0.62) / 0.2));
      }
    }
    // the set: one headline chilli tucked behind each bottle, inside the row (never over the copy)
    if (br.top <= vh * 0.75 && br.bottom > 0) {
      const b = rect(bundleAnchor);
      const w = b.width / 5;
      sauces.forEach((s, i) => {
        const cx = b.left + w * (i + 0.5);
        ING.place(s.slug, 0, cx + w * 0.3, b.top + b.height * 0.3, -2.2, Math.min(w * 0.7, b.height * 0.26), [0.3, 0.4, i % 2 ? 0.9 : -0.9]);
      });
    }
  };

  // ---------------------------------------------------------------------------
  // Heat response. Tied to the reading of the bottle that is up on the
  // stage: nothing at 18°, a subtle haze by 63°, haze and a few embers at 99°. It grows in with
  // the bottle as it rises, and stays inside the stage (never over the copy).
  // ---------------------------------------------------------------------------
  const heatFx = (dt: number) => {
    if (!heat) return;
    const vh = stage.h;
    const mid = vh * 0.5;
    const fr = flipSec.getBoundingClientRect();
    const sr = specSec.getBoundingClientRect();
    if (!(fr.bottom <= mid && sr.bottom > mid * 0.6) || specExit(sr) > 0.3) {
      heat.set(null, 0);
      return;
    }
    const k = Math.max(0, Math.min(4, Math.round(av)));
    const L = specLayout();
    const lift = liftOf(k, av);
    const f = lift * lift * (3 - 2 * lift);
    const sl = L.slots[k];
    const hgt = mix(L.shelfH, L.hero.h, f);
    const cx = mix(sl.x, L.hero.cx, f);
    const bottom = mix(sl.base, L.hero.bottom, f);
    const ceiling = Math.max(L.stage.top, 0) + (mobile() ? headerH + 4 : headerH + 8);
    heat.hazeEnabled = !heatGuard.tripped;
    heat.set({ cx, top: bottom - hgt, w: hgt * 0.25, h: hgt, ceiling, left: L.stage.left + 4, right: L.stage.left + L.stage.width - 4 }, sauces[k].reading, f);
    if (heat.active && f > 0.5) heatGuard.sample(dt);
    if (heatGuard.tripped) fxState.heat = 'fallback (embers only, frame time)';
  };

  const rig = {
    update: (t: number, dt: number) => {
      frameNo++;
      // ease the flavour index: a wheel notch becomes a glide, not a jump. A big jump (a nav
      // link) still settles in about a second; reduced motion follows the scroll directly.
      if (reduced) av = a;
      else av += (a - av) * (1 - Math.exp(-3.2 * Math.min(dt, 0.05)));
      if (Math.abs(a - av) < 1e-4) av = a;
      choreo(t, dt);
      heatFx(dt);
      ingredientsAndSplash(t);
      ING.update(t, dt, pointer, reduced);
    },
  };

  let dipView = 0;
  let glSteps = false;
  const setDipStep = (n: number) => dipSteps.forEach((el, j) => el.classList.toggle('is-on', j === n));

  const choreo = (t: number, dt: number) => {
    glSteps = true;
    {
      const drv = dipSec.getBoundingClientRect();
      const dpRaw = clamp(-drv.top / (drv.height - stage.h));
      dipView = reduced ? dpRaw : dipView + (dpRaw - dipView) * (1 - Math.exp(-9 * dt));
      const vh = stage.h;
      const vw = stage.w;
      const mid = vh * 0.5;
      const hr = heroSec.getBoundingClientRect();
      void hr;
      const fr = flipSec.getBoundingClientRect();
      const sr = specSec.getBoundingClientRect();
      const dr = dipSec.getBoundingClientRect();
      const pr = procSec.getBoundingClientRect();
      const br = bundleSec.getBoundingClientRect();
      const fp = clamp(-fr.top / (fr.height - vh));
      const dp = clamp(-dr.top / (dr.height - vh));
      const diag = Math.hypot(vw, vh);

      // reset per-frame extras
      lens.override = null;
      P.root.visible = false;
      thermalUniforms.uIrAll.value = 0;
      chrome.forceTone(null);
      const dipBottle = stage.bottle(DIP);
      dipBottle.waxReveal = -Infinity;

      // where the spectrum anchor will sit once its sticky stage pins (exact, from layout)
      const ar = specAnchor.getBoundingClientRect();
      const str = (specAnchor.parentElement as HTMLElement).getBoundingClientRect();
      const pinTop = mobile() ? headerH : 0;
      const pinned: Box = { left: ar.left, top: ar.top - str.top + pinTop, width: ar.width, height: ar.height };
      const heroBox = (): Box => {
        const r = heroAnchor.getBoundingClientRect();
        return { left: r.left, top: Math.max(r.top, vh * 0.08), width: r.width, height: r.height };
      };

      if (fr.top > mid * 0.2) {
        // ---------- HERO ----------
        const pose = director.fromRect(heroAnchor.getBoundingClientRect(), 1);
        const hp = clamp(-hr.top / hr.height);
        pose.ry = -0.55 + Math.sin(t * 0.35) * 0.3 + mx * 0.25 + hp * 1.2;
        pose.rx = my * 0.05;
        pose.rz = 0.03 + Math.sin(t * 0.5) * 0.015;
        director.set(HERO, pose, 20);
      } else if (fr.top <= mid * 0.2 && fr.bottom > mid) {
        // ---------- FLIP ----------
        const L = mobile() ? specLayout(flipBox()) : specLayout();
        // desktop: Red Shift is carried straight onto the flavour stage (a side column, clear of the
        // copy). Phones: the flip has its own space, and the stage takes over without a crossing.
        const zone = mobile() ? 'flip' : 'spec';
        if (reduced) {
          // reduced motion: no dilating lens, no scrubbed travel. The room dissolves to infrared and back.
          thermalUniforms.uIrAll.value = fp > 0.08 && fp < 0.85 ? 1 : 0;
          chrome.forceTone('dark');
          sauces.forEach((s, i) => director.enter(s.slug, zone, specPose(L, i, i === 2 ? 1 : 0), 40, true));
          return;
        }
        const open = smooth(0.0, 0.4, fp);
        const close = smooth(0.82, 1.0, fp);
        // start the lens on the bottle where it actually is (the hero anchor has scrolled away)
        const hb = heroBox();
        const hc = { x: hb.left + hb.width / 2, y: hb.top + hb.height * 0.42 };
        const cx = mix(hc.x, vw * 0.5, open);
        const cy = mix(hc.y, vh * 0.5, open);
        const r = mix(lens.baseR, diag * 0.62, open) * (1 - close);
        lens.override = { x: cx, y: cy, r, w: 1 };
        chrome.forceTone('dark');
        // Red Shift is carried from the hero onto the flavour stage; the others take their places on the shelf
        const appear = smooth(0.3, 0.75, fp);
        sauces.forEach((s, i) => {
          if (s.slug === HERO) {
            const dest = specPose(L, 2, 1);
            const start = director.fromRect(heroBox(), 1);
            const k = smooth(0, 0.5, fp);
            director.enter(s.slug, zone, { ...dest, x: mix(start.x, dest.x, k), y: mix(start.y, dest.y, k), h: mix(start.h, dest.h, k), ry: mix(-0.55, 0, k), ir: 0 }, mobile() ? 20 : 8, true);
          } else {
            const st = clamp(appear * 1.4 - Math.abs(i - 2) * 0.2);
            if (st > 0.01) director.enter(s.slug, zone, specPose(L, i, 0, 1 - st), mobile() ? 20 : 8);
          }
        });
      } else if (fr.bottom <= mid && sr.bottom > mid * 0.6) {
        // ---------- SPECTRUM ----------
        const L = specLayout();
        const e = specExit(sr);
        sauces.forEach((s, i) => {
          let lift = liftOf(i, av);
          // after 99°: White Hot steps back down to its segment...
          if (i === 4) lift *= 1 - smooth(0, 0.35, e);
          // ...then the scale closes, hottest first, each bottle folding into its own segment
          const tuck = smooth(0.3 + (4 - i) * 0.08, 0.55 + (4 - i) * 0.08, e);
          // phones: the stage scrolls into place, so follow it tightly
          director.enter(s.slug, 'spec', specPose(L, i, lift, tuck), mobile() ? 22 : 8);
        });
        // Afterglow is the one that gets sealed: once its segment has closed it rises in the dip
        if (e > 0.64) {
          const u = dipUpright(box(dipAnchor));
          const grow = smooth(0.64, 0.95, e);
          const pose = director.fromRect({ left: u.x - 10, top: u.y - u.bh / 2 + (1 - grow) * u.bh * 0.08, width: 20, height: u.bh }, 1);
          pose.ry = -0.6;
          pose.shadow = 0;
          director.enter(DIP, 'dip', pose, 6);
        }
      } else if (dr.top <= mid && dr.bottom > mid) {
        // ---------- DIP ----------
        // One phase table drives the bottle and the step list, from the same eased progress,
        // so the highlighted step is always what the bottle is doing.
        const b = box(dipAnchor);
        const u = dipUpright(b);
        if (reduced) {
          // reduced motion: the finished, sealed bottle at rest, label forward
          const still = director.fromRect({ left: u.x - 10, top: u.y - u.bh / 2, width: 20, height: u.bh }, 1);
          director.enter(DIP, 'dip', still, 40);
          setDipStep(3);
          return;
        }
        const dv = dipView;
        const bh = u.bh;
        const potH = bh * 0.42;
        const potW = potH * 1.25;
        const potBase = b.top + b.height * 0.96;
        const surfaceY = potBase - potH * 0.8;
        const cx = u.x;
        const sInvert = smooth(0.02, 0.16, dv);
        const sDown = smooth(0.2, 0.34, dv);
        const sOut = smooth(0.46, 0.56, dv);
        const sUp = smooth(0.56, 0.68, dv);
        const sRun = smooth(0.62, 0.8, dv);
        const sSet = smooth(0.8, 0.95, dv);
        const capLen = bh * ((DIM.capTop - DIM.waxSkirt) / DIM.height);
        const yAbove = surfaceY - bh / 2 - bh * 0.06; // inverted, cap just above the wax
        const yDip = surfaceY - bh / 2 + capLen + bh * 0.02; // cap under the surface
        let y = mix(u.y, yAbove, sInvert);
        y = mix(y, yDip, sDown * (1 - sOut));
        y = mix(y, u.y, sUp);
        const pose = director.fromRect({ left: cx - 10, top: y - bh / 2, width: 20, height: bh }, 1);
        pose.rz = Math.PI * sInvert * (1 - sUp);
        // shows the seal side while it works, then turns label-forward as it sets
        pose.ry = mix(-0.6, -0.25, sRun) * (1 - sSet) + Math.sin(t * 0.4) * 0.04 * (1 - sSet);
        pose.shadow = sUp * 0.5;
        director.enter(DIP, 'dip', pose, 9);
        // wax coats the cap as it goes under, then the drips run once it is upright
        const skirt = DIM.waxSkirt;
        if (dv < 0.2) dipBottle.waxReveal = DIM.capTop + 0.05;
        else if (dv < 0.46) dipBottle.waxReveal = mix(DIM.capTop + 0.05, skirt, smooth(0.22, 0.36, dv));
        else dipBottle.waxReveal = mix(skirt, DIM.waxDripLow - 0.04, sRun);
        if (dv >= 0.8) dipBottle.waxReveal = -Infinity;
        setDipStep(dv < 0.18 ? 0 : dv < 0.46 ? 1 : dv < 0.8 ? 2 : 3);

        // the pot
        const pp = director.fromRect({ left: cx - potW / 2, top: potBase - potH, width: potW, height: potH }, 1);
        // the pot rises in as the bottle turns over, and sinks away once it is upright again
        const inPot = smooth(0.03, 0.15, dv);
        const away = (1 - smooth(0.56, 0.7, dv)) * inPot;
        P.root.visible = away > 0.01;
        // grows and shrinks on its own base: it never dips below the stage into the copy
        P.root.position.set(pp.x, pp.y - pp.h / 2, 0);
        P.root.scale.setScalar(pp.h * (0.2 + 0.8 * away) * (away > 0.01 ? 1 : 0.001));
        P.root.rotation.y = t * 0.05;
        P.ripple.value = sDown > 0.02 && sOut < 0.98 ? 0.6 : Math.max(0, P.ripple.value - 0.01);
        P.time.value = t;
      } else if (br.top <= vh * 0.75 && br.bottom > 0) {
        // ---------- THE FULL SPECTRUM ----------
        // the line-up: labels face forward, no idle turning
        const b = box(bundleAnchor);
        sauces.forEach((s, i) => {
          const w = b.width / 5;
          const pose = director.fromRect({ left: b.left + w * i, top: b.top, width: w, height: b.height }, 0.94);
          pose.shadow = 0.25;
          director.enter(s.slug, 'bundle', pose, 16);
        });
      }
      void pr;
    }
  };
  stage.attach(rig);

  return () => {
    stage.detach(rig);
    lens.setMode('off');
    thermalUniforms.uIrAll.value = 0;
    if (pot) pot.root.visible = false;
    if (splash) splash.root.visible = false;
    ingredients?.clear();
    ingredients?.items.forEach((i) => (i.obj.visible = false));
    stage.bottle(DIP).waxReveal = -Infinity;
    chrome.forceTone(null);
    cleanups.forEach((f) => f());
    gsap.killTweensOf(main.querySelectorAll('*'));
  };
};
