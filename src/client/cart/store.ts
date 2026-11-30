import { bySlug, priceFor, sauces, type OptionId } from '../../data/products';

export interface Line {
  id: string;
  slug: string;
  opt: OptionId;
  qty: number;
}

const KEY = 'ironbow.cart.v1';
const MAX_QTY = 24;

/**
 * Cart state. Persists to localStorage (survives reloads and visits) and syncs across tabs
 * through the storage event. Stores only product references, never personal data.
 */
class CartStore {
  lines: Line[] = [];
  private subs = new Set<(c: CartStore, change?: { slug: string; delta: number }) => void>();

  constructor() {
    this.load();
    addEventListener('storage', (e) => {
      if (e.key === KEY) {
        this.load();
        this.emit();
      }
    });
  }

  private load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      // Rebuild every line from known values only; never trust stored strings.
      this.lines = Array.isArray(raw)
        ? raw
            .filter((l: Line) => l && typeof l.slug === 'string' && bySlug(l.slug) && Number.isFinite(l.qty) && l.qty > 0)
            .map((l: Line) => {
              const p = bySlug(l.slug)!;
              const opt: OptionId = p.kind === 'sauce' && l.opt === 'triple' ? 'triple' : 'single';
              return { id: `${p.slug}:${opt}`, slug: p.slug, opt, qty: Math.min(MAX_QTY, Math.floor(l.qty)) };
            })
        : [];
    } catch {
      this.lines = [];
    }
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.lines));
    } catch {
      /* private mode: cart still works for this page view */
    }
  }

  subscribe(fn: (c: CartStore, change?: { slug: string; delta: number }) => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  private emit(change?: { slug: string; delta: number }) {
    this.subs.forEach((f) => f(this, change));
  }

  add(slug: string, opt: OptionId = 'single', qty = 1) {
    const p = bySlug(slug);
    if (!p) return;
    const o = p.kind === 'bundle' ? 'single' : opt;
    const id = `${slug}:${o}`;
    const line = this.lines.find((l) => l.id === id);
    if (line) line.qty = Math.min(MAX_QTY, line.qty + qty);
    else this.lines.push({ id, slug, opt: o, qty: Math.min(MAX_QTY, qty) });
    this.save();
    this.emit({ slug, delta: qty });
  }

  setQty(id: string, qty: number) {
    const line = this.lines.find((l) => l.id === id);
    if (!line) return;
    const delta = qty - line.qty;
    if (qty <= 0) this.lines = this.lines.filter((l) => l.id !== id);
    else line.qty = Math.min(MAX_QTY, qty);
    this.save();
    this.emit({ slug: line.slug, delta });
  }

  remove(id: string) {
    this.setQty(id, 0);
  }

  clear() {
    this.lines = [];
    this.save();
    this.emit();
  }

  get count() {
    return this.lines.reduce((n, l) => n + l.qty * (bySlug(l.slug)?.kind === 'bundle' ? 1 : 1), 0);
  }

  lineTotal(l: Line) {
    return priceFor(bySlug(l.slug)!, l.opt) * l.qty;
  }

  get subtotal() {
    return Math.round(this.lines.reduce((n, l) => n + this.lineTotal(l), 0) * 100) / 100;
  }

  /** Average reading of everything in the cart, weighted by bottles. A bit of fun for the drawer. */
  get heat() {
    let sum = 0;
    let n = 0;
    for (const l of this.lines) {
      const p = bySlug(l.slug)!;
      const bottles = p.kind === 'bundle' ? 5 : l.opt === 'triple' ? 3 : 1;
      const reading = p.kind === 'bundle' ? sauces.reduce((a, s) => a + s.reading, 0) / 5 : p.reading;
      sum += reading * bottles * l.qty;
      n += bottles * l.qty;
    }
    return n ? Math.round(sum / n) : 0;
  }
}

export const cart = new CartStore();
