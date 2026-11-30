// Bakes product stills from the real-time 3D scene (dev server must be running).
// Output: public/stills/<slug>.webp (transparent), used by the lite tier, cart and no-JS.
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';

const base = process.env.BASE || 'http://127.0.0.1:4321';
const slugs = ['cold-open', 'smoke-signal', 'red-shift', 'afterglow', 'white-hot'];
fs.mkdirSync('public/stills', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });

async function shot(url, w, h, out, width) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await page.goto(url);
  await page.waitForFunction(() => window.__ready, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const buf = await page.screenshot({ omitBackground: true });
  await sharp(buf).resize({ width }).webp({ quality: 86, alphaQuality: 90 }).toFile(out);
  await page.close();
  console.log(out);
}
for (const s of slugs) {
  await shot(`${base}/dev/bottle?tier=high&bg=none&sku=${s}&scale=2.8&y=-0.02&rot=0`, 300, 600,`public/stills/${s}.webp`, 600);
}
await shot(`${base}/dev/bottle?tier=high&bg=none&scale=2.55&y=-0.05&rot=0`, 1200, 600, 'public/stills/full-spectrum.webp', 1200);
await browser.close();
