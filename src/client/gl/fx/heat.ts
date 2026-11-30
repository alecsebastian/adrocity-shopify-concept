import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  FramebufferTexture,
  Mesh,
  NoBlending,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  ZeroFactor,
  type WebGLRenderer,
} from 'three';
import type { Stage } from '../stage';

/**
 * Heat response, tied to the reading on screen:
 *   18°  nothing
 *   63°  a subtle haze rising off the bottle
 *   99°  a stronger haze and a few embers
 *
 * Haze: after the scene is drawn, the region above the bottle is copied out of the finished frame
 * and drawn back with a rising, turbulent displacement and a faint warm lift. Because it copies the
 * final pixels, the image is identical whenever the haze is zero, and the cost is proportional to
 * the region, not the screen.
 *
 * Embers: a few additive points rising from the cap, buoyant and turbulent, cooling as they go.
 * They add light without alpha, so over the page they read as glow, not as stickers.
 */

/** How strong the haze is for a reading (°): none at 18, subtle at 63, full at 99. */
export const hazeFor = (deg: number) => {
  if (deg <= 18) return 0;
  if (deg <= 63) return 0.45 * Math.pow((deg - 18) / 45, 1.6);
  return 0.45 + 0.55 * Math.min(1, (deg - 63) / 36);
};
/** Embers only near the top of the scale: a few at 99, none below ~85. */
export const embersFor = (deg: number) => {
  const t = Math.min(1, Math.max(0, (deg - 85) / 14));
  return t * t * (3 - 2 * t);
};

/** A screen box (CSS px). */
export interface HeatSource {
  /** the bottle's centre line */
  cx: number;
  /** top of the wax cap */
  top: number;
  /** the bottle's width */
  w: number;
  /** the bottle's height */
  h: number;
  /** the haze rises no higher than this (keeps it inside the stage, off the copy) */
  ceiling: number;
  /** and stays between these (the stage's sides) */
  left: number;
  right: number;
}

const HAZE_VERT = /* glsl */ `
uniform vec4 uRect; // NDC x, y, w, h
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(uRect.xy + uv * uRect.zw, 0.0, 1.0);
}
`;

const HAZE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexScale;   // region size / texture size
uniform float uAmt;
uniform float uTime;
uniform float uMotion;    // 0 when reduced motion: no shimmer
uniform vec2 uAspect;     // region w/h in px, for round noise
uniform float uBase;      // where the bottle's shoulder is in the region (uv y), haze starts above
uniform vec2 uOff;        // where the region starts inside the copied block

float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 uv = vUv;
  vec2 p = uv * uAspect / uAspect.y;
  float t = uTime * uMotion;
  // a column of hot air: widest at the bottle, narrowing and fading as it rises
  float x = (uv.x - 0.5) * 2.0;
  float rise = clamp((uv.y - uBase) / (1.0 - uBase), 0.0, 1.0);
  // every factor reaches exactly zero at the region's edges, so the region never shows
  float col = exp(-x * x * mix(2.0, 4.5, rise)) * (1.0 - smoothstep(0.6, 1.0, abs(x)));
  col *= smoothstep(0.0, 0.14, uv.y) * (1.0 - smoothstep(0.7, 1.0, uv.y));
  col *= smoothstep(-0.2, 0.05, uv.y - uBase);
  // rising turbulence
  vec2 q = p * vec2(7.0, 4.0) - vec2(0.0, t * 1.6);
  float a = n2(q) + 0.5 * n2(q * 2.1 + 7.3) - 0.75;
  float b = n2(q + vec2(4.1, 1.7)) + 0.5 * n2(q * 2.3 + 2.9) - 0.75;
  vec2 d = vec2(a, b * 0.6) * col * uAmt * 0.016;
#ifdef REFRACT
  vec4 c = texture2D(uTex, uOff + clamp(uv + d, 0.0, 1.0) * uTexScale);
#else
  // light only: added onto the frame (no copy of it, no refraction)
  vec4 c = vec4(0.0);
#endif
  // warm air made visible: soft plumes rising off the cap, drawn up and torn by the turbulence
  vec2 wq = p * vec2(2.6, 1.4) - vec2(0.0, t * 0.45) + vec2(a, b) * 0.6;
  float plume = smoothstep(0.38, 0.85, n2(wq) * 0.7 + n2(wq * 2.3 + 4.0) * 0.3);
  float k = plume * col * uAmt * 0.26;
  // premultiplied output: light added with its alpha stays a valid colour
  c.rgb += vec3(1.0, 0.55, 0.22) * k;
  c.a = min(1.0, c.a + k);
  gl_FragColor = c;
}
`;

const EMBER_VERT = /* glsl */ `
attribute float aLife;   // 0..1 (1 = just born)
attribute float aSize;
uniform float uDpr;
varying float vLife;
void main() {
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uDpr * (0.6 + 0.4 * aLife);
}
`;

const EMBER_FRAG = /* glsl */ `
precision highp float;
varying float vLife;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  float core = exp(-r * r * 26.0) * 1.7;
  float halo = exp(-r * r * 5.0) * 0.6;
  // white-hot when born, cooling to orange and red
  vec3 hot = mix(vec3(0.95, 0.25, 0.08), vec3(1.0, 0.85, 0.5), vLife);
  float fade = smoothstep(0.0, 0.25, vLife) * (1.0 - smoothstep(0.92, 1.0, vLife));
  gl_FragColor = vec4(hot * (core + halo) * fade, 0.0);
}
`;

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  seed: number;
  alive: boolean;
}

const MAX_EMBERS = 12;

export class Heat {
  readonly embers: Points;
  private egeo: BufferGeometry;
  private emat: ShaderMaterial;
  private pool: Ember[] = [];
  private hazeScene = new Scene();
  private hazeCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private hazeMat: ShaderMaterial;
  /** the haze quad; in light-only mode it lives in the main scene (no extra render pass) */
  readonly hazeMesh: Mesh;
  /** high tier: the haze bends the finished frame (needs a copy of it). Others: warm light only. */
  readonly refract: boolean;
  private tex: FramebufferTexture | null = null;
  private texW = 0;
  private texH = 0;
  private src: HeatSource | null = null;
  private amt = 0;
  private emberAmt = 0;
  private spawnAcc = 0;
  private tmp = new Vector3();
  private pos = new Vector2();
  /** set false by the frame-time guard: then only the embers run (no frame copy) */
  hazeEnabled = true;
  embersEnabled = true;
  reduced: boolean;

  constructor(private stage: Stage) {
    this.reduced = stage.caps.reducedMotion;
    for (let i = 0; i < MAX_EMBERS; i++) this.pool.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, seed: Math.random() * 100, alive: false });
    this.egeo = new BufferGeometry();
    this.egeo.setAttribute('position', new BufferAttribute(new Float32Array(MAX_EMBERS * 3), 3));
    this.egeo.setAttribute('aLife', new BufferAttribute(new Float32Array(MAX_EMBERS), 1));
    this.egeo.setAttribute('aSize', new BufferAttribute(new Float32Array(MAX_EMBERS), 1));
    this.emat = new ShaderMaterial({
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
      uniforms: { uDpr: { value: 1 } },
    });
    this.embers = new Points(this.egeo, this.emat);
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 900;
    this.embers.visible = false;
    this.embers.userData.fx = 'embers';

    this.refract = stage.caps.tier === 'high';
    this.hazeMat = new ShaderMaterial({
      defines: this.refract ? { REFRACT: 1 } : {},
      vertexShader: HAZE_VERT,
      fragmentShader: HAZE_FRAG,
      depthTest: false,
      depthWrite: false,
      // refract: replaces the region with its bent copy. Light only: premultiplied add.
      ...(this.refract
        ? { blending: NoBlending }
        : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor }),
      toneMapped: false,
      uniforms: {
        uRect: { value: [0, 0, 1, 1] },
        uTex: { value: null },
        uTexScale: { value: new Vector2(1, 1) },
        uAmt: { value: 0 },
        uTime: { value: 0 },
        uMotion: { value: this.reduced ? 0 : 1 },
        uAspect: { value: new Vector2(1, 1) },
        uBase: { value: 0.3 },
        uOff: { value: new Vector2(0, 0) },
      },
    });
    const q = new Mesh(new PlaneGeometry(1, 1), this.hazeMat);
    q.frustumCulled = false;
    q.renderOrder = 950;
    q.visible = false;
    q.userData.fx = 'haze';
    // the quad's uv runs 0..1; the vertex shader places it from uRect
    this.hazeMesh = q;
    if (this.refract) this.hazeScene.add(q);
  }

  /** Declare this frame's heat (call every frame while it applies; anything else turns it off). */
  set(src: HeatSource | null, deg: number, k = 1) {
    this.src = src;
    this.amt = src ? hazeFor(deg) * k : 0;
    this.emberAmt = src && !this.reduced ? embersFor(deg) * k : 0;
  }

  /** True while it draws anything (the stage keeps rendering for it). */
  get active() {
    return (this.src !== null && this.amt > 0.01) || this.embers.visible;
  }

  /** Simulate embers (before the scene renders). */
  update(t: number, dt: number) {
    const st = this.stage;
    const src = this.src;
    this.hazeMat.uniforms.uTime.value = t;
    this.placeLight();
    // nothing to simulate: no source and no ember still alive
    if (!src && !this.embers.visible) return;
    const want = this.embersEnabled ? Math.round(this.emberAmt * 7) : 0;
    let alive = 0;
    for (const e of this.pool) if (e.alive) alive++;
    // a few at a time, born from the cap and the top of the neck
    if (src && want > 0) {
      this.spawnAcc += dt * want * 0.75;
      while (this.spawnAcc >= 1 && alive < want) {
        this.spawnAcc -= 1;
        const e = this.pool.find((x) => !x.alive);
        if (!e) break;
        e.alive = true;
        // born at the cap, rising at a pace that scales with the bottle on screen
        const sc = src.h / 600;
        // born along the neck and cap, drifting out and up
        const side = Math.random() < 0.5 ? -1 : 1;
        e.x = src.cx + side * src.w * (0.12 + Math.random() * 0.3);
        e.y = src.top + src.h * (0.02 + Math.random() * 0.3);
        e.vx = side * (6 + Math.random() * 18) * sc;
        e.vy = -(40 + Math.random() * 50) * sc;
        e.max = 1.8 + Math.random() * 1.6;
        e.life = e.max;
        e.size = 9 + Math.random() * 8;
        alive++;
      }
      if (this.spawnAcc > 1) this.spawnAcc = 1;
    }
    const P = this.egeo.getAttribute('position') as BufferAttribute;
    const L = this.egeo.getAttribute('aLife') as BufferAttribute;
    const S = this.egeo.getAttribute('aSize') as BufferAttribute;
    let any = false;
    this.pool.forEach((e, i) => {
      if (e.alive) {
        e.life -= dt;
        // buoyant, turbulent, slowing as it cools
        e.vx += Math.sin(t * 2.1 + e.seed) * 30 * dt * (src ? src.h / 600 : 1);
        e.vy *= Math.exp(-0.25 * dt);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.life <= 0 || (src && (e.y < src.ceiling || e.x < src.left + 6 || e.x > src.right - 6))) e.alive = false;
      }
      if (e.alive) {
        any = true;
        st.screenToWorld(e.x, e.y, 0.6, this.tmp);
        P.setXYZ(i, this.tmp.x, this.tmp.y, this.tmp.z);
        L.setX(i, e.life / e.max);
        S.setX(i, e.size);
      } else {
        L.setX(i, 0);
        S.setX(i, 0);
      }
    });
    P.needsUpdate = L.needsUpdate = S.needsUpdate = true;
    this.emat.uniforms.uDpr.value = st.pixelRatio;
    this.embers.visible = any;
  }

  /** After the scene is drawn: copy the region above the bottle and draw it back with the haze. */
  /** Light-only mode: place the haze quad for this frame (call before the scene renders). */
  private placeLight() {
    this.hazeMesh.visible = false;
    if (this.refract) return;
    const R = this.region();
    if (!R) return;
    this.setUniforms(R, R.x0, R.y0);
    this.hazeMesh.visible = true;
  }

  private region() {
    const src = this.src;
    if (!src || !this.hazeEnabled || this.amt < 0.01) return null;
    const st = this.stage;
    const dpr = st.pixelRatio;
    // the region: from below the shoulder up to the ceiling, about three bottle widths wide
    const w = Math.min(st.w, src.w * 3.2);
    // from the shoulder up past the cap (as far as the ceiling allows)
    const top = Math.max(src.ceiling, src.top - src.h * 0.45);
    const bottom = Math.min(st.h, src.top + src.h * 0.6);
    const left = Math.max(0, src.left, src.cx - w / 2);
    const right = Math.min(st.w, src.right, src.cx + w / 2);
    if (bottom - top < 8 || right - left < 8) return;
    // drawing-buffer pixels, origin bottom left
    const bw = Math.floor(st.w * dpr);
    const bh = Math.floor(st.h * dpr);
    const x0 = Math.max(0, Math.floor(left * dpr));
    const y0 = Math.max(0, Math.floor((st.h - bottom) * dpr));
    const x1 = Math.min(bw, Math.ceil(right * dpr));
    const y1 = Math.min(bh, Math.ceil((st.h - top) * dpr));
    const rw = x1 - x0;
    const rh = y1 - y0;
    if (rw < 8 || rh < 8) return null;
    return { x0, y0, rw, rh, bw, bh, top, bottom, src };
  }

  private setUniforms(R: NonNullable<ReturnType<Heat['region']>>, cx0: number, cy0: number) {
    const { x0, y0, rw, rh, bw, bh, top, bottom, src } = R;
    const u = this.hazeMat.uniforms;
    if (!this.refract) {
      this.texW = rw;
      this.texH = rh;
    }
    u.uRect.value = [(x0 / bw) * 2 - 1, (y0 / bh) * 2 - 1, (rw / bw) * 2, (rh / bh) * 2];
    u.uTexScale.value.set(rw / this.texW, rh / this.texH);
    u.uAmt.value = this.amt;
    u.uAspect.value.set(rw, rh);
    // the warm air starts at the shoulder
    u.uBase.value = Math.min(0.9, Math.max(0, (bottom - (src.top + src.h * 0.45)) / (bottom - top)));
    // texture coordinates are offset when the copy block was clamped at the buffer edge
    u.uOff.value.set((x0 - cx0) / this.texW, (y0 - cy0) / this.texH);
  }

  /** Refract mode: copy the finished frame's region and draw it back bent (after the scene). */
  post(renderer: WebGLRenderer) {
    if (!this.refract) return;
    const R = this.region();
    if (!R) return;
    const { x0, y0, rw, rh, bw, bh } = R;
    const u = this.hazeMat.uniforms;
    let cx0 = x0;
    let cy0 = y0;
    {
      // texture sized up in 64 px steps so it is not reallocated every frame
      const tw = Math.ceil(rw / 64) * 64;
      const th = Math.ceil(rh / 64) * 64;
      if (!this.tex || tw > this.texW || th > this.texH) {
        this.tex?.dispose();
        this.texW = Math.max(tw, this.texW);
        this.texH = Math.max(th, this.texH);
        this.tex = new FramebufferTexture(this.texW, this.texH);
      }
      // copy a texture-sized block anchored at the region's corner (clamped to the buffer)
      cx0 = Math.min(x0, Math.max(0, bw - this.texW));
      cy0 = Math.min(y0, Math.max(0, bh - this.texH));
      this.pos.set(cx0, cy0);
      renderer.copyFramebufferToTexture(this.tex, this.pos);
      u.uTex.value = this.tex;
    }
    this.setUniforms(R, cx0, cy0);
    this.hazeMesh.visible = true;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.hazeScene, this.hazeCam);
    renderer.autoClear = auto;
  }

  dispose() {
    this.tex?.dispose();
    this.egeo.dispose();
    this.emat.dispose();
    this.hazeMat.dispose();
  }
}
