/**
 * Device tiering. Decided once at boot, before any WebGL work.
 *
 *  - lite: no WebGL at all. Pre-rendered stills, CSS motion only.
 *  - low:  WebGL with standard materials, capped resolution, fewer extras.
 *  - high: physical materials, back-face glass, full-res labels, richer scenes.
 *
 * Overrides for testing: ?lite, ?tier=low, ?tier=high
 */
export type Tier = 'lite' | 'low' | 'high';

export interface Caps {
  tier: Tier;
  reducedMotion: boolean;
  touch: boolean;
  gpu: string;
  reason: string;
}

function gpuInfo(): { ok: boolean; renderer: string } {
  try {
    const c = document.createElement('canvas');
    // three.js r163+ is WebGL2 only, so WebGL1-only devices go to the lite tier.
    const gl = c.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return { ok: false, renderer: '' };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, renderer };
  } catch {
    return { ok: false, renderer: '' };
  }
}

export function detectCaps(): Caps {
  const q = new URLSearchParams(location.search);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(pointer: coarse)').matches;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mem = nav.deviceMemory ?? 8;
  const cores = nav.hardwareConcurrency ?? 8;
  const saveData = !!nav.connection?.saveData;
  const { ok, renderer } = gpuInfo();
  const r = renderer.toLowerCase();

  const forced = q.has('lite') ? 'lite' : (q.get('tier') as Tier | null);
  if (forced === 'lite' || forced === 'low' || forced === 'high')
    return { tier: forced, reducedMotion, touch, gpu: renderer, reason: 'forced' };

  if (!ok) return { tier: 'lite', reducedMotion, touch, gpu: renderer, reason: 'no webgl' };
  if (/swiftshader|llvmpipe|software|basic render/.test(r))
    return { tier: 'lite', reducedMotion, touch, gpu: renderer, reason: 'software renderer' };
  if (saveData) return { tier: 'lite', reducedMotion, touch, gpu: renderer, reason: 'save-data' };
  if (mem <= 2 || cores <= 2) return { tier: 'lite', reducedMotion, touch, gpu: renderer, reason: 'low memory/cores' };
  if (/mali-4|mali-t|adreno \(tm\) [345]\d\d|powervr sgx/.test(r))
    return { tier: 'lite', reducedMotion, touch, gpu: renderer, reason: 'legacy mobile gpu' };

  const weakIntegrated = /intel.*(hd|uhd) graphics( [0-9]{3})?\b|intel\(r\) hd/.test(r);
  if (touch || mem <= 4 || cores <= 4 || weakIntegrated)
    return { tier: 'low', reducedMotion, touch, gpu: renderer, reason: 'mobile or integrated gpu' };
  return { tier: 'high', reducedMotion, touch, gpu: renderer, reason: 'capable' };
}
