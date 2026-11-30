import { reveals } from '../ui/reveal';
import type { PageMount } from './types';

export const mountAbout: PageMount = (ctx) => {
  const { main, stage, director, caps } = ctx;
  const cleanups: (() => void)[] = [reveals(main, caps.reducedMotion)];
  if (!stage || !director) return () => cleanups.forEach((f) => f());
  const anchors = [...main.querySelectorAll<HTMLElement>('[data-about-anchor]')];
  const hot = new Set<string>();
  anchors.forEach((a) => {
    const li = a.closest('li') as HTMLElement;
    const s = a.dataset.aboutAnchor!;
    li.addEventListener('pointerenter', () => hot.add(s));
    li.addEventListener('pointerleave', () => hot.delete(s));
    li.addEventListener('focusin', () => hot.add(s));
    li.addEventListener('focusout', () => hot.delete(s));
  });
  const rig = {
    update: (t: number) => {
      anchors.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > stage.h + 200) return;
        const pose = director.fromRect(r, 0.96);
        pose.ry = -0.4 + Math.sin(t * 0.35 + i * 0.7) * 0.25;
        // the row starts in infrared and develops into visible light as it scrolls into view
        const k = Math.min(1, Math.max(0, (stage.h * 0.75 - r.top) / (stage.h * 0.35)));
        pose.ir = hot.has(el.dataset.aboutAnchor!) ? 1 : 1 - k;
        pose.shadow = 0;
        director.set(el.dataset.aboutAnchor!, pose, 20);
      });
    },
  };
  stage.attach(rig);
  return () => {
    stage.detach(rig);
    cleanups.forEach((f) => f());
  };
};
