// PNG import: shrinking scaled-up art, snapping colors, an enemy's best
// colors, cutting a tile sheet. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { NES_RGB } from "../src/core/nes.js";
import { pixelScale, readPicture, dropBackground, fitTo, snap, bestPalette, bestEnemyColors, cutSheet } from "../src/core/picture.js";
import { createHistory, record, undo, redo } from "../src/core/history.js";

// An ImageData-like picture from rows of color numbers (-1 = see-through),
// each pixel drawn s x s.
function image(rows, colors, s = 1) {
  const h = rows.length * s, w = rows[0].length * s, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = rows[Math.floor(y / s)][Math.floor(x / s)], i = (y * w + x) * 4;
      if (v < 0) continue;
      data.set([...colors[v], 255], i);
    }
  return { width: w, height: h, data };
}
const tileRows = (f) => Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => f(x, y)));
const pal = [0x0f, 0x16, 0x27, 0x30];
const rgb = pal.map((c) => NES_RGB[c]);
const art = tileRows((x, y) => (x + y * 3) % 4);
const artPx = art.flat().join("");

test("art saved at 4x is shrunk back to 1 pixel per pixel", () => {
  const img = image(art, rgb, 4);
  assert.equal(pixelScale(img), 4);
  const pic = readPicture(img, 16);
  assert.equal(pic.w, 16);
  assert.equal(snap(pic, pal).px, artPx);
});

test("colors snap to the nearest palette color", () => {
  const off = rgb.map(([r, g, b]) => [Math.min(255, r + 9), Math.max(0, g - 7), b]);
  const pic = readPicture(image(art, off, 2), 16);
  assert.equal(snap(pic, pal).px, artPx);
  assert.equal(bestPalette(pic, [[0x0f, 0x01, 0x02, 0x03], pal, [0x0f, 0x2a, 0x1a, 0x0a]]), 1);
});

test("a big picture of the right shape is shrunk to fit", () => {
  // art made of 2x2 blocks, saved at 2x: 32 px asked for at 16 is shrunk by 2
  const img = image(tileRows((x, y) => ((x >> 1) + (y >> 1)) % 2 ? 0 : 3).map((r, y) => r), rgb, 2);
  const pic = readPicture(img, 16);
  assert.equal(pic.w, 16);
});

test("characters: the corner color is the background when nothing is see-through", () => {
  const rows = tileRows((x, y) => (x > 3 && x < 12 && y > 3 && y < 12 ? 1 : 3));
  const pic = dropBackground(readPicture(image(rows, rgb), 16));
  assert.deepEqual(pic.dropped, rgb[3]);
  const out = snap(pic, [0x0f, 0x0f, 0x16, 0x30], 1).px;
  assert.equal(out[0], "0");
  assert.equal(out[5 * 16 + 5], "2");
});

test("fitTo centers a picture, cutting or leaving space", () => {
  const pic = readPicture(image(tileRows(() => 1), rgb), 16);
  const big = fitTo(pic, 48);
  assert.equal(big.px.length, 48 * 48);
  assert.ok(big.small && !big.cut);
  assert.equal(big.px[0], null);
  assert.deepEqual(big.px[24 * 48 + 24], rgb[1]);
  assert.ok(fitTo(readPicture(image(Array.from({ length: 60 }, (_, y) => Array.from({ length: 60 }, (_, x) => (x ^ y) & 1)), rgb), 48), 48).cut);
});

test("an enemy's best 3 colors are the ones it's drawn with", () => {
  const cols = [NES_RGB[0x0f], NES_RGB[0x1a], NES_RGB[0x2a], NES_RGB[0x30]];
  const rows = Array.from({ length: 48 }, (_, y) => Array.from({ length: 48 }, (_, x) => (x * y) % 4));
  const got = bestEnemyColors(readPicture(image(rows, cols), 48));
  assert.deepEqual(got.slice().sort(), [0x1a, 0x2a, 0x30].sort());
  // near colors still find them; more than 3 colors keeps the most used
  const many = [...cols, NES_RGB[0x16]];
  const rows2 = rows.map((r, y) => r.map((v, x) => (x === 0 && y === 0 ? 4 : v)));
  assert.deepEqual(bestEnemyColors(readPicture(image(rows2, many), 48)).slice().sort(), [0x1a, 0x2a, 0x30].sort());
});

test("a tile sheet is cut into tiles, skipping blanks and repeats", () => {
  const a = tileRows((x, y) => (x + y) % 4), b = tileRows((x) => (x < 8 ? 1 : 2));
  const blank = tileRows(() => -1);
  const sheetRows = [];
  for (let y = 0; y < 16; y++) sheetRows.push([...a[y], ...b[y], ...a[y]]);
  for (let y = 0; y < 16; y++) sheetRows.push([...blank[y], ...b[y], ...blank[y]]);
  const pic = readPicture(image(sheetRows, rgb, 3));
  assert.equal(pic.w, 48);
  const pals = [[0x0f, 0x01, 0x02, 0x03], pal, pal, pal];
  const cut = cutSheet(pic, pals, [{ pal: 1, px: b.flat().join("") }]);
  assert.equal(cut.tiles.length, 1);           // only "a" is new
  assert.equal(cut.tiles[0].px, a.flat().join(""));
  assert.equal(cut.tiles[0].pal, 1);
  assert.equal(cut.repeats, 3);
  assert.equal(cut.blank, 2);
});

test("one undo step can change a picture and its colors together", () => {
  const e = { px: "0000", pal: [1, 2, 3] }, h = createHistory(), p = { enemies: [e] };
  assert.ok(record(h, { list: "enemies", owner: e, obj: e, key: "px", before: e.px, after: "1111",
    also: [{ obj: e, key: "pal", before: e.pal, after: [4, 5, 6] }], where: {} }));
  e.px = "1111"; e.pal = [4, 5, 6];
  undo(h, p);
  assert.equal(e.px, "0000");
  assert.deepEqual(e.pal, [1, 2, 3]);
  redo(h, p);
  assert.deepEqual(e.pal, [4, 5, 6]);
});
