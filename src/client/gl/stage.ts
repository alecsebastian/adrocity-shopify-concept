import {
  ACESFilmicToneMapping,
  Timer,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { sauces, type Sauce } from '../../data/products';
import { Bottle } from './bottle/bottle';
import { buildStudioEnv } from './env';
import { createBackdrop, MAX_HALOS } from './backdrop';
import { thermalUniforms } from './thermal';
import { ensureLabelFonts } from './bottle/label';
import type { Caps } from '../tier';

export interface Rig {
  update(t: number, dt: number): void;
  dispose?(): void;
}

const FOV = 24;
const CAM_Z = 9;

/**
 * One renderer, one scene, one canvas for the whole visit. Pages attach "rigs" that
 * choreograph the shared objects; the canvas never tears down between routes so objects
 * can travel from page to page.
 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  readonly caps: Caps;
  readonly backdrop = createBackdrop();
  private bottles = new Map<string, Bottle>();
  private rigs = new Set<Rig>();
  private late = new Set<Rig>();
  /** Return true while something needs drawing; when false the stage clears once and idles. */
  shouldRender: () => boolean = () => true;
  /** Extra reasons to keep drawing (page objects that are not bottles: ingredients, the splash). */
  readonly awake = new Set<() => boolean>();
  /** Passes drawn after the scene, onto the finished frame (the heat haze). */
  readonly post = new Set<(r: WebGLRenderer) => void>();
  private idle = false;
  private clock = new Timer();
  private running = false;
  private raf = 0;
  private dprCap: number;
  private dpr = 1;
  private frameTimes: number[] = [];
  private lastQualityCheck = 0;
  private extras = new Set<Object3D>();
  private preTick = new Set<(t: number, dt: number) => void>();
  w = 1;
  h = 1;
  /** World units per CSS pixel on the z = 0 plane. */
  wpp = 0.01;
  /** Objects whose heat should bleed into the IR room as halos. */
  haloSources: { obj: Object3D; heat: number; radius: number }[] = [];

  constructor(canvas: HTMLCanvasElement, caps: Caps) {
    this.caps = caps;
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.localClippingEnabled = true;
    this.dprCap = caps.tier === 'high' ? 2 : caps.touch ? 1.5 : 1.25;
    this.camera.position.set(0, 0, CAM_Z);
    this.scene.environment = buildStudioEnv(this.renderer);
    // A crisp key and a cool rim on top of the image-based light, to model the wax and sauce.
    const fill = new HemisphereLight(0xfff6ea, 0x3a302a, 1.35);
    this.scene.add(fill);
    const key = new DirectionalLight(0xfff1e2, 1.9);
    key.position.set(-4, 5, 6);
    const rim = new DirectionalLight(0xdfe6ff, 1.2);
    rim.position.set(5, 3, -4);
    this.scene.add(key, rim);
    this.scene.add(this.backdrop.mesh);
    this.resize();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()));
  }

  async warm() {
    await ensureLabelFonts();
  }

  /** Lazily builds a bottle the first time any page needs it. */
  bottle(slug: string): Bottle {
    let b = this.bottles.get(slug);
    if (!b) {
      const s = sauces.find((x) => x.slug === slug) as Sauce;
      b = new Bottle(s, this.renderer, this.caps.tier);
      b.root.visible = false;
      this.scene.add(b.root);
      this.bottles.set(slug, b);
    }
    return b;
  }

  /** Compile every bottle program up front so first appearances never hitch. */
  async precompile() {
    const hidden = [...this.bottles.values()].filter((b) => !b.root.visible);
    hidden.forEach((b) => (b.root.visible = true));
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } finally {
      hidden.forEach((b) => (b.root.visible = false));
    }
  }

  allBottles() {
    return sauces.map((s) => this.bottle(s.slug));
  }

  existingBottles() {
    return [...this.bottles.values()];
  }

  add(o: Object3D) {
    this.extras.add(o);
    this.scene.add(o);
  }

  remove(o: Object3D) {
    this.extras.delete(o);
    this.scene.remove(o);
  }

  attach(rig: Rig) {
    this.rigs.add(rig);
    this.start();
  }

  attachLate(rig: Rig) {
    this.late.add(rig);
    this.start();
  }

  detach(rig: Rig) {
    this.rigs.delete(rig);
    rig.dispose?.();
  }

  onTick(fn: (t: number, dt: number) => void) {
    this.preTick.add(fn);
    return () => this.preTick.delete(fn);
  }

  resize() {
    this.w = innerWidth;
    this.h = innerHeight;
    this.dpr = Math.min(devicePixelRatio || 1, this.dprCap);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.wpp = (2 * CAM_Z * Math.tan(((FOV / 2) * Math.PI) / 180)) / this.h;
    this.backdrop.uniforms.uRes.value.set(this.w * this.dpr, this.h * this.dpr);
  }

  get pixelRatio() {
    return this.dpr;
  }

  /** CSS pixel (viewport) to world position on the plane z. */
  screenToWorld(x: number, y: number, z = 0, out = new Vector3()) {
    const k = (CAM_Z - z) / CAM_Z;
    return out.set((x - this.w / 2) * this.wpp * k, -(y - this.h / 2) * this.wpp * k, z);
  }

  /** World position to CSS pixel. */
  worldToScreen(v: Vector3, out = { x: 0, y: 0 }) {
    const p = v.clone().project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * this.w;
    out.y = (-p.y * 0.5 + 0.5) * this.h;
    return out;
  }

  /** Lens in CSS px → GL uniform in device px (origin bottom left). */
  setLens(x: number, y: number, r: number, feather = 2) {
    const d = this.dpr;
    thermalUniforms.uLens.value.set(x * d, (this.h - y) * d, r * d, feather * d);
  }

  start() {
    if (this.running || document.hidden) return;
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private tmp = new Vector3();

  private frame() {
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    const t = this.clock.getElapsed();
    thermalUniforms.uTime.value = t;
    this.preTick.forEach((fn) => fn(t, dt));
    this.rigs.forEach((r) => r.update(t, dt));
    this.late.forEach((r) => r.update(t, dt));
    if (!this.shouldRender()) {
      if (!this.idle) {
        this.renderer.clear();
        this.idle = true;
      }
      this.frameTimes.length = 0;
      return;
    }
    this.idle = false;
    this.updateHalos();
    this.renderer.render(this.scene, this.camera);
    this.post.forEach((fn) => fn(this.renderer));
    this.watchQuality(dt, t);
  }

  private updateHalos() {
    const H = this.backdrop.halos;
    let i = 0;
    for (const src of this.haloSources) {
      if (i >= MAX_HALOS) break;
      let vis = true;
      for (let o: Object3D | null = src.obj; o; o = o.parent) if (!o.visible) vis = false;
      if (!vis) continue;
      src.obj.getWorldPosition(this.tmp);
      const s = this.worldToScreen(this.tmp);
      const scale = src.obj.getWorldScale(new Vector3()).y;
      const rpx = (src.radius * scale) / this.wpp;
      H[i++].set(s.x * this.dpr, (this.h - s.y) * this.dpr, rpx * this.dpr, src.heat);
    }
    for (; i < MAX_HALOS; i++) H[i].set(0, 0, 0, 0);
  }

  /** Adaptive resolution: if we sustain < ~45 fps, step the pixel ratio down. */
  private watchQuality(dt: number, t: number) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    if (t - this.lastQualityCheck < 2.5 || this.frameTimes.length < 60) return;
    this.lastQualityCheck = t;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    if (avg > 1 / 45 && this.dprCap > 0.75) {
      this.dprCap = Math.max(0.75, this.dprCap - 0.25);
      this.resize();
      this.frameTimes.length = 0;
    }
  }
}
