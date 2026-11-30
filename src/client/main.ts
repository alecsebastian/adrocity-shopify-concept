import { gsap } from 'gsap';
import { detectCaps } from './tier';
import { Scroll } from './scroll';
import { Router } from './router';
import { CartUI } from './cart/ui';
import { Chrome } from './ui/chrome';
import type { Ctx, PageMount } from './pages/types';
import { mountHome } from './pages/home';
import { mountShop } from './pages/shop';
import { mountProduct } from './pages/product';
import { mountCart } from './pages/cart';
import { mountCheckout } from './pages/checkout';
import { mountAbout } from './pages/about';
import { mountNotFound } from './pages/notfound';
import type { Stage } from './gl/stage';
import type { Director } from './gl/director';
import type { Lens } from './lens';

const pages: Record<string, PageMount> = {
  home: mountHome,
  shop: mountShop,
  product: mountProduct,
  cart: mountCart,
  checkout: mountCheckout,
  about: mountAbout,
  notfound: mountNotFound,
};

async function boot() {
  const root = document.documentElement;
  const caps = detectCaps();
  root.dataset.tier = caps.tier;
  if (caps.reducedMotion) root.classList.add('reduced');
  (window as any).__ironbow = { caps };

  const loader = document.querySelector('[data-loader]') as HTMLElement;
  const bar = document.querySelector('[data-loader-bar]') as HTMLElement;
  const setP = (p: number) => bar?.style.setProperty('--p', String(p));
  setP(0.15);

  const scroll = new Scroll(!caps.reducedMotion && !caps.touch && caps.tier !== 'lite');
  const chrome = new Chrome(scroll);
  (window as any).__ironbow.scroll = scroll;
  const cartUI = new CartUI(scroll);

  let stage: Stage | null = null;
  let director: Director | null = null;
  let lens: Lens | null = null;

  if (caps.tier !== 'lite') {
    try {
      // WebGL is code-split so the lite tier never downloads three.js
      const [{ Stage }, { Director }, { Lens }] = await Promise.all([
        import('./gl/stage'),
        import('./gl/director'),
        import('./lens'),
      ]);
      setP(0.45);
      const canvas = document.getElementById('gl') as HTMLCanvasElement;
      stage = new Stage(canvas, caps);
      // exposed for the overlap audit (scripts/overlap-audit.mjs) and the review tools
      (window as any).__ironbow.stage = stage;
      await stage.warm();
      setP(0.7);
      director = new Director(stage);
      stage.attachLate(director);
      lens = new Lens(stage, director, document.querySelector('[data-lens-hud]') as HTMLElement);
      const d = director;
      const l = lens;
      const awake = stage.awake;
      stage.shouldRender = () => d.busy || l.radius > 1 || (l.override?.r ?? 0) > 1 || [...awake].some((f) => f());
      // build bottles in idle time so first interactions never wait on label painting
      const page = (document.querySelector('main') as HTMLElement).dataset.page;
      const slug = (document.querySelector('main') as HTMLElement).dataset.slug;
      if (page === 'home') d.actor('red-shift');
      if (slug) d.actor(slug.startsWith('full') ? 'cold-open' : slug);
      const { sauces } = await import('../data/products');
      const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 60));
      sauces.forEach((s, i) =>
        idle(
          () => {
            d.actor(s.slug);
            if (i === sauces.length - 1) idle(() => stage?.precompile().catch(() => {}), { timeout: 800 });
          },
          { timeout: 400 + i * 200 },
        ),
      );
    } catch (err) {
      console.warn('[ironbow] WebGL unavailable, using the lite tier', err);
      root.dataset.tier = 'lite';
      stage = null;
      director = null;
      lens = null;
    }
  }
  setP(1);

  let unmount: (() => void) | void;
  const mount = (main: HTMLElement, first: boolean) => {
    const ctx: Ctx = { main, caps, scroll, stage, director, lens, chrome, cartUI, first };
    chrome.refresh(main);
    unmount = (pages[main.dataset.page || ''] ?? (() => {}))(ctx);
  };

  const main = document.querySelector('main') as HTMLElement;
  mount(main, true);

  // reveal the page
  if (loader && !root.classList.contains('no-loader')) {
    await new Promise((r) => setTimeout(r, 250));
  }
  loader?.classList.add('is-done');
  (window as any).__ironbow.ready = true;

  new Router({
    leave: async () => {
      cartUI.close(false);
      director?.beginTravel(1.2);
      const m = document.querySelector('main') as HTMLElement;
      if (!caps.reducedMotion) await gsap.to(m, { opacity: 0, y: -16, duration: 0.32, ease: 'power2.in' });
      else m.style.opacity = '0';
      unmount?.();
    },
    enter: (m) => {
      scroll.to(0, true);
      scrollTo(0, 0);
      gsap.set(m, { opacity: 0, y: 18 });
      mount(m, false);
      scroll.resize();
      gsap.to(m, { opacity: 1, y: 0, duration: caps.reducedMotion ? 0.15 : 0.7, ease: 'expo.out', clearProps: 'transform' });
    },
  });
}

boot();
