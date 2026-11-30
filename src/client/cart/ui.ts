import { gsap } from 'gsap';
import { cart, type Line } from './store';
import { bySlug, money, options, type OptionId } from '../../data/products';
import type { Scroll } from '../scroll';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function optLabel(l: Line) {
  const p = bySlug(l.slug)!;
  if (p.kind === 'bundle') return '5 bottles';
  return options.find((o) => o.id === l.opt)!.label;
}

/** Line items, shared by the drawer and the cart page. */
export function linesHTML(lines: Line[]) {
  return lines
    .map((l) => {
      const p = bySlug(l.slug)!;
      const name = esc(p.name);
      const reading = p.kind === 'sauce' ? `${p.reading}°` : '18° to 99°';
      return `
      <div class="line" data-line="${esc(l.id)}">
        <a class="line__thumb" href="/shop/${p.slug}/" tabindex="-1" aria-hidden="true"><img src="/stills/${p.slug}.webp" alt="" width="144" height="184" loading="lazy" decoding="async"></a>
        <div>
          <a class="line__name" href="/shop/${p.slug}/">${name}</a>
          <p class="line__meta mono">${reading} / ${esc(optLabel(l))}</p>
          <div class="stepper" role="group" aria-label="Quantity of ${name}">
            <button type="button" data-dec aria-label="One fewer ${name}">&minus;</button>
            <output aria-live="polite">${l.qty}</output>
            <button type="button" data-inc aria-label="One more ${name}">+</button>
          </div>
        </div>
        <div class="line__price">
          <span class="num">${money(cart.lineTotal(l))}</span><br>
          <button type="button" class="link link--plain line__remove" data-remove>Remove<span class="sr-only"> ${name}</span></button>
        </div>
      </div>`;
    })
    .join('');
}

export const emptyHTML = `
  <div class="empty">
    <p class="mono">Reading 0°</p>
    <p class="display">Nothing on the scale yet.</p>
    <a class="btn" href="/shop/">Shop the spectrum <span class="arrow" aria-hidden="true">→</span></a>
  </div>`;

/** Delegated quantity / remove controls for any container of `.line`s. */
export function bindLineControls(root: HTMLElement) {
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const lineEl = t.closest('[data-line]') as HTMLElement | null;
    if (!lineEl) return;
    const id = lineEl.dataset.line!;
    const line = cart.lines.find((l) => l.id === id);
    if (!line) return;
    if (t.closest('[data-inc]')) cart.setQty(id, line.qty + 1);
    else if (t.closest('[data-dec]')) cart.setQty(id, line.qty - 1);
    else if (t.closest('[data-remove]')) cart.remove(id);
    else return;
    // keep keyboard focus somewhere sensible after the list re-renders
    requestAnimationFrame(() => {
      const again = root.querySelector(`[data-line="${CSS.escape(id)}"] ${t.closest('[data-inc]') ? '[data-inc]' : '[data-dec]'}`) as HTMLElement | null;
      (again ?? (root.querySelector('[data-line] [data-inc]') as HTMLElement | null) ?? root.closest('[role="dialog"]') as HTMLElement | null)?.focus();
    });
  });
}

export class CartUI {
  private drawer = document.querySelector('[data-drawer]') as HTMLElement;
  private panel = this.drawer.querySelector('.drawer__panel') as HTMLElement;
  private body = this.drawer.querySelector('[data-cart-lines]') as HTMLElement;
  private foot = this.drawer.querySelector('[data-cart-foot]') as HTMLElement;
  private announcer = document.querySelector('[data-announcer]') as HTMLElement;
  private lastFocus: HTMLElement | null = null;
  isOpen = false;

  constructor(private scroll: Scroll) {
    cart.subscribe((_c, change) => this.render(change));
    this.render();
    bindLineControls(this.body);

    document.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const open = t.closest('[data-cart-open]');
      if (open && !(e as MouseEvent).metaKey && !(e as MouseEvent).ctrlKey) {
        e.preventDefault();
        this.open(open as HTMLElement);
        return;
      }
      if (t.closest('[data-drawer-close]')) this.close();
      const add = t.closest('[data-add]') as HTMLElement | null;
      if (add) this.onAdd(add, e);
    });
    this.drawer.addEventListener('keydown', (e) => this.trap(e));
    // links inside the drawer navigate; close first so the page underneath is visible
    this.drawer.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a[href]')) this.close(false);
    });
  }

  private render(change?: { slug: string; delta: number }) {
    const n = cart.count;
    document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
      el.textContent = String(n).padStart(2, '0');
      el.setAttribute('aria-label', `${n} item${n === 1 ? '' : 's'}`);
    });
    if (cart.lines.length) {
      this.body.innerHTML = linesHTML(cart.lines);
      this.foot.hidden = false;
    } else {
      this.body.innerHTML = emptyHTML;
      this.foot.hidden = true;
    }
    (this.drawer.querySelector('[data-cart-subtotal]') as HTMLElement).textContent = money(cart.subtotal);
    (this.drawer.querySelector('[data-cart-heat-label]') as HTMLElement).textContent = `${cart.heat}°`;
    (this.drawer.querySelector('[data-cart-heat]') as HTMLElement).style.setProperty('--heat', String(cart.heat / 99));
    document.dispatchEvent(new CustomEvent('cart:change', { detail: change }));
    if (change && change.delta > 0) {
      const link = document.querySelector('.cart-link') as HTMLElement;
      link.classList.remove('is-bumped');
      void link.offsetWidth;
      link.classList.add('is-bumped');
    }
  }

  private onAdd(btn: HTMLElement, e: Event) {
    e.preventDefault();
    const slug = btn.dataset.add!;
    const form = btn.closest('form');
    let opt: OptionId = (btn.dataset.opt as OptionId) || 'single';
    let qty = 1;
    if (form) {
      const checked = form.querySelector<HTMLInputElement>('input[name="opt"]:checked');
      if (checked) opt = checked.value as OptionId;
      const q = form.querySelector<HTMLInputElement>('[name="qty"]');
      if (q) qty = Math.max(1, Math.min(24, parseInt(q.value, 10) || 1));
    }
    cart.add(slug, opt, qty);
    const p = bySlug(slug)!;
    this.say(`${p.name} added to cart. ${cart.count} item${cart.count === 1 ? '' : 's'} in cart.`);
    btn.classList.add('is-added');
    clearTimeout((btn as any)._t);
    (btn as any)._t = setTimeout(() => btn.classList.remove('is-added'), 1800);
    this.fly(btn, p.kind === 'sauce' ? p.sauce : '#E0412B');
  }

  /** A drop of sauce arcs from the button into the cart. */
  private fly(from: HTMLElement, colour: string) {
    if (document.documentElement.classList.contains('reduced')) return;
    const to = document.querySelector('.cart-count') as HTMLElement;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const drop = document.createElement('div');
    drop.className = 'fly-drop';
    drop.style.setProperty('--c', colour);
    drop.innerHTML = '<svg viewBox="0 0 20 28" aria-hidden="true"><path d="M10 0C10 0 0 12.5 0 18a10 10 0 0 0 20 0C20 12.5 10 0 10 0Z"/></svg>';
    document.body.appendChild(drop);
    const x0 = a.left + a.width / 2;
    const y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2;
    const y1 = b.top + b.height / 2;
    gsap.set(drop, { x: x0, y: y0, xPercent: -50, yPercent: -50, scale: 0.4 });
    const tl = gsap.timeline({ onComplete: () => drop.remove() });
    tl.to(drop, { scale: 1.2, duration: 0.25, ease: 'back.out(3)' })
      .to(drop, { x: x1, duration: 0.75, ease: 'power2.inOut' }, 0.1)
      .to(drop, { y: Math.min(y0, y1) - 120, duration: 0.35, ease: 'power2.out' }, 0.1)
      .to(drop, { y: y1, duration: 0.4, ease: 'power2.in' }, 0.45)
      .to(drop, { scale: 0.2, opacity: 0, duration: 0.2 }, 0.75);
  }

  say(msg: string) {
    this.announcer.textContent = '';
    setTimeout(() => (this.announcer.textContent = msg), 30);
  }

  open(trigger?: HTMLElement) {
    if (this.isOpen) return;
    this.isOpen = true;
    this.lastFocus = trigger ?? (document.activeElement as HTMLElement);
    this.drawer.classList.add('is-open');
    this.drawer.setAttribute('aria-hidden', 'false');
    this.scroll.stop();
    document.documentElement.style.overflow = 'hidden';
    setTimeout(() => this.panel.focus(), 60);
  }

  close(restore = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.drawer.classList.remove('is-open');
    this.drawer.setAttribute('aria-hidden', 'true');
    this.scroll.start();
    document.documentElement.style.overflow = '';
    if (restore) this.lastFocus?.focus();
  }

  private trap(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...this.panel.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(
      (el) => el.offsetParent !== null,
    );
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === this.panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}
