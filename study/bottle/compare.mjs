// node study/bottle/compare.mjs <render.png> <out-side-by-side.png>
// Side-by-side with the master plus numbers: silhouette width error per region and sampled colours.
import sharp from 'sharp';

const [renderPath, outPath] = process.argv.slice(2);
const REF = 'references/bottle/red-shift-front.png';
const W = 896, H = 1200;

const load = async (p) => {
  const { data, info } = await sharp(p).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, ch: info.channels };
};
const ref = await load(REF);
const ren = await load(renderPath);
const px = (img, x, y) => { const o = (y * W + x) * img.ch; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
const avg = (img, x0, y0, x1, y1) => {
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const c = px(img, x, y); r += c[0]; g += c[1]; b += c[2]; n++; }
  return [r / n, g / n, b / n].map(Math.round);
};
const silhouette = (img) => {
  const bg = avg(img, 10, 500, 60, 700);
  const d = (c) => Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
  const rows = {};
  for (let y = 40; y < 1180; y += 10) {
    let l = -1, r = -1;
    for (let x = 200; x < 700; x++) if (d(px(img, x, y)) > 40) { if (l < 0) l = x; r = x; }
    rows[y] = l < 0 ? 0 : r - l;
  }
  return { rows, bg };
};
const a = silhouette(ref), b = silhouette(ren);
// regions where the silhouette is unambiguous (label rows blend with the backdrop, so skip them)
const regions = { 'wax cap (70-200)': [70, 200], 'neck + drips (200-500)': [200, 500], 'shoulder (500-690)': [500, 690] };
const lines = [];
for (const [name, [y0, y1]] of Object.entries(regions)) {
  let e = 0, n = 0;
  for (let y = y0; y < y1; y += 10) { e += b.rows[y] - a.rows[y]; n++; }
  lines.push(`${name.padEnd(24)} mean width diff ${(e / n).toFixed(1)} px`);
}
const top = (rows) => Object.entries(rows).find(([, w]) => w > 0)?.[0];
const bottom = (rows) => Object.entries(rows).filter(([, w]) => w > 0).pop()?.[0];
lines.push(`top of bottle row          ref ${top(a.rows)}  render ${top(b.rows)}`);
lines.push(`bottom of bottle row       ref ${bottom(a.rows)}  render ${bottom(b.rows)}`);
const samples = {
  background: [20, 300, 120, 500],
  'wax cap': [400, 110, 500, 150],
  'sauce (neck)': [430, 420, 470, 480],
  'sauce (shoulder)': [420, 600, 480, 660],
  'label paper': [470, 960, 530, 990],
};
for (const [k, r] of Object.entries(samples)) lines.push(`${k.padEnd(24)} ref rgb(${avg(ref, ...r)})  render rgb(${avg(ren, ...r)})`);
console.log(lines.join('\n'));

if (outPath) {
  const label = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="40"><rect width="100%" height="100%" fill="#111"/><text x="16" y="27" font-family="monospace" font-size="20" fill="#eee">${t}</text></svg>`);
  await sharp({ create: { width: W * 2 + 16, height: H + 40, channels: 3, background: '#111' } })
    .composite([
      { input: label('REFERENCE (master)'), left: 0, top: 0 },
      { input: label('RENDER ' + renderPath.split(/[\\/]/).pop()), left: W + 16, top: 0 },
      { input: await sharp(REF).resize(W, H).toBuffer(), left: 0, top: 40 },
      { input: await sharp(renderPath).resize(W, H, { fit: 'fill' }).toBuffer(), left: W + 16, top: 40 },
    ])
    .png()
    .toFile(outPath);
}
