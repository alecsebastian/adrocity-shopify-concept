import { chromium } from 'playwright';
const [out, mode] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 448, height: 600 }, deviceScaleFactor: 2 });
await p.goto('http://127.0.0.1:4321/dev/bottle?tier=high&sku=red-shift&fit=master&bg=EDE9DE&rot=0');
await p.waitForFunction(() => window.__ready);
await p.evaluate((mode) => {
  const b = window.__stage.existingBottles()[0];
  b.spin.traverse((o) => {
    if (!o.isMesh) return;
    const glass = o.renderOrder >= 5;
    const sauce = o.material.type.includes('Physical') && o.geometry.type === 'LatheGeometry' && !glass;
    if (mode === 'noglass' && glass) o.visible = false;
    if (mode === 'nosauce' && sauce) o.visible = false;
  });
}, mode);
await p.waitForTimeout(800);
await p.screenshot({ path: out, clip: { x: 112, y: 230, width: 224, height: 150 } });
await b.close();
