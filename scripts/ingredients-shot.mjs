// Ingredient lookbook render (/dev/ingredients): node scripts/ingredients-shot.mjs <out.png> ["&ir=1"]
import { chromium } from 'playwright';
const [out, q = ''] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
const logs = [];
p.on('console', (m) => m.type() === 'error' && logs.push(m.text().slice(0, 400)));
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://127.0.0.1:4321/dev/ingredients?spin=0${q}`);
await p.waitForFunction(() => window.__ready, null, { timeout: 30000 }).catch(() => logs.push('not ready'));
await p.waitForTimeout(1500);
await p.screenshot({ path: out });
console.log(logs.join('\n'));
await b.close();
