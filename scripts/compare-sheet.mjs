// Before / after pairs: node scripts/compare-sheet.mjs <beforeDir> <afterDir> <out.png> [cellWidth] [files...]
// Puts each file from beforeDir next to the file of the same name in afterDir, one pair per row,
// with a small BEFORE / AFTER label on each.
import sharp from 'sharp';
import fs from 'node:fs';

const [bDir, aDir, out, cw = '720', ...only] = process.argv.slice(2);
const W = +cw;
const names = (only.length ? only : fs.readdirSync(bDir).filter((f) => f.endsWith('.png') && !f.startsWith('_') && fs.existsSync(`${aDir}/${f}`))).sort();
const label = (t) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="30"><rect width="120" height="30" fill="${t === 'AFTER' ? '#e0412b' : '#16110f'}"/><text x="60" y="20" font-family="monospace" font-size="14" font-weight="700" fill="#fff" text-anchor="middle" letter-spacing="2">${t}</text></svg>`,
  );
const rows = [];
for (const n of names) {
  const m = await sharp(`${bDir}/${n}`).metadata();
  const H = Math.round((m.height / m.width) * W);
  rows.push({ n, H });
}
const height = rows.reduce((s, r) => s + r.H + 12, 0);
const comps = [];
let y = 0;
for (const { n, H } of rows) {
  comps.push({ input: await sharp(`${bDir}/${n}`).resize(W, H, { fit: 'fill' }).toBuffer(), left: 0, top: y });
  comps.push({ input: label('BEFORE'), left: 8, top: y + 8 });
  comps.push({ input: await sharp(`${aDir}/${n}`).resize(W, H, { fit: 'fill' }).toBuffer(), left: W + 12, top: y });
  comps.push({ input: label('AFTER'), left: W + 20, top: y + 8 });
  y += H + 12;
}
await sharp({ create: { width: W * 2 + 12, height: Math.max(1, height), channels: 3, background: '#444' } }).composite(comps).png().toFile(out);
console.log(out, rows.length);
