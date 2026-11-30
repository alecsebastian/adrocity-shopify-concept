// Frame-rate check while scrolling the full home page.
// node scripts/perf.mjs [--mobile] [--throttle=4] [--q=tier=high]
import { chromium } from 'playwright';
const args = process.argv.slice(2);
const mobile = args.includes('--mobile');
const throttle = +((args.find((a) => a.startsWith('--throttle=')) || '--throttle=1').split('=')[1]);
const q = (args.find((a) => a.startsWith('--q=')) || '').slice(4);
const base = process.env.BASE || 'http://127.0.0.1:4322';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const ctx = await browser.newContext(
  mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } },
);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await page.goto(base + '/' + (q ? '?' + q : ''));
await page.waitForFunction(() => window.__ironbow?.ready);
await page.waitForTimeout(+(process.env.SETTLE || 2500));
if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
const r = await page.evaluate(async () => {
  const times = [];
  let last = performance.now();
  let run = true;
  const loop = (t) => {
    times.push(t - last);
    last = t;
    if (run) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const H = document.documentElement.scrollHeight - innerHeight;
  const dur = 9000;
  const t0 = performance.now();
  await new Promise((res) => {
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      scrollTo(0, H * k);
      if (k < 1) requestAnimationFrame(step);
      else res();
    };
    step();
  });
  run = false;
  times.shift();
  const sorted = [...times].sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  return {
    tier: window.__ironbow.caps.tier,
    gpu: window.__ironbow.caps.gpu.slice(0, 60),
    frames: times.length,
    avgFps: +(1000 / avg).toFixed(1),
    p95ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1),
    over33ms: times.filter((t) => t > 33.4).length,
  };
});
console.log(JSON.stringify({ mobile, throttle, ...r }));
await browser.close();
