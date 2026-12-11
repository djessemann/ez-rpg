// NES color palette (64 entries, index -> "#rrggbb") and helpers to draw
// project art onto canvases the way the NES will show it.

const HEX = (
  "7C7C7C 0000FC 0000BC 4428BC 940084 A80020 A81000 881400 503000 007800 006800 005800 004058 000000 000000 000000 " +
  "BCBCBC 0078F8 0058F8 6844FC D800CC E40058 F83800 E45C10 AC7C00 00B800 00A800 00A844 008888 000000 000000 000000 " +
  "F8F8F8 3CBCFC 6888FC 9878F8 F878F8 F85898 F87858 FCA044 F8B800 B8F818 58D854 58F898 00E8D8 787878 000000 000000 " +
  "FCFCFC A4E4FC B8B8F8 D8B8F8 F8B8F8 F8A4C0 F0D0B0 FCE0A8 F8D878 D8F878 B8F8B8 B8F8D8 00FCFC F8D8F8 000000 000000"
).split(" ");

export const NES_RGB = HEX.map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
export const nesCss = (i) => "#" + HEX[i & 0x3f];

// The usable NES colors in picker order (like nesprite's): 4 rows, dark to
// pale, each a gray then the 12 hues. No black or gray appears twice.
const GRAY_COL = [0x0f, 0x00, 0x10, 0x30];
export const NES_ORDER = [0, 1, 2, 3].flatMap((r) => [GRAY_COL[r], ...Array.from({ length: 12 }, (_, i) => r * 16 + i + 1)]);

// px: 256-char string of 0-3. pal: 4 NES indices. transparent: skip color 0.
export function drawArt(ctx, px, pal, dx, dy, transparent = false) {
  const img = ctx.getImageData(dx, dy, 16, 16);
  for (let i = 0; i < 256; i++) {
    const v = +px[i];
    if (transparent && v === 0) continue;
    const [r, g, b] = NES_RGB[pal[v] & 0x3f];
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, dx, dy);
}

// sprites: put transparent pixels over what's already on the canvas
export function drawSprite(ctx, px, pal, dx, dy) {
  drawArt(ctx, px, pal, dx, dy, true);
}

export function artCanvas(px, pal, cls = "px", transparentBg = null) {
  const c = document.createElement("canvas");
  c.width = 16; c.height = 16; c.className = cls;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (transparentBg != null) {
    ctx.fillStyle = nesCss(transparentBg);
    ctx.fillRect(0, 0, 16, 16);
    drawSprite(ctx, px, pal, 0, 0);
  } else drawArt(ctx, px, pal, 0, 0);
  return c;
}
