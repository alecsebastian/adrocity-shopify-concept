import { reveals } from '../ui/reveal';
import { bySlug, money, priceFor, sauces, type OptionId, type Sauce } from '../../data/products';
import { heatSignatureCanvas } from '../signature';
import type { PageMount } from './types';

export const mountProduct: PageMount = (ctx) => {
  const { main, stage, director, caps } = ctx;
  const cleanups: (() => void)[] = [reveals(main, caps.reducedMotion)];
  const slug = main.dataset.slug!;
  const p = bySlug(slug)!;
  const form = main.querySelector('[data-buy]') as HTMLFormElement;
  const priceEl = main.querySelector('[data-buy-price]') as HTMLElement;
  const qty = form.querySelector('[name="qty"]') as HTMLInputElement;
  const status = main.querySelector('[data-buy-status]') as HTMLElement;

  const syncPrice = () => {
    const opt = (form.querySelector<HTMLInputElement>('input[name="opt"]:checked')?.value ?? 'single') as OptionId;
    const n = Math.max(1, Math.min(24, parseInt(qty.value, 10) || 1));
    priceEl.textContent = money(priceFor(p, opt) * n);
  };
  form.addEventListener('change', syncPrice);
  qty.addEventListener('input', syncPrice);
  qty.addEventListener('blur', () => {
    qty.value = String(Math.max(1, Math.min(24, parseInt(qty.value, 10) || 1)));
    syncPrice();
  });
  form.querySelectorAll<HTMLButtonElement>('[data-qty]').forEach((b) =>
    b.addEventListener('click', () => {
      qty.value = String(Math.max(1, Math.min(24, (parseInt(qty.value, 10) || 1) + Number(b.dataset.qty))));
      syncPrice();
    }),
  );
  // Enter in the quantity field adds to cart like the button
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    (form.querySelector('[data-add]') as HTMLButtonElement).click();
  });
  const onCart = (e: Event) => {
    const d = (e as CustomEvent).detail;
    if (d && d.slug === slug && d.delta > 0) status.hidden = false;
  };
  document.addEventListener('cart:change', onCart);
  cleanups.push(() => document.removeEventListener('cart:change', onCart));

  // heat signature, large
  const sigCanvas = main.querySelector<HTMLCanvasElement>('[data-signature]');
  if (sigCanvas && p.kind === 'sauce') {
    const src = heatSignatureCanvas(p, 900);
    sigCanvas.getContext('2d')!.drawImage(src, 0, 0, sigCanvas.width, sigCanvas.height);
  }

  // infrared toggle
  const irBtn = main.querySelector('[data-pdp-ir]') as HTMLButtonElement;
  let ir = false;
  irBtn.addEventListener('click', () => {
    ir = !ir;
    irBtn.setAttribute('aria-pressed', String(ir));
  });
  if (!stage || !director) {
    irBtn.hidden = true;
    return () => cleanups.forEach((f) => f());
  }

  // drag / keyboard rotation with inertia
  const viewer = main.querySelector('[data-viewer]') as HTMLElement;
  const anchor = main.querySelector('[data-pdp-anchor]') as HTMLElement;
  // label forward at rest; it turns only while dragged (or with the arrow keys)
  let rot = 0;
  let vel = 0;
  let dragging = false;
  let lastX = 0;
  let idleT = 0;
  const down = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    vel = 0;
    viewer.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    vel = dx * 0.012;
    rot += vel;
    idleT = 0;
  };
  const up = () => (dragging = false);
  viewer.addEventListener('pointerdown', down);
  viewer.addEventListener('pointermove', move);
  viewer.addEventListener('pointerup', up);
  viewer.addEventListener('pointercancel', up);
  viewer.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      vel = e.key === 'ArrowLeft' ? -0.09 : 0.09;
      idleT = 0;
    }
  });

  const related = [...main.querySelectorAll<HTMLElement>('[data-related-anchor]')];
  // related bottles face forward and turn only while their card is hovered or focused
  const relHot = new Set<string>();
  const relTurn = new Map<string, number>();
  for (const el of related) {
    const card = (el.closest('a, li, article') as HTMLElement) ?? el;
    const s = el.dataset.relatedAnchor!;
    card.addEventListener('pointerenter', () => relHot.add(s));
    card.addEventListener('pointerleave', () => relHot.delete(s));
    card.addEventListener('focusin', () => relHot.add(s));
    card.addEventListener('focusout', () => relHot.delete(s));
  }
  const rig = {
    update: (t: number, dt: number) => {
      if (!dragging) {
        rot += vel;
        vel *= Math.pow(0.04, dt);
        idleT += dt;
        // after a moment's rest it eases back to face on (whole turns are kept, so no unwinding)
        if (idleT > 2.2 && Math.abs(vel) < 0.002) {
          const home = Math.round(rot / (Math.PI * 2)) * Math.PI * 2;
          rot += (home - rot) * (1 - Math.exp(-3 * dt));
        }
      }
      const r = anchor.getBoundingClientRect();
      if (p.kind === 'sauce') {
        const pose = director.fromRect(r, 0.96);
        pose.ry = rot;
        pose.rz = 0;
        pose.ir = ir ? 1 : 0;
        director.set(slug, pose, 24);
      } else {
        // the set: five bottles in a shallow arc
        sauces.forEach((s: Sauce, i) => {
          const w = r.width / 5;
          const h = Math.min(r.height * 0.72, w * 3.1);
          const lift = Math.abs(i - 2) * h * 0.06;
          const pose = director.fromRect({ left: r.left + w * i, top: r.top + (r.height - h) / 2 + lift, width: w, height: h }, 1, -Math.abs(i - 2) * 0.4);
          pose.ry = rot * 0.6;
          pose.ir = ir ? 1 : 0;
          director.set(s.slug, pose, 10);
        });
      }
      for (const el of related) {
        const rr = el.getBoundingClientRect();
        if (rr.bottom < -100 || rr.top > stage.h + 100) continue;
        const pose = director.fromRect({ left: rr.left, top: rr.top + rr.height * 0.05, width: rr.width, height: rr.height * 0.9 }, 1);
        const s = el.dataset.relatedAnchor!;
        let tv = relTurn.get(s) ?? 0;
        if (relHot.has(s)) tv += dt * 1.6;
        else tv += (Math.round(tv / (Math.PI * 2)) * Math.PI * 2 - tv) * (1 - Math.exp(-4 * dt));
        relTurn.set(s, tv);
        pose.ry = tv;
        director.set(s, pose, 22);
      }
    },
  };
  stage.attach(rig);
  return () => {
    stage.detach(rig);
    cleanups.forEach((f) => f());
  };
};
