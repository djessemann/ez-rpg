// Turning a picture (PNG pixels) into ez-rpg art: shrink art that was saved
// bigger than 1 pixel per pixel, snap colors to a palette, pick the best NES
// colors for an enemy, and cut a tile sheet into tiles. Pure, no DOM: the UI
// hands in { width, height, data } like a canvas ImageData.

import { NES_RGB, NES_ORDER } from "./nes.js";

const BLACK = 0x0f;
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

// A pixel's color as one number, or -1 for see-through.
function keyAt(img, x, y) {
  const i = (y * img.width + x) * 4, d = img.data;
  return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
}

// How many screen pixels wide each art pixel is: the biggest block size that
// every run of same-colored pixels (across and down) is a multiple of.
export function pixelScale(img) {
  let g = 0;
  const runs = (len, at) => {
    let run = 1;
    for (let i = 1; i < len; i++) {
      if (at(i) === at(i - 1)) run++;
      else { g = gcd(g, run); run = 1; if (g === 1) return; }
    }
    g = gcd(g, run);
  };
  for (let y = 0; y < img.height && g !== 1; y++) runs(img.width, (x) => keyAt(img, x, y));
  for (let x = 0; x < img.width && g !== 1; x++) runs(img.height, (y) => keyAt(img, x, y));
  return g || 1;
}

// A picture: { w, h, px } where px holds [r, g, b] per pixel, or null for
// see-through. `s` is the block size; each block's middle pixel is kept.
export function shrink(img, s = 1) {
  const w = Math.floor(img.width / s), h = Math.floor(img.height / s), px = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = keyAt(img, x * s + (s >> 1), y * s + (s >> 1));
      px.push(k < 0 ? null : [k >> 16, (k >> 8) & 255, k & 255]);
    }
  return { w, h, px };
}

// Read a picture at its art size, undoing any scaling. When the picture is
// an exact multiple of the size we want (say 64 px for a 16 px tile), that
// multiple wins: it also catches art whose details are all 2 px or bigger,
// and art that was scaled up with smoothing.
export function readPicture(img, size) {
  let s = pixelScale(img);
  const d = size ? img.width / size : 0;
  if (Number.isInteger(d) && d >= 1 && img.height % d === 0 && (s % d === 0 || s === 1)) s = d;
  return { ...shrink(img, s), scale: s };
}

// For characters and enemies: with no see-through pixels, the top-left
// corner's color is taken as the background and dropped.
export function dropBackground(pic) {
  if (pic.px.some((c) => c === null) || !pic.px.length) return { ...pic, dropped: null };
  const bg = pic.px[0].join();
  return { ...pic, px: pic.px.map((c) => (c && c.join() === bg ? null : c)), dropped: pic.px[0] };
}

// Center the picture in a size x size square: cut off what's outside, leave
// see-through what's missing.
export function fitTo(pic, size) {
  const ox = Math.floor((pic.w - size) / 2), oy = Math.floor((pic.h - size) / 2), px = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sx = x + ox, sy = y + oy;
      px.push(sx >= 0 && sy >= 0 && sx < pic.w && sy < pic.h ? pic.px[sy * pic.w + sx] : null);
    }
  return { w: size, h: size, px, cut: pic.w > size || pic.h > size, small: pic.w < size || pic.h < size };
}

// How far apart two colors look ("redmean" weighting).
export function colorDist([r1, g1, b1], [r2, g2, b2]) {
  const rm = (r1 + r2) / 2, dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

export function nearestNes(rgb, choices = NES_ORDER) {
  let best = choices[0], bd = Infinity;
  for (const c of choices) { const d = colorDist(rgb, NES_RGB[c]); if (d < bd) { bd = d; best = c; } }
  return best;
}

// Snap every pixel to the nearest of pal's colors (NES numbers). `from` is
// the first usable entry (1 for sprites, whose color 0 is see-through).
// See-through pixels become 0. Returns { px: "0123...", err }.
export function snap(pic, pal, from = 0) {
  let px = "", err = 0;
  const rgbs = pal.map((c) => NES_RGB[c & 0x3f]);
  for (const c of pic.px) {
    if (!c) { px += "0"; continue; }
    let best = from, bd = Infinity;
    for (let i = from; i < rgbs.length; i++) { const d = colorDist(c, rgbs[i]); if (d < bd) { bd = d; best = i; } }
    px += best; err += bd;
  }
  return { px, err };
}

// The map palette (0-3) that fits a tile picture best.
export function bestPalette(pic, pals) {
  let best = 0, be = Infinity;
  pals.forEach((pal, i) => { const { err } = snap(pic, pal); if (err < be) { be = err; best = i; } });
  return best;
}

// The 3 NES colors that draw an enemy picture best, over its black
// background: tries every set of 3 among the picture's most-used colors.
export function bestEnemyColors(pic) {
  const hist = new Map();
  for (const c of pic.px) if (c) { const k = c.join(); hist.set(k, (hist.get(k) ?? 0) + 1); }
  const colors = [...hist].map(([k, n]) => ({ rgb: k.split(",").map(Number), n }));
  const black = NES_RGB[BLACK];
  const count = new Map();
  for (const { rgb, n } of colors) {
    const c = nearestNes(rgb);
    if (c !== BLACK) count.set(c, (count.get(c) ?? 0) + n);
  }
  const cands = [...count].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([c]) => c);
  const lum = (c) => { const [r, g, b] = NES_RGB[c]; return r * 299 + g * 587 + b * 114; };
  const order = (set) => set.slice().sort((a, b) => lum(a) - lum(b));
  if (cands.length <= 3) {
    const fill = [0x00, 0x10, 0x30].filter((c) => !cands.includes(c));
    return order([...cands, ...fill].slice(0, 3));
  }
  let best = null, be = Infinity;
  for (let i = 0; i < cands.length; i++)
    for (let j = i + 1; j < cands.length; j++)
      for (let k = j + 1; k < cands.length; k++) {
        const set = [black, NES_RGB[cands[i]], NES_RGB[cands[j]], NES_RGB[cands[k]]];
        let e = 0;
        for (const { rgb, n } of colors) e += n * Math.min(...set.map((s) => colorDist(rgb, s)));
        if (e < be) { be = e; best = [cands[i], cands[j], cands[k]]; }
      }
  return order(best);
}

// Cut a tile sheet into 16x16 tiles, row by row. Each gets the map palette
// that fits it best. Blank cells (all see-through) and repeats, including
// tiles the project already has, are skipped.
export function cutSheet(pic, pals, have = []) {
  const seen = new Set(have.map((t) => t.pal + ":" + t.px));
  const tiles = [];
  let repeats = 0, blank = 0;
  for (let ty = 0; ty + 16 <= pic.h; ty += 16)
    for (let tx = 0; tx + 16 <= pic.w; tx += 16) {
      const cell = { w: 16, h: 16, px: [] };
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) cell.px.push(pic.px[(ty + y) * pic.w + tx + x]);
      if (cell.px.every((c) => c === null)) { blank++; continue; }
      const pal = bestPalette(cell, pals);
      const { px } = snap(cell, pals[pal]);
      const key = pal + ":" + px;
      if (seen.has(key)) { repeats++; continue; }
      seen.add(key);
      tiles.push({ px, pal });
    }
  return { tiles, repeats, blank };
}
