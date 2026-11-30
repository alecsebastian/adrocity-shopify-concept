/**
 * Keeps an effect only while the page stays smooth. Feed it the frame time of every frame the
 * effect is on screen; after a short window, if frames are consistently slow it trips, and the
 * effect falls back for the rest of the visit. It never re-enables (no flicker between modes).
 */
export class FxGuard {
  private samples: number[] = [];
  tripped = false;
  constructor(
    readonly name: string,
    /** mean frame time that trips it (s) */
    private limitMean = 1 / 40,
    /** 90th percentile frame time that trips it (s) */
    private limitP90 = 1 / 26,
    private window = 48,
  ) {}

  sample(dt: number) {
    if (this.tripped) return;
    // ignore stalls that are not rendering (tab switches, route loads)
    if (dt > 0.25) return;
    this.samples.push(dt);
    if (this.samples.length < this.window) return;
    const s = [...this.samples].sort((a, b) => a - b);
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const p90 = s[Math.floor(s.length * 0.9)];
    if (mean > this.limitMean || p90 > this.limitP90) {
      this.tripped = true;
      console.info(`[fx] ${this.name}: dropped to fallback (mean ${(mean * 1000).toFixed(1)} ms, p90 ${(p90 * 1000).toFixed(1)} ms)`);
    }
    this.samples.length = 0;
  }
}
