// Contact sheet of screenshots: node scripts/sheet.mjs <dir> <prefix> <out.png> [cols] [cellWidth]
import sharp from 'sharp';
import fs from 'node:fs';
const [dir, prefix, out, cols = '4', cellW = '640'] = process.argv.slice(2);
const files = fs.readdirSync(dir).filter((f) => f.startsWith(prefix + '-') && f.endsWith('.png')).sort();
const C = +cols, W = +cellW;
const meta = await sharp(`${dir}/${files[0]}`).metadata();
const H = Math.round((meta.height / meta.width) * W);
const rows = Math.ceil(files.length / C);
const comps = await Promise.all(files.map(async (f, i) => ({ input: await sharp(`${dir}/${f}`).resize(W, H, { fit: 'fill' }).toBuffer(), left: (i % C) * (W + 8), top: Math.floor(i / C) * (H + 8) })));
await sharp({ create: { width: C * (W + 8), height: rows * (H + 8), channels: 3, background: '#555' } }).composite(comps).png().toFile(out);
console.log(out, files.length);
