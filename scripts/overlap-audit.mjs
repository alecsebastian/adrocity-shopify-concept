// Overlap audit: does any 3D object cover any text, at any scroll position?
//
// node scripts/overlap-audit.mjs [--pages=/,/shop/] [--sizes=1440x900,390x844] [--step=0.2] [--moving] [--out=dir]
//
// At each scroll step it renders the WebGL scene once with the IR backdrop and contact shadows
// hidden, reads the pixels back, and counts object pixels inside the line boxes of every visible
// text node (Range.getClientRects, so it is the real glyph lines, not the element boxes).
// Text under the header or the mobile dock is ignored (the chrome sits above the canvas).
// --moving also samples 160 ms after each scroll, while bottles are still travelling.
import { chromium } from 'playwright';
import fs from 'node:fs';

const args = process.argv.slice(2);
const arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).split('=').slice(1).join('=');
const pages = arg('pages', '/,/shop/,/shop/red-shift/,/shop/full-spectrum/,/about/').split(',');
const sizes = arg('sizes', '1440x900,1366x726,390x844').split(',').map((s) => s.split('x').map(Number));
const step = +arg('step', '0.2');
const out = arg('out', 'screens/review/audit');
const moving = args.includes('--moving');
const base = process.env.BASE || 'http://127.0.0.1:4321';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
let total = 0;
const report = [];
for (const [w, h] of sizes) {
  const mobile = w <= 820;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  for (const path of pages) {
    const page = await ctx.newPage();
    await page.goto(base + path, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__ironbow?.ready && window.__ironbow.stage, null, { timeout: 30000 });
    // park the pointer off the page so the cursor lens is not part of the picture
    await page.mouse.move(2, h - 2);
    await page.waitForTimeout(1500);
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    const ys = [];
    for (let y = 0; y <= max + 1; y += h * step) ys.push(Math.min(max, Math.round(y)));
    const hits = [];
    for (const y of ys) {
      const waits = moving ? [160, 900] : [900];
      await page.evaluate((y) => {
        const s = window.__ironbow.scroll;
        if (s?.lenis) s.lenis.scrollTo(y, { immediate: true, force: true });
        else scrollTo(0, y);
      }, y);
      let waited = 0;
      for (const wt of waits) {
        await page.waitForTimeout(wt - waited);
        waited = wt;
        const found = await page.evaluate(() => {
          const st = window.__ironbow.stage;
          const off = [];
          st.backdrop.mesh.visible = false;
          st.scene.traverse((o) => {
            if (o.userData?.auditSkip && o.visible) {
              off.push(o);
              o.visible = false;
            }
          });
          st.renderer.render(st.scene, st.camera);
          const S = 3;
          const cw = Math.ceil(innerWidth / S);
          const ch = Math.ceil(innerHeight / S);
          const cv = document.createElement('canvas');
          cv.width = cw;
          cv.height = ch;
          const g = cv.getContext('2d', { willReadFrequently: true });
          g.drawImage(st.renderer.domElement, 0, 0, cw, ch);
          st.backdrop.mesh.visible = true;
          off.forEach((o) => (o.visible = true));
          const px = g.getImageData(0, 0, cw, ch).data;
          const top = document.querySelector('.site-header')?.offsetHeight ?? 0;
          const dock = document.querySelector('[data-dock]');
          const dockR = dock && getComputedStyle(dock).position === 'fixed' ? dock.getBoundingClientRect() : null;
          const bottom = dockR ? dockR.top : innerHeight;
          const skip = '[data-header],[data-dock],.lens-hud,.drawer,.menu,.sr-only,.loader,.skip,script,style,noscript,[hidden]';
          const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const res = [];
          const range = document.createRange();
          for (let n = tw.nextNode(); n; n = tw.nextNode()) {
            const text = n.textContent.trim();
            if (!text) continue;
            const el = n.parentElement;
            if (!el || el.closest(skip)) continue;
            if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
            range.selectNodeContents(n);
            let count = 0;
            for (const r of range.getClientRects()) {
              const y0 = Math.max(r.top, top), y1 = Math.min(r.bottom, bottom);
              const x0 = Math.max(r.left, 0), x1 = Math.min(r.right, innerWidth);
              if (y1 - y0 < 4 || x1 - x0 < 4) continue;
              // occluded by other page content (e.g. cards scrolling under a sticky stage)? then it is not visible text
              const top1 = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
              if (top1 && !(el.contains(top1) || top1.contains(el))) continue;
              for (let y = Math.floor(y0 / S); y < Math.ceil(y1 / S); y++)
                for (let x = Math.floor(x0 / S); x < Math.ceil(x1 / S); x++) if (px[(y * cw + x) * 4 + 3] > 60) count++;
            }
            if (count > 2) res.push({ text: text.slice(0, 40), px: count * S * S });
          }
          return res;
        });
        if (found.length) hits.push({ y, after: wt, found });
      }
    }
    const tag = `${w}x${h} ${path}`;
    if (!hits.length) console.log(`CLEAN  ${tag}  (${ys.length} positions${moving ? ', settled + moving' : ''})`);
    for (const hit of hits) {
      total++;
      const line = `HIT    ${tag}  y=${hit.y}${moving ? ` +${hit.after}ms` : ''}  ` + hit.found.map((f) => `"${f.text}" ${f.px}px`).join(' | ');
      console.log(line);
      report.push(line);
      if (report.length <= 40) {
        await page.evaluate((y) => window.__ironbow.scroll?.lenis?.scrollTo(y, { immediate: true, force: true }) ?? scrollTo(0, y), hit.y);
        await page.waitForTimeout(hit.after);
        await page.screenshot({ path: `${out}/hit-${w}x${h}-${path.replace(/\//g, '_') || 'home'}-${hit.y}.png` });
      }
    }
    await page.close();
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${out}/report.txt`, report.join('\n') || 'clean');
console.log(total ? `\n${total} positions with 3D over text` : '\nNo 3D object over text at any audited position.');
process.exitCode = total ? 1 : 0;
