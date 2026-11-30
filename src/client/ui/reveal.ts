import { gsap } from 'gsap';

/**
 * Text and block reveals. Lines (.split-line > span) rise out of a mask; blocks (.reveal)
 * fade up. Driven by IntersectionObserver so nothing runs off screen. Reduced motion and
 * the lite tier get content immediately.
 */
export function reveals(root: HTMLElement, reduced: boolean) {
  const lines = [...root.querySelectorAll<HTMLElement>('.split-line > span')];
  const blocks = [...root.querySelectorAll<HTMLElement>('.reveal')];
  if (!lines.length && !blocks.length) return () => {};
  if (reduced) {
    gsap.set([...lines, ...blocks], { clearProps: 'all', opacity: 1, y: 0, yPercent: 0 });
    return () => {};
  }
  if (lines.length) gsap.set(lines, { yPercent: 110 });
  if (blocks.length) gsap.set(blocks, { opacity: 0, y: 24 });
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        io.unobserve(el);
        if (el.classList.contains('reveal')) {
          gsap.to(el, { opacity: 1, y: 0, duration: 1, ease: 'expo.out', delay: Number(el.dataset.delay || 0) });
        } else {
          // observed element is the mask; stagger lines that belong to the same heading
          const span = el.firstElementChild as HTMLElement;
          const group = el.closest('h1,h2,h3,p,div') as HTMLElement;
          const sibs = [...group.querySelectorAll<HTMLElement>('.split-line > span')];
          const i = Math.max(0, sibs.indexOf(span));
          gsap.to(span, { yPercent: 0, duration: 1.15, ease: 'expo.out', delay: 0.08 * i });
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  // spans sit inside overflow-hidden masks, so observe the masks (a clipped span never intersects)
  [...lines.map((l) => l.parentElement as HTMLElement), ...blocks].forEach((el) => io.observe(el));
  return () => io.disconnect();
}

/** Count a number up when it is revealed. */
export function countUp(el: HTMLElement, to: number, duration = 1.2) {
  const o = { v: 0 };
  return gsap.to(o, {
    v: to,
    duration,
    ease: 'power3.out',
    onUpdate: () => (el.textContent = String(Math.round(o.v))),
  });
}
