// Smoothness through a flavour transition with real mouse-wheel notches (desktop, Lenis on).
// Records the incoming bottle's on-screen height every frame; reports the largest one-frame jump
// (as % of its full size) and how many frames the rise is spread over.
// node scripts/fx-smooth.mjs [notchPx=100] [gapMs=90]
import { chromium } from 'playwright';
const notch = +(process.argv[2] || 100);
const gap = +(process.argv[3] || 90);
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1032 } });
await p.goto('http://127.0.0.1:4321/');
await p.waitForFunction(() => window.__ironbow?.ready);
const y0 = await p.evaluate(() => document.querySelector('.step:nth-child(2)').getBoundingClientRect().top + scrollY - innerHeight * 0.2);
await p.evaluate((y) => window.__ironbow.scroll.lenis.scrollTo(y, { immediate: true, force: true }), y0);
await p.waitForTimeout(2500);
await p.mouse.move(400, 500);
await p.evaluate(() => {
  const st = window.__ironbow.stage;
  const bt = st.existingBottles().find((x) => x.sauce.slug === 'red-shift');
  window.__trace = [];
  const loop = () => { window.__trace.push(bt.root.visible ? bt.root.scale.y : 0); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
const end = await p.evaluate(() => document.querySelector('.step:nth-child(3)').getBoundingClientRect().top + scrollY);
let guard = 0;
while ((await p.evaluate(() => scrollY)) < end - 50 && guard++ < 80) {
  await p.mouse.wheel(0, notch);
  await p.waitForTimeout(gap);
}
await p.waitForTimeout(2000);
const tr = await p.evaluate(() => window.__trace);
const max = Math.max(...tr);
let jump = 0;
for (let i = 1; i < tr.length; i++) jump = Math.max(jump, Math.abs(tr[i] - tr[i - 1]) / max);
const first = tr.findIndex((v) => v > max * 0.3), last = tr.findIndex((v) => v > max * 0.97);
console.log(`notches=${guard} largest one-frame change=${(jump * 100).toFixed(1)}% of full size, rise 30%->97% over ${last - first} frames`);
await b.close();
