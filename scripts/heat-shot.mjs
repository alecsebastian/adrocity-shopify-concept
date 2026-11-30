// Heat prototype screenshot: node scripts/heat-shot.mjs <out.png> ["?tier=high" | "?deg=82"] [w] [h] [waitMs]
import { chromium } from 'playwright';
const [out, q = '', w = '1440', h = '900', wait = '3500'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
await p.goto('http://127.0.0.1:4321/dev/heat' + q);
await p.waitForFunction(() => window.__ready, null, { timeout: 30000 });
await p.waitForTimeout(+wait);
await p.screenshot({ path: out });
console.log(errs.length ? errs.join('\n') : 'ok');
await b.close();
