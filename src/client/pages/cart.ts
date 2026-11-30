import { reveals } from '../ui/reveal';
import { cart } from '../cart/store';
import { linesHTML, emptyHTML, bindLineControls } from '../cart/ui';
import { bySlug, money } from '../../data/products';
import type { PageMount } from './types';

export const mountCart: PageMount = (ctx) => {
  const { main, caps } = ctx;
  const cleanups: (() => void)[] = [reveals(main, caps.reducedMotion)];
  const list = main.querySelector('[data-page-lines]') as HTMLElement;
  const summary = main.querySelector('[data-summary]') as HTMLElement;
  const $ = (s: string) => main.querySelector(s) as HTMLElement;

  const render = () => {
    if (!cart.lines.length) {
      list.innerHTML = emptyHTML;
      summary.hidden = true;
      return;
    }
    list.innerHTML = linesHTML(cart.lines);
    summary.hidden = false;
    const bottles = cart.lines.reduce((n, l) => {
      const p = bySlug(l.slug)!;
      return n + l.qty * (p.kind === 'bundle' ? 5 : l.opt === 'triple' ? 3 : 1);
    }, 0);
    $('[data-sum-bottles]').textContent = String(bottles);
    $('[data-sum-heat]').textContent = `${cart.heat}°`;
    $('[data-sum-heatbar]').style.setProperty('--heat', String(cart.heat / 99));
    $('[data-sum-total]').textContent = money(cart.subtotal);
  };
  bindLineControls(list);
  cleanups.push(cart.subscribe(render));
  render();
  return () => cleanups.forEach((f) => f());
};
