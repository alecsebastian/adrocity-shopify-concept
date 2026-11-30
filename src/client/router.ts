import { gsap } from 'gsap';

export interface RouteHooks {
  /** Called before the swap; resolve when the old page has finished leaving. */
  leave(next: URL): Promise<void>;
  /** Called after new markup is in place. */
  enter(main: HTMLElement, url: URL, isPop: boolean): void;
}

const cache = new Map<string, Promise<string>>();

function fetchPage(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url, { headers: { 'x-pjax': '1' } }).then((r) => {
      // 404 page is a real page too; render it in place
      if (!r.ok && r.status !== 404) throw new Error(String(r.status));
      return r.text();
    });
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

/**
 * Small PJAX router. Every route is a real static HTML file (SEO, no-JS, deep links),
 * but in-site navigation swaps only <main> so the WebGL canvas and its objects persist.
 * Falls back to a normal page load on any error.
 */
export class Router {
  private busy = false;
  private bar = document.querySelector('[data-route-bar]') as HTMLElement;
  private announcer = document.querySelector('[data-announcer]') as HTMLElement;
  current = new URL(location.href);

  constructor(private hooks: RouteHooks) {
    history.scrollRestoration = 'manual';
    history.replaceState({ y: 0 }, '');
    document.addEventListener('click', this.onClick);
    addEventListener('popstate', this.onPop);
    // warm the cache on intent
    const warm = (e: Event) => {
      const a = (e.target as HTMLElement)?.closest?.('a') as HTMLAnchorElement | null;
      if (a && this.eligible(a)) fetchPage(this.norm(a.href)).catch(() => {});
    };
    document.addEventListener('pointerenter', warm, { capture: true, passive: true });
    document.addEventListener('focusin', warm, { passive: true });
    document.addEventListener('touchstart', warm, { passive: true });
  }

  private norm(href: string) {
    const u = new URL(href, location.href);
    u.hash = '';
    return u.toString();
  }

  private eligible(a: HTMLAnchorElement) {
    if (!a.href || a.target || a.hasAttribute('download') || a.dataset.noPjax !== undefined) return false;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin) return false;
    if (/\.(xml|txt|pdf|png|jpe?g|webp|svg)$/i.test(u.pathname)) return false;
    return true;
  }

  private onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null;
    if (!a || !this.eligible(a)) return;
    const u = new URL(a.href, location.href);
    // same page, hash only: let the page handle it
    if (u.pathname === location.pathname && u.search === location.search) {
      if (u.hash) {
        e.preventDefault();
        history.pushState({ y: scrollY }, '', u.hash);
        document.dispatchEvent(new CustomEvent('route:hash', { detail: u.hash }));
      }
      return;
    }
    e.preventDefault();
    this.go(u.toString(), true);
  };

  private onPop = () => {
    const u = new URL(location.href);
    if (u.pathname === this.current.pathname && u.search === this.current.search) {
      if (u.hash) document.dispatchEvent(new CustomEvent('route:hash', { detail: u.hash }));
      return;
    }
    this.go(location.href, false, (history.state && history.state.y) || 0);
  };

  async go(href: string, push: boolean, restoreY = 0) {
    if (this.busy) return;
    this.busy = true;
    const url = new URL(href);
    gsap.killTweensOf(this.bar);
    gsap.fromTo(this.bar, { scaleX: 0, opacity: 1 }, { scaleX: 0.7, duration: 1.2, ease: 'power2.out' });
    try {
      if (push) history.replaceState({ y: scrollY }, '');
      const [html] = await Promise.all([fetchPage(this.norm(href)), this.hooks.leave(url)]);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const next = doc.querySelector('main');
      if (!next) throw new Error('no main');
      const main = document.querySelector('main') as HTMLElement;
      main.innerHTML = next.innerHTML;
      for (const attr of ['data-page', 'data-slug', 'data-title', 'data-description', 'data-tone']) {
        const v = next.getAttribute(attr);
        if (v === null) main.removeAttribute(attr);
        else main.setAttribute(attr, v);
      }
      document.body.dataset.page = next.dataset.page || '';
      document.title = doc.title;
      const setMeta = (sel: string, attr = 'content') => {
        const src = doc.querySelector(sel);
        const dst = document.querySelector(sel);
        if (src && dst) dst.setAttribute(attr, src.getAttribute(attr) || '');
      };
      setMeta('meta[name="description"]');
      setMeta('link[rel="canonical"]', 'href');
      setMeta('meta[property="og:title"]');
      setMeta('meta[property="og:description"]');
      setMeta('meta[property="og:url"]');
      setMeta('meta[name="theme-color"]');
      const robots = doc.querySelector('meta[name="robots"]');
      document.querySelector('meta[name="robots"]')?.remove();
      if (robots) document.head.appendChild(robots.cloneNode());
      if (push) history.pushState({ y: 0 }, '', url.pathname + url.search + url.hash);
      this.current = url;
      // nav state
      document.querySelectorAll<HTMLAnchorElement>('.nav a').forEach((a) => {
        const key = a.dataset.nav;
        const page = main.dataset.page;
        const on = key === page || (page === 'product' && key === 'shop');
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
      this.hooks.enter(main, url, !push);
      if (!push && restoreY) requestAnimationFrame(() => scrollTo(0, restoreY));
      // move focus for keyboard and screen reader users, without scrolling
      main.focus({ preventScroll: true });
      this.announcer.textContent = '';
      setTimeout(() => (this.announcer.textContent = document.title), 60);
      gsap.to(this.bar, { scaleX: 1, duration: 0.3, ease: 'power2.out' });
      gsap.to(this.bar, { opacity: 0, duration: 0.4, delay: 0.3 });
    } catch (err) {
      console.warn('[router] falling back to full load', err);
      location.href = href;
    } finally {
      this.busy = false;
    }
  }
}
