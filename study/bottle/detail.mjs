// node study/bottle/detail.mjs <render.png> <out.png> left top width height   (coords in master pixels)
import sharp from 'sharp';
const [ren, out, l, t, w, h] = process.argv.slice(2);
const box = { left: +l, top: +t, width: +w, height: +h };
const a = await sharp('references/bottle/red-shift-front.png').extract(box).resize(box.width * 2).toBuffer();
const full = await sharp(ren).resize(896, 1200, { fit: 'fill' }).png().toBuffer();
const b = await sharp(full).extract(box).resize(box.width * 2).toBuffer();
await sharp({ create: { width: box.width * 4 + 10, height: box.height * 2, channels: 3, background: '#111' } })
  .composite([{ input: a, left: 0, top: 0 }, { input: b, left: box.width * 2 + 10, top: 0 }])
  .png()
  .toFile(out);
