// Heat response check: embers rise at 99 deg, nothing at 18 deg, reduced motion drops embers. Needs the dev server.
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const ok = (c, m) => console.log((c ? 'PASS  ' : 'FAIL  ') + m);
const at = async (opts, step) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:4321/');
  await p.waitForFunction(() => window.__ironbow?.ready);
  const y = await p.evaluate((n) => document.querySelector(`.step:nth-child(${n})`).getBoundingClientRect().top + scrollY, step);
  for (let k = 1; k <= 15; k++) { await p.evaluate((v) => scrollTo(0, v), (y * k) / 15); await p.waitForTimeout(80); }
  await p.waitForTimeout(3500);
  const st = await p.evaluate(() => { let embers = false; window.__ironbow.stage.scene.traverse((o) => { if (o.userData?.fx === 'embers' && o.visible) embers = true; }); return { fx: window.__ironbow.fx, embers }; });
  await ctx.close();
  return st;
};
const hot = await at({}, 5);
ok(hot.embers && hot.fx.heat === 'on', `99 deg: embers rising (${JSON.stringify(hot.fx)})`);
const cold = await at({}, 1);
ok(!cold.embers, '18 deg: no embers');
const red = await at({ reducedMotion: 'reduce' }, 5);
ok(!red.embers && /reduced/.test(red.fx.heat), `reduced motion: no embers (${JSON.stringify(red.fx)})`);
await b.close();
