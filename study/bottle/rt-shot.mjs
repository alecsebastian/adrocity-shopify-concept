// Screenshot the real-time bottle at master framing: node study/bottle/rt-shot.mjs <out.png> [extra query]
import { chromium } from 'playwright';
const [out, extra = ''] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 448, height: 600 }, deviceScaleFactor: 2 });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 400)); });
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://127.0.0.1:4321/dev/bottle?tier=high&sku=red-shift&fit=master&bg=EDE9DE&rot=0${extra}`);
await p.waitForFunction(() => window.__ready, null, { timeout: 30000 });
await p.waitForTimeout(1500);
await p.screenshot({ path: out });
if (errs.length) console.log(errs.join('\n'));
await b.close();
