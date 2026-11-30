import { reveals } from '../ui/reveal';
import type { PageMount } from './types';

/** 404: the whole room in infrared, nothing warm in it, the reading flickering near zero. */
export const mountNotFound: PageMount = (ctx) => {
  const { main, stage, lens, caps } = ctx;
  const cleanups: (() => void)[] = [reveals(main, caps.reducedMotion)];
  const temp = main.querySelector('[data-nf-temp]') as HTMLElement;
  if (!stage || !lens) return () => cleanups.forEach((f) => f());
  const rig = {
    update: (t: number) => {
      lens.override = { x: stage.w / 2, y: stage.h / 2, r: Math.hypot(stage.w, stage.h), w: 1 };
      if (!caps.reducedMotion) temp.textContent = Math.abs(Math.sin(t * 1.7) * 0.3 + Math.sin(t * 4.1) * 0.1).toFixed(1);
    },
  };
  stage.attach(rig);
  return () => {
    stage.detach(rig);
    lens.override = null;
    cleanups.forEach((f) => f());
  };
};
