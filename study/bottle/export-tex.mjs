// Exports label + band textures from the dev pages (dev server on :4321).
import { chromium } from 'playwright';
import fs from 'node:fs';
const b = await chromium.launch({ channel: 'chrome', headless: true });
for (const [url, out] of [['/dev/label-study?w=4096', 'study/bottle/tex/label.png'], ['/dev/band-study', 'study/bottle/tex/band.png']]) {
  const p = await b.newPage();
  await p.goto('http://127.0.0.1:4321' + url);
  await p.waitForFunction(() => window.__ready, null, { timeout: 30000 });
  const data = await p.evaluate(() => window.__png());
  fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
  console.log(out);
}
await b.close();
