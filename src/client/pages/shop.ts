import { reveals } from '../ui/reveal';
import type { PageMount } from './types';

export const mountShop: PageMount = (ctx) => {
  const { main, stage, director, caps } = ctx;
  const cleanups: (() => void)[] = [reveals(main, caps.reducedMotion)];
  const grid = main.querySelector('[data-grid]') as HTMLElement;
  const cards = [...grid.querySelectorAll<HTMLElement>(':scope > .card')];
  const results = main.querySelector('[data-results]') as HTMLElement;
  const filterBtns = [...main.querySelectorAll<HTMLButtonElement>('[data-filter]')];
  const sortSel = main.querySelector('[data-sort]') as HTMLSelectElement;
  let filter = 'all';

  const apply = () => {
    const order = [...cards].sort((a, b) => {
      const rank = (c: HTMLElement) => (c.classList.contains('card--bundle') ? 2 : c.dataset.legend !== undefined ? 1 : 0);
      if (rank(a) || rank(b)) return rank(a) - rank(b);
      const ra = +a.dataset.reading!;
      const rb = +b.dataset.reading!;
      if (sortSel.value === 'hot') return rb - ra;
      if (sortSel.value === 'price') return +a.dataset.price! - +b.dataset.price! || ra - rb;
      return ra - rb;
    });
    order.forEach((c) => grid.appendChild(c));
    let n = 0;
    for (const c of cards) {
      const show = filter === 'all' || c.dataset.level === filter;
      if (c.dataset.legend !== undefined) {
        c.hidden = filter !== 'all';
        continue;
      }
      c.hidden = !show;
      if (show) n++;
    }
    results.textContent = `Showing ${n} product${n === 1 ? '' : 's'}.`;
  };
  filterBtns.forEach((b) =>
    b.addEventListener('click', () => {
      filter = b.dataset.filter!;
      filterBtns.forEach((x) => {
        const on = x === b;
        x.classList.toggle('is-on', on);
        x.setAttribute('aria-pressed', String(on));
      });
      apply();
    }),
  );
  sortSel.addEventListener('change', apply);

  if (!stage || !director) return () => cleanups.forEach((f) => f());

  // hover or keyboard focus "reads" a card: its bottle turns and switches to infrared
  const hot = new Set<string>();
  const turn = new Map<string, number>();
  for (const c of cards) {
    const slug = c.dataset.slug!;
    const on = () => hot.add(slug);
    const off = () => hot.delete(slug);
    c.addEventListener('pointerenter', on);
    c.addEventListener('pointerleave', off);
    c.addEventListener('focusin', on);
    c.addEventListener('focusout', off);
  }
  const anchors = [...main.querySelectorAll<HTMLElement>('[data-card-anchor]')];
  const rig = {
    update: (_t: number, dt: number) => {
      const vh = stage.h;
      anchors.forEach((el) => {
        const slug = el.dataset.cardAnchor!;
        const card = el.closest('.card') as HTMLElement;
        if (card.hidden) return;
        const r = el.getBoundingClientRect();
        if (r.bottom < -vh * 0.3 || r.top > vh * 1.3) return;
        const pose = director.fromRect({ left: r.left, top: r.top + r.height * 0.07, width: r.width, height: r.height * 0.86 }, 1);
        // label forward at rest; hovering (or focusing) the card turns it, and it eases back
        // to face on when you leave
        const h = hot.has(slug);
        let tv = turn.get(slug) ?? 0;
        if (h) tv += dt * 1.6;
        else {
          const home = Math.round(tv / (Math.PI * 2)) * Math.PI * 2;
          tv += (home - tv) * (1 - Math.exp(-4 * dt));
        }
        turn.set(slug, tv);
        pose.ry = tv;
        pose.ir = h ? 1 : 0;
        pose.shadow = 0.45;
        director.set(slug, pose, 22);
      });
    },
  };
  stage.attach(rig);
  return () => {
    stage.detach(rig);
    cleanups.forEach((f) => f());
  };
};
