// Screenshot tool for design review.
// node scripts/screens.mjs <path> <name> [--mobile] [--at=0,0.2,#spectrum,...] [--wait=1200] [--q=tier=high]
import { chromium } from 'playwright';
import fs from 'node:fs';

const args = process.argv.slice(2);
const path = args[0] || '/';
const name = args[1] || 'shot';
const mobile = args.includes('--mobile');
const at = (args.find((a) => a.startsWith('--at=')) || '--at=0').slice(5).split(',');
const wait = +((args.find((a) => a.startsWith('--wait=')) || '--wait=1400').slice(7));
const query = (args.find((a) => a.startsWith('--q=')) || '').slice(4);
const base = process.env.BASE || 'http://127.0.0.1:4321';
const out = process.env.OUT || 'screens';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const ctx = await browser.newContext(
  args.includes('--reduced') ? { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' } : mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
);
const page = await ctx.newPage();
if (args.includes('--cart')) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('ironbow.cart.v1'))
      localStorage.setItem('ironbow.cart.v1', JSON.stringify([
        { id: 'red-shift:single', slug: 'red-shift', opt: 'single', qty: 2 },
        { id: 'white-hot:triple', slug: 'white-hot', opt: 'triple', qty: 1 },
        { id: 'full-spectrum:single', slug: 'full-spectrum', opt: 'single', qty: 1 },
      ]));
  });
}
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`.slice(0, 300)); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
const url = base + path + (query ? (path.includes('?') ? '&' : '?') + query : '');
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ironbow?.ready, null, { timeout: 30000 }).catch(() => logs.push('not ready'));
await page.mouse.move(mobile ? 200 : 980, mobile ? 400 : 420);
await page.waitForTimeout(wait);
let i = 0;
for (const a of at) {
  await page.evaluate((a) => {
    const s = window.__ironbow?.scroll;
    let y;
    if (a.startsWith('#') || a.startsWith('.')) {
      const el = document.querySelector(a);
      y = el ? el.getBoundingClientRect().top + scrollY : 0;
    } else if (a.endsWith('px')) y = parseFloat(a);
    else y = parseFloat(a) * (document.documentElement.scrollHeight - innerHeight);
    if (s?.lenis) s.lenis.scrollTo(y, { immediate: true, force: true });
    else scrollTo(0, y);
  }, a);
  await page.waitForTimeout(wait);
  const f = `${out}/${name}${mobile ? '-m' : ''}-${String(i++).padStart(2, '0')}.png`;
  await page.screenshot({ path: f });
  console.log(f);
}
if (logs.length) console.log(logs.join('\n'));
await browser.close();
