// Composes the Open Graph image from the baked stills and the vector wordmark.
import sharp from 'sharp';
import fs from 'node:fs';
fs.mkdirSync('public/og', { recursive: true });
const word = fs.readFileSync('src/assets/brand/ironbow-wordmark.svg', 'utf8').replace(/currentColor/g, '#EEE7DC');
const wordPng = await sharp(Buffer.from(word)).resize({ width: 420 }).png().toBuffer();
const bottles = await sharp('public/stills/full-spectrum.webp').resize({ width: 760 }).png().toBuffer();
const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#1C0B3A"/><stop offset=".25" stop-color="#5B2A86"/><stop offset=".45" stop-color="#A3246E"/><stop offset=".62" stop-color="#E0412B"/><stop offset=".8" stop-color="#F2A01E"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>
  <radialGradient id="r" cx=".72" cy=".55" r=".5"><stop offset="0" stop-color="#2a1146"/><stop offset="1" stop-color="#0B0713"/></radialGradient></defs>
  <rect width="1200" height="630" fill="url(#r)"/>
  <rect x="64" y="540" width="380" height="6" fill="url(#g)"/>
  <text x="64" y="250" font-family="Georgia, serif" font-size="46" fill="#EEE7DC">Every sauce has</text>
  <text x="64" y="306" font-family="Georgia, serif" font-size="46" fill="#EEE7DC">a heat signature.</text>
  <text x="64" y="380" font-family="monospace" font-size="16" letter-spacing="3" fill="#B3A99F">SMALL-BATCH HOT SAUCE / 18° TO 99°</text>
  <text x="64" y="590" font-family="monospace" font-size="14" letter-spacing="2" fill="#8F857B">CONCEPT PROJECT BY ADROCITY STUDIOS</text>
</svg>`);
await sharp(text)
  .composite([
    { input: wordPng, left: 64, top: 110 },
    { input: bottles, left: 440, top: 150 },
  ])
  .jpeg({ quality: 86 })
  .toFile('public/og/ironbow.jpg');
console.log('public/og/ironbow.jpg');
