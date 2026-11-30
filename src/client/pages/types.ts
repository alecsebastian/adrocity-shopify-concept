import type { Caps } from '../tier';
import type { Scroll } from '../scroll';
import type { Stage } from '../gl/stage';
import type { Director } from '../gl/director';
import type { Lens } from '../lens';
import type { Chrome } from '../ui/chrome';
import type { CartUI } from '../cart/ui';

export interface Ctx {
  main: HTMLElement;
  caps: Caps;
  scroll: Scroll;
  stage: Stage | null;
  director: Director | null;
  lens: Lens | null;
  chrome: Chrome;
  cartUI: CartUI;
  first: boolean;
}

export type PageMount = (ctx: Ctx) => (() => void) | void;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
