// Frame rate through the flavour section, per effect variant.
//
// node scripts/fx-perf.mjs [--profile=mobile|desktop] [--throttle=4] [--runs=2] [--q=tier=high]
// (heat response is part of the page; there are no effect variants any more)
//
// mobile profile = 390 x 844 at DPR 3, touch, CPU throttled (default 4x, the Lighthouse "slow
// mobile" setting). The page scrolls from the first flavour to the last at a steady pace and back
// up again (the transitions are scroll driven and must also run backwards), while every
// requestAnimationFrame interval is recorded. Reports median of runs.
// Note: CPU throttling is emulated; the GPU is this machine's, so treat GPU-bound numbers as optimistic.
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).split('=').slice(1).join('=');
const variants = [''];
const profile = arg('profile', 'mobile');
const throttle = +arg('throttle', profile === 'mobile' ? '4' : '1');
const runs = +arg('runs', '2');
const base = process.env.BASE || 'http://127.0.0.1:4321';
const extra = arg('q', '');

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const rows = [];
for (const v of variants) {
  const results = [];
  for (let r = 0; r < runs; r++) {
    const ctx = await browser.newContext(
      profile === 'mobile'
        ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
        : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    );
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    const q = extra;
    await page.goto(`${base}/?${q}`);
    await page.waitForFunction(() => window.__ironbow?.ready && window.__ironbow.stage, null, { timeout: 30000 });
    await page.mouse.move(2, 2);
    // get to the flavour section and let every bottle and ingredient build first
    const span = await page.evaluate(() => {
      const a = document.querySelector('.step:nth-child(1)');
      const b = document.querySelector('.step:nth-child(5)');
      const y = (el) => el.getBoundingClientRect().top + scrollY;
      return [y(a) - innerHeight * 0.1, y(b) - innerHeight * 0.1];
    });
    for (let y = 0; y <= span[0]; y += 300) {
      await page.evaluate((y) => scrollTo(0, y), y);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(2500);
    if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await page.waitForTimeout(500);
    const res = await page.evaluate(async ([y0, y1]) => {
      const times = [];
      let last = performance.now();
      let run = true;
      const loop = (t) => {
        times.push(t - last);
        last = t;
        if (run) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      const leg = (from, to, dur) =>
        new Promise((done) => {
          const t0 = performance.now();
          const step = () => {
            const k = Math.min(1, (performance.now() - t0) / dur);
            scrollTo(0, from + (to - from) * k);
            if (k < 1) requestAnimationFrame(step);
            else done();
          };
          step();
        });
      await leg(y0, y1, 8000); // down through four transitions
      await leg(y1, y0, 5000); // and back up (reversible)
      run = false;
      times.shift();
      const s = [...times].sort((a, b) => a - b);
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      return {
        fps: 1000 / avg,
        p50: s[Math.floor(s.length * 0.5)],
        p95: s[Math.floor(s.length * 0.95)],
        jank: times.filter((t) => t > 33.4).length / times.length,
        fxState: window.__ironbow.fx ? JSON.stringify(window.__ironbow.fx) : '',
        tier: window.__ironbow.caps.tier,
      };
    }, span);
    results.push(res);
    await ctx.close();
  }
  const med = (k) => [...results.map((x) => x[k])].sort((a, b) => a - b)[Math.floor(results.length / 2)];
  rows.push({
    variant: 'site (with heat)',
    fps: med('fps').toFixed(1),
    p50ms: med('p50').toFixed(1),
    p95ms: med('p95').toFixed(1),
    'frames >33ms': (med('jank') * 100).toFixed(1) + '%',
    tier: results[0].tier,
    fx: results[results.length - 1].fxState,
  });
}
await browser.close();
console.log(`profile=${profile} throttle=${throttle}x runs=${runs}`);
console.table(rows);
