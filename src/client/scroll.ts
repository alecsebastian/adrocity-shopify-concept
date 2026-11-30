import Lenis from 'lenis';

/**
 * Smooth scrolling (Lenis) for capable devices; native scrolling for reduced motion,
 * touch devices (their own momentum is better) and the lite tier.
 */
export class Scroll {
  lenis: Lenis | null = null;
  private subs = new Set<(y: number) => void>();

  constructor(smooth: boolean) {
    if (smooth) {
      this.lenis = new Lenis({ autoRaf: true, lerp: 0.11, wheelMultiplier: 0.95, anchors: { offset: -60 } });
      this.lenis.on('scroll', () => this.emit());
    } else {
      addEventListener('scroll', () => this.emit(), { passive: true });
    }
  }

  get y() {
    return this.lenis ? this.lenis.scroll : scrollY;
  }

  on(fn: (y: number) => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  private emit() {
    const y = this.y;
    this.subs.forEach((f) => f(y));
  }

  to(target: number | HTMLElement | string, immediate = false) {
    if (this.lenis) this.lenis.scrollTo(target as any, { immediate, offset: typeof target === 'number' ? 0 : -60, force: true });
    else if (typeof target === 'number') scrollTo({ top: target, behavior: immediate ? 'instant' : 'smooth' } as any);
    else {
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      el?.scrollIntoView({ behavior: immediate ? ('instant' as ScrollBehavior) : 'smooth' });
    }
  }

  stop() {
    this.lenis?.stop();
  }

  start() {
    this.lenis?.start();
  }

  resize() {
    this.lenis?.resize();
  }
}
