import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace, type WebGLRenderer } from 'three';
import type { Sauce } from '../../../data/products';
import { sampleIronbow } from '../ironbow';
import { mulberry32, makeField } from '../../signature';
import wordmarkSvg from '../../../assets/brand/ironbow-wordmark.svg?raw';
import markSvg from '../../../assets/brand/ironbow-mark-small.svg?raw';

/**
 * Label artwork, drawn at runtime per sauce.
 *
 * The layout is painted twice through the same code: once in colour, once as a packed
 * "mask" where R = bump height, G = roughness, B = metalness (three.js reads roughness from
 * G and metalness from B). That keeps paper matte, ink slightly glossy and the copper foil
 * genuinely metallic, all from one draw routine.
 */

type Pass = 'color' | 'mask';
type Ink = 'paper' | 'ink' | 'soft' | 'foil' | 'level' | 'art';

const PAPER = '#E3D9C2';
const INK = '#2A1A14';
const FOIL = '#C98A55';

const MASK: Record<Ink, string> = {
  // r = height, g = roughness, b = metalness
  paper: 'rgb(255, 235, 0)',
  ink: 'rgb(150, 140, 0)',
  soft: 'rgb(200, 190, 0)',
  foil: 'rgb(120, 70, 255)',
  level: 'rgb(170, 150, 0)',
  art: 'rgb(185, 165, 0)',
};

function pathFromSvg(svg: string) {
  const d = /\sd="([^"]+)"/.exec(svg)![1];
  const vb = /viewBox="([^"]+)"/.exec(svg)![1].split(/\s+/).map(Number);
  return { path: new Path2D(d), vb };
}

let wordmark: ReturnType<typeof pathFromSvg> | null = null;
let mark: ReturnType<typeof pathFromSvg> | null = null;

export async function ensureLabelFonts() {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([
    document.fonts.load('300 100px Kalnia'),
    document.fonts.load('700 100px Kalnia'),
    document.fonts.load('500 20px "Martian Mono"'),
    document.fonts.load('400 20px "Host Grotesk"'),
  ]).catch(() => {});
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

function paintLabel(ctx: CanvasRenderingContext2D, W: number, H: number, s: Sauce, pass: Pass) {
  // Layout matched to the master product shot. Design unit: label height = 1000 units.
  // The label wraps 300 degrees; u = 0.5 faces the camera, side panels sit beyond +-60 degrees.
  const fu = H / 1000;
  const deg = W / 300;
  const cx = W / 2;
  const isWhite = s.level === 5;
  const RULE = isWhite ? INK : s.wax;
  const fill = (k: Ink, colour?: string) => {
    ctx.fillStyle = pass === 'mask' ? MASK[k] : (colour ?? (k === 'paper' ? PAPER : k === 'foil' ? FOIL : INK));
  };
  const stroke = (k: Ink) => {
    ctx.strokeStyle = pass === 'mask' ? MASK[k] : INK;
  };
  const mono = (px: number, w = 500) => `${w} ${px * fu}px "Martian Mono", monospace`;
  const ls = (v: number) => ((ctx as any).letterSpacing = `${v * fu}px`);
  ctx.textBaseline = 'alphabetic';

  // paper, with fibres (colour) or tooth (height)
  fill('paper');
  ctx.fillRect(0, 0, W, H);
  const rnd = mulberry32(s.seed + 5);
  if (pass === 'color') {
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * W, y = rnd() * H, l = (4 + rnd() * 18) * (W / 4096), a = rnd() * Math.PI;
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(120,96,70,0.06)' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.1 * (W / 4096);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = `rgb(${200 + Math.floor(rnd() * 55)}, 235, 0)`;
      ctx.fillRect(rnd() * W, rnd() * H, 1.6 * fu, 1.6 * fu);
    }
  }

  // full-bleed rules top and bottom
  fill('level', RULE);
  ctx.fillRect(0, 0, W, H * 0.026);
  ctx.fillRect(0, H * 0.972, W, H * 0.028);

  // eyebrow
  fill('ink');
  ctx.textAlign = 'center';
  ctx.font = mono(15);
  ls(4);
  ctx.fillText('SMALL-BATCH FERMENTED HOT SAUCE', cx, H * 0.075);

  // wordmark
  if (wordmark) {
    const ww = 400 * fu;
    const sc = ww / wordmark.vb[2];
    ctx.save();
    ctx.translate(cx - ww / 2, H * 0.104);
    ctx.scale(sc, sc);
    ctx.translate(-wordmark.vb[0], -wordmark.vb[1]);
    fill('ink');
    ctx.fill(wordmark.path, 'evenodd');
    ctx.restore();
  }

  // heat signature: soft, continuous, no contour lines (as printed on the master)
  const R = 172 * fu;
  const sigX = cx - 12 * fu;
  const sigY = H * 0.47;
  if (pass === 'color') {
    const f = makeField(s.seed, s.level);
    const n = 72;
    const sm = document.createElement('canvas');
    sm.width = sm.height = n;
    const sctx = sm.getContext('2d')!;
    const img = sctx.createImageData(n, n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = Math.min(1, f(0.5 + (i / n - 0.5) * 0.92, 0.5 + (j / n - 0.5) * 1.12) * 1.08);
        const [r, g, b] = sampleIronbow(v);
        const o = (j * n + i) * 4;
        img.data[o] = r * 255;
        img.data[o + 1] = g * 255;
        img.data[o + 2] = b * 255;
        img.data[o + 3] = 255;
      }
    sctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(sigX, sigY, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // a low-res field scaled up is naturally soft, the way a thermal print looks
    ctx.drawImage(sm, sigX - R * 1.05, sigY - R * 1.05, R * 2.1, R * 2.1);
    for (let i = 0; i < 7000; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},0.05)`;
      ctx.fillRect(sigX - R + rnd() * 2 * R, sigY - R + rnd() * 2 * R, 1.5 * fu, 1.5 * fu);
    }
    ctx.restore();
  } else {
    fill('art');
    ctx.beginPath();
    ctx.arc(sigX, sigY, R, 0, Math.PI * 2);
    ctx.fill();
  }
  // ring, ticks, crosshair arms
  stroke('ink');
  ctx.lineWidth = 3 * fu;
  ctx.beginPath();
  ctx.arc(sigX, sigY, R + 4 * fu, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.4 * fu;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const l = i % 6 === 0 ? 22 : 9;
    ctx.beginPath();
    ctx.moveTo(sigX + Math.cos(a) * (R + 8 * fu), sigY + Math.sin(a) * (R + 8 * fu));
    ctx.lineTo(sigX + Math.cos(a) * (R + (8 + l) * fu), sigY + Math.sin(a) * (R + (8 + l) * fu));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(sigX - R - 70 * fu, sigY);
  ctx.lineTo(sigX - R - 22 * fu, sigY);
  ctx.moveTo(sigX + R + 22 * fu, sigY);
  ctx.lineTo(sigX + R + 70 * fu, sigY);
  ctx.stroke();

  // reading tag, top left of the lens
  fill('ink');
  ctx.textAlign = 'left';
  ctx.font = mono(12);
  ls(1.5);
  ctx.fillText('READING', sigX - R - 90 * fu, sigY - R * 0.82);
  ctx.fillText(`No. ${s.no}`, sigX - R - 90 * fu, sigY - R * 0.82 + 18 * fu);

  // the reading, bold, bottom right of the lens
  ctx.font = `700 ${76 * fu}px Kalnia, serif`;
  ls(-2);
  ctx.fillText(`${s.reading}°`, sigX + R * 0.84, sigY + R * 1.04);

  // name
  ctx.textAlign = 'center';
  ctx.font = `300 ${110 * fu}px Kalnia, serif`;
  ls(-2);
  ctx.fillText(s.name, cx, H * 0.845);

  // leads, three across
  ctx.font = mono(11.5);
  ls(1.6);
  const leads = s.leads.slice(0, 3).map((l) => l.toUpperCase());
  [-1, 0, 1].forEach((k, i) => ctx.fillText(leads[i], cx + k * 205 * fu, H * 0.9));

  // bottom row: volume, five-step scale, Scoville
  const rowY = H * 0.945;
  ctx.textAlign = 'left';
  ctx.fillText('150 ML', cx - 290 * fu, rowY);
  ctx.textAlign = 'right';
  ctx.fillText(`EST. ${s.shu} SHU`, cx + 290 * fu, rowY);
  const sw = 22 * fu;
  const gap = 5 * fu;
  const sx = cx - (5 * sw + 4 * gap) / 2;
  for (let i = 0; i < 5; i++) {
    if (i < s.level) {
      const [r, g, b] = sampleIronbow(0.3 + i * 0.165);
      fill('level', `rgb(${r * 255},${g * 255},${b * 255})`);
      ctx.fillRect(sx + i * (sw + gap), rowY - 11 * fu, sw, 11 * fu);
    }
    stroke('ink');
    ctx.lineWidth = 2 * fu;
    ctx.strokeRect(sx + i * (sw + gap), rowY - 11 * fu, sw, 11 * fu);
  }

  // side panels
  fill('ink');
  const rl = cx - 60 * deg;
  const rr = cx + 60 * deg;
  ctx.fillRect(rl, H * 0.06, 2 * fu, H * 0.88);
  ctx.fillRect(rr, H * 0.06, 2 * fu, H * 0.88);
  const para = (title: string, body: string, x: number, y: number, w: number) => {
    ctx.textAlign = 'left';
    ctx.font = mono(11, 700);
    ls(1.5);
    ctx.fillText(title, x, y);
    ctx.font = `400 ${15 * fu}px "Host Grotesk", sans-serif`;
    ls(0);
    return wrap(ctx, body, x, y + 24 * fu, w, 19 * fu) + 17 * fu;
  };
  let y = para('INGREDIENTS', s.ingredients, rr + 24 * fu, H * 0.12, 280 * fu);
  y = para(
    'THE READING',
    `Every batch is read with a thermal camera before bottling. ${s.name} reads ${s.reading}° on our scale, point ${s.level} of 5.`,
    rr + 24 * fu,
    y,
    280 * fu,
  );
  const br = mulberry32(s.seed + 99);
  let bx = rr + 24 * fu;
  while (bx < rr + 230 * fu) {
    const bw = (br() > 0.6 ? 5 : 2.2) * fu;
    ctx.fillRect(bx, y, bw, 64 * fu);
    bx += bw + (br() > 0.5 ? 4 : 2.2) * fu;
  }
  ctx.font = mono(10);
  ls(1.2);
  ctx.fillText(`BATCH ${String(s.seed * 7).padStart(3, '0')}  /  150 ML`, rr + 24 * fu, y + 88 * fu);
  ctx.fillText('CONCEPT PRODUCT. NOT FOR SALE.', rr + 24 * fu, y + 106 * fu);
  y = para('KEEP', 'Shake well. Refrigerate after opening and use within three months.', rl - 310 * fu, H * 0.12, 280 * fu);
  para('TRY IT WITH', s.pairings.join(', ') + '.', rl - 310 * fu, y, 280 * fu);
  if (mark) {
    const mw = 64 * fu;
    const sc = mw / mark.vb[2];
    ctx.save();
    ctx.translate(rl - 310 * fu, H * 0.62);
    ctx.scale(sc, sc);
    ctx.fill(mark.path, 'evenodd');
    ctx.restore();
  }
  ls(0);
}

function paintBand(ctx: CanvasRenderingContext2D, W: number, H: number, s: Sauce, pass: Pass) {
  // As on the master: a printed band in the seal colour, the reading centred at the front.
  const isWhite = s.level === 5;
  ctx.fillStyle = pass === 'mask' ? MASK.level : isWhite ? PAPER : s.wax;
  ctx.fillRect(0, 0, W, H);
  if (pass === 'color') {
    ctx.fillStyle = 'rgba(60,15,8,0.22)';
    ctx.fillRect(0, 0, W, H * 0.05);
    ctx.fillRect(0, H * 0.95, W, H * 0.05);
  }
  ctx.fillStyle = pass === 'mask' ? MASK.ink : INK;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = `500 ${H * 0.5}px "Martian Mono", monospace`;
  (ctx as any).letterSpacing = `${H * 0.12}px`;
  for (const x of [0, 0.5, 1]) ctx.fillText(`${s.reading}°`, W * x, H * 0.54);
  ctx.beginPath();
  ctx.arc(W * 0.5 - H * 1.05, H * 0.54, H * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `500 ${H * 0.3}px "Martian Mono", monospace`;
  (ctx as any).letterSpacing = `${H * 0.07}px`;
  ctx.fillText(s.name.toUpperCase(), W * 0.25, H * 0.54);
  ctx.fillText(s.name.toUpperCase(), W * 0.75, H * 0.54);
  (ctx as any).letterSpacing = '0px';
}

function toTexture(cv: HTMLCanvasElement, renderer: WebGLRenderer, srgb: boolean) {
  const t = new CanvasTexture(cv);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

export function buildLabelTextures(s: Sauce, renderer: WebGLRenderer, width = 2048) {
  if (!wordmark) wordmark = pathFromSvg(wordmarkSvg);
  if (!mark) mark = pathFromSvg(markSvg);
  const H = Math.round(width / 1.83);
  const mk = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const color = mk(width, H);
  const mask = mk(width, H);
  paintLabel(color.getContext('2d')!, width, H, s, 'color');
  paintLabel(mask.getContext('2d')!, width, H, s, 'mask');
  const bw = width;
  const bh = Math.round(bw / 14.3);
  const bandC = mk(bw, bh);
  const bandM = mk(bw, bh);
  paintBand(bandC.getContext('2d')!, bw, bh, s, 'color');
  paintBand(bandM.getContext('2d')!, bw, bh, s, 'mask');
  return {
    label: toTexture(color, renderer, true),
    labelMask: toTexture(mask, renderer, false),
    band: toTexture(bandC, renderer, true),
    bandMask: toTexture(bandM, renderer, false),
  };
}
