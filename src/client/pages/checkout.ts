import { reveals } from '../ui/reveal';
import { cart } from '../cart/store';
import { optLabel } from '../cart/ui';
import { bySlug, money } from '../../data/products';
import type { PageMount } from './types';

/**
 * Demo checkout. Three steps, no inputs that could hold personal data, no network calls.
 * Placing the order generates a local reference, empties the cart and says plainly that
 * nothing was charged.
 */
export const mountCheckout: PageMount = (ctx) => {
  const { main, caps } = ctx;
  const cleanups: (() => void)[] = [reveals(main, caps.reducedMotion)];
  const $ = (s: string) => main.querySelector(s) as HTMLElement;
  const panels = [...main.querySelectorAll<HTMLElement>('[data-co-step]')];
  const labels = [...main.querySelectorAll<HTMLElement>('[data-co-step-label]')];
  const lines = $('[data-co-lines]');
  let placed = false;

  const renderLines = () => {
    lines.innerHTML = cart.lines
      .map((l) => {
        const p = bySlug(l.slug)!;
        const reading = p.kind === 'sauce' ? `${p.reading}°` : '18° to 99°';
        return `<div class="line"><div class="line__thumb"><img src="/stills/${p.slug}.webp" alt="" width="144" height="184"></div><div><p class="line__name">${p.name}</p><p class="line__meta mono">${reading} / ${optLabel(l)} / Qty ${l.qty}</p></div><div class="line__price"><span class="num">${money(cart.lineTotal(l))}</span></div></div>`;
      })
      .join('');
    $('[data-co-count]').textContent = String(cart.count);
    $('[data-co-total]').textContent = money(cart.subtotal);
    const empty = !cart.lines.length && !placed;
    $('[data-co-empty]').hidden = !empty;
    if (empty) panels.forEach((p) => (p.hidden = true));
    $('.co-steps').hidden = empty;
    $('[data-co-sum]').hidden = empty;
  };

  const show = (step: string) => {
    panels.forEach((p) => (p.hidden = p.dataset.coStep !== step));
    const n = step === 'done' ? 4 : Number(step);
    labels.forEach((l) => {
      const i = Number(l.dataset.coStepLabel);
      l.classList.toggle('is-on', i === n);
      l.classList.toggle('is-done', i < n);
      if (i === n) l.setAttribute('aria-current', 'step');
      else l.removeAttribute('aria-current');
    });
    const panel = panels.find((p) => p.dataset.coStep === step)!;
    const h = panel.querySelector('h2') as HTMLElement;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    ctx.scroll.to(Math.max(0, panel.getBoundingClientRect().top + scrollY - 160));
  };

  main.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const next = t.closest('[data-co-next]') as HTMLElement | null;
    if (next) show(next.dataset.coNext!);
    if (t.closest('[data-co-place]')) {
      placed = true;
      const ref = `IB-DEMO-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      $('[data-co-ref]').textContent = `Demo order ${ref}`;
      cart.clear();
      show('done');
      ctx.cartUI.say(`Demo order ${ref} placed. Nothing was charged.`);
    }
  });
  main.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'ship') $('[data-co-ship]').textContent = `${t.closest('label')!.querySelector('.opt__box > span')!.childNodes[0].textContent!.trim()} (demo)`;
  });

  cleanups.push(cart.subscribe(renderLines));
  renderLines();
  return () => cleanups.forEach((f) => f());
};
