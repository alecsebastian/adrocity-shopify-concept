// Splatter marks may land on the step numerals only: none may touch any other text.
// node scripts/splat-check.mjs   (dev server running)
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
let bad = 0;
for (const [w, h, mob] of [[1920, 1032, false], [1440, 900, false], [1024, 768, false], [390, 844, true], [360, 740, true]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob });
  await p.goto('http://127.0.0.1:4321/');
  await p.waitForFunction(() => window.__ironbow?.ready);
  const y = await p.evaluate(() => document.querySelector('.process').getBoundingClientRect().top + scrollY + innerHeight * 0.3);
  for (let k = 1; k <= 15; k++) { await p.evaluate((v) => scrollTo(0, v), (y * k) / 15); await p.waitForTimeout(80); }
  await p.waitForTimeout(1500);
  const res = await p.evaluate(() => {
    const marks = [...document.querySelectorAll('.splat.is-on')].map((m) => m.getBoundingClientRect());
    const hits = [];
    const tw = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('.process__num,.sr-only,[hidden]')) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) for (const m of marks) {
        // the inner 70% of a mark (its satellites are specks)
        const mx = m.width * 0.15, my = m.height * 0.15;
        if (r.right > m.left + mx && r.left < m.right - mx && r.bottom > m.top + my && r.top < m.bottom - my) hits.push(n.textContent.trim().slice(0, 30));
      }
    }
    return { shown: marks.length, hits: [...new Set(hits)] };
  });
  console.log(`${res.hits.length ? 'FAIL' : 'PASS'}  ${w}px: ${res.shown} marks shown, ${res.hits.length ? 'over: ' + res.hits.join(' | ') : 'none over text (numerals excepted)'}`);
  if (res.hits.length) bad++;
  await p.close();
}
await b.close();
process.exitCode = bad ? 1 : 0;
