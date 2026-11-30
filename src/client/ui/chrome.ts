import { gsap } from 'gsap';
import { thermalUniforms } from '../gl/thermal';
import type { Scroll } from '../scroll';

/**
 * Site chrome: tone switching per section, header state, mobile menu, the global
 * infrared toggle and the warm-up effect on the footer wordmark.
 */
export class Chrome {
  private header = document.querySelector('[data-header]') as HTMLElement;
  private menu = document.querySelector('[data-menu]') as HTMLElement;
  private menuBtn = document.querySelector('[data-menu-toggle]') as HTMLButtonElement;
  private irBtn = document.querySelector('[data-ir-toggle]') as HTMLButtonElement;
  private sections: HTMLElement[] = [];
  private forcedTone: string | null = null;
  ir = false;

  constructor(private scroll: Scroll) {
    scroll.on(() => this.onScroll());
    addEventListener('resize', () => this.onScroll());
    this.menuBtn.addEventListener('click', () => this.toggleMenu());
    this.menu.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) this.toggleMenu(false);
    });
    this.menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.toggleMenu(false, true);
    });
    this.irBtn.addEventListener('click', () => this.setIR(!this.ir));
    try {
      if (sessionStorage.getItem('ib-ir') === '1') this.setIR(true, true);
    } catch {}
    const mark = document.querySelector('[data-footer-mark]') as HTMLElement | null;
    mark?.addEventListener('pointermove', (e) => {
      const r = mark.getBoundingClientRect();
      mark.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      mark.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    });
  }

  /** Re-read tone sections after a route change. */
  refresh(main: HTMLElement) {
    this.sections = [...document.querySelectorAll<HTMLElement>('[data-tone-section]')];
    this.forcedTone = null;
    const base = main.dataset.tone || 'light';
    document.documentElement.dataset.tone = base;
    this.onScroll();
  }

  forceTone(t: string | null) {
    this.forcedTone = t;
    this.onScroll();
  }

  private onScroll() {
    const y = this.scroll.y;
    this.header.classList.toggle('is-scrolled', y > 40);
    let tone = (document.querySelector('main') as HTMLElement)?.dataset.tone || 'light';
    const probe = innerHeight * 0.5;
    for (const s of this.sections) {
      const r = s.getBoundingClientRect();
      if (r.top <= probe && r.bottom > probe) {
        tone = s.dataset.toneSection!;
        break;
      }
    }
    if (this.forcedTone) tone = this.forcedTone;
    if (document.documentElement.dataset.tone !== tone) {
      document.documentElement.dataset.tone = tone;
      const meta = document.querySelector('meta[name="theme-color"]');
      meta?.setAttribute('content', tone === 'dark' ? '#0B0713' : '#EEE7DC');
    }
  }

  toggleMenu(force?: boolean, restoreFocus = false) {
    const open = force ?? this.menuBtn.getAttribute('aria-expanded') !== 'true';
    this.menuBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      this.menu.hidden = false;
      requestAnimationFrame(() => this.menu.classList.add('is-open'));
      this.header.style.color = 'var(--bone)';
      this.header.classList.add('is-menu');
      this.scroll.stop();
      setTimeout(() => (this.menu.querySelector('a') as HTMLElement)?.focus(), 200);
    } else {
      this.menu.classList.remove('is-open');
      this.header.style.color = '';
      this.header.classList.remove('is-menu');
      this.scroll.start();
      setTimeout(() => {
        if (!this.menu.classList.contains('is-open')) this.menu.hidden = true;
      }, 700);
      if (restoreFocus) this.menuBtn.focus();
    }
  }

  /** Global infrared: the bottles are seen through the camera everywhere. */
  setIR(on: boolean, instant = false) {
    this.ir = on;
    this.irBtn.setAttribute('aria-pressed', String(on));
    document.documentElement.classList.toggle('ir', on);
    try {
      sessionStorage.setItem('ib-ir', on ? '1' : '0');
    } catch {}
    gsap.to(thermalUniforms.uIrObjects, { value: on ? 1 : 0, duration: instant ? 0 : 0.7, ease: 'power2.inOut' });
  }
}
