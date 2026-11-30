// Multi-viewport review: node scripts/sizes.mjs <path> <name> [--at=0,0.3] [--only=1440,390]
import { chromium } from 'playwright';
import fs from 'node:fs';

const args = process.argv.slice(2);
const path = args[0] || '/';
const name = args[1] || 'size';
const at = (args.find((a) => a.startsWith('--at=')) || '--at=0').slice(5).split(',');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const base = process.env.BASE || 'http://127.0.0.1:4321';
const out = process.env.OUT || 'screens/sizes';
fs.mkdirSync(out, { recursive: true });

const sizes = [
  { w: 2560, h: 1440, dpr: 1 },
  { w: 1920, h: 1080, dpr: 1 },
  { w: 1440, h: 900, dpr: 1 },
  { w: 1366, h: 768, dpr: 1 },
  { w: 1280, h: 720, dpr: 1 },
  { w: 1024, h: 768, dpr: 1 },
  { w: 768, h: 1024, dpr: 1, mobile: true },
  { w: 390, h: 844, dpr: 2, mobile: true },
  { w: 360, h: 740, dpr: 2, mobile: true },
].filter((s) => !only.length || only.includes(String(s.w)));
// --size=1366x726 adds (or replaces the list with) one custom viewport
const custom = (args.find((a) => a.startsWith('--size=')) || '').slice(7);
if (custom) {
  const [w, h] = custom.split('x').map(Number);
  sizes.length = 0;
  sizes.push({ w, h, dpr: w <= 820 ? 2 : 1, mobile: w <= 820 });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
for (const s of sizes) {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr, isMobile: !!s.mobile, hasTouch: !!s.mobile });
  const page = await ctx.newPage();
  if (args.includes('--ir')) await page.addInitScript(() => sessionStorage.setItem('ib-ir', '1'));
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto(base + path, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ironbow?.ready, null, { timeout: 30000 }).catch(() => logs.push('not ready'));
  await page.mouse.move(s.w * 0.15, s.h * 0.15);
  await page.waitForTimeout(1500);
  const ovf = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (ovf > 0) logs.push(`horizontal overflow ${ovf}px`);
  let i = 0;
  for (const a of at) {
    await page.evaluate((a) => {
      const sc = window.__ironbow?.scroll;
      let y;
      if (a.startsWith('#') || a.startsWith('.')) {
        // ".sel@-0.4" = the element's top, offset by a fraction of the viewport height
        const [sel, off] = a.split('@');
        const el = document.querySelector(sel);
        y = (el ? el.getBoundingClientRect().top + scrollY : 0) + (off ? parseFloat(off) * innerHeight : 0);
      }
      else if (a.endsWith('px')) y = parseFloat(a);
      else y = parseFloat(a) * (document.documentElement.scrollHeight - innerHeight);
      if (sc?.lenis) sc.lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y);
    }, a);
    await page.waitForTimeout(1300);
    const f = `${out}/${name}${args.includes('--ir') ? '-ir' : ''}-${s.w}x${s.h}-${String(i++).padStart(2, '0')}.png`;
    await page.screenshot({ path: f });
    console.log(f);
  }
  if (logs.length) console.log(`  ${s.w}: ` + logs.join(' | '));
  await ctx.close();
}
await browser.close();
