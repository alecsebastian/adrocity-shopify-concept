// Photographic finish: slight lens softness, film grain, gentle vignette.
// node study/bottle/post.mjs <in.png> <out.png>
import sharp from 'sharp';

const [inp, out] = process.argv.slice(2);
const { width: W, height: H } = await sharp(inp).metadata();
const grain = Buffer.alloc(W * H * 4);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < W * H; i++) {
  const v = 128 + (rnd() - 0.5) * 14;
  grain[i * 4] = grain[i * 4 + 1] = grain[i * 4 + 2] = v;
  grain[i * 4 + 3] = 255;
}
const vignette = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><radialGradient id="v" cx="50%" cy="46%" r="75%"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#3a2c1c" stop-opacity="0.16"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#v)"/></svg>`,
);
const g = await sharp(grain, { raw: { width: W, height: H, channels: 4 } }).blur(0.45).png().toBuffer();
await sharp(inp)
  .blur(0.55)
  .composite([
    { input: g, blend: 'overlay' },
    { input: vignette, blend: 'over' },
  ])
  .png()
  .toFile(out);
console.log(out);
