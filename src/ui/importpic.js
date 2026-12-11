// Bring in a PNG as a map tile, a character frame, an enemy picture, or a
// sheet of map tiles. Always shows a preview first; nothing changes until you
// tap the button. The picture work itself is in src/core/picture.js.
import { h, seg, alertBox, customBox } from "./dom.js";
import { NES_RGB } from "../core/nes.js";
import { readPicture, dropBackground, fitTo, snap, bestPalette, bestEnemyColors, cutSheet } from "../core/picture.js";
import { LIMITS, enemySize, tileBudget, tileBudgetSays, enemyBudget, enemyBudgetSays } from "../core/export.js";

const MAX_SIDE = 2048;

// Budget checks for a change before it's kept: the words to show if it would
// pass a limit, or null. Used by drawing strokes and by imports.
export function tilesOver(p, t, px, pal = t.pal) {
  const tiles = p.tiles.map((x) => (x === t ? { ...x, px, pal } : x));
  const b = tileBudget(tiles);
  return b.used > b.max ? tileBudgetSays(tiles, b) : null;
}
export function enemyOver(p, e, px) {
  const q = { ...p, enemies: p.enemies.map((x) => (x === e ? { ...x, px } : x)) };
  const b = enemyBudget(q, p.enemies.indexOf(e));
  return b.worst > b.max ? enemyBudgetSays(b) : null;
}

// Ask for a picture file. Resolves to ImageData-like pixels, or null.
export function pickPicture() {
  return new Promise((resolve) => {
    const input = h("input", { type: "file", accept: "image/png,image/gif,image/*", style: "display:none" });
    input.addEventListener("change", async () => {
      const f = input.files[0];
      input.remove();
      if (!f) return resolve(null);
      try {
        const bmp = await createImageBitmap(f);
        if (bmp.width > MAX_SIDE || bmp.height > MAX_SIDE) {
          await alertBox(`That picture is ${bmp.width}x${bmp.height}. Use pixel art no bigger than ${MAX_SIDE}x${MAX_SIDE}.`);
          return resolve(null);
        }
        const c = h("canvas", { width: bmp.width, height: bmp.height });
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bmp, 0, 0);
        resolve(ctx.getImageData(0, 0, bmp.width, bmp.height));
      } catch {
        await alertBox(`Couldn't read "${f.name}". Use a PNG or GIF picture.`);
        resolve(null);
      }
    });
    document.body.append(input);
    input.click();
  });
}

// Art (a string of 0-3, size x size) drawn on a canvas, shown `zoom` times
// bigger. Color 0 shows as `bg` when given (see-through), else as pal[0].
export function artPreview(px, size, pal, zoom, bg = null) {
  const c = h("canvas", { class: "px", width: size, height: size, style: `width:${size * zoom}px;height:${size * zoom}px;border:1px solid var(--soft)` });
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = +px[i];
    const [r, g, b] = NES_RGB[(v === 0 && bg != null ? bg : pal[v]) & 0x3f];
    img.data.set([r, g, b, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// What happened to the picture, in plain words.
function notes(pic, fit, size, what) {
  const out = [];
  if (pic.scale > 1) out.push(`It was drawn ${pic.scale} times bigger, so it was shrunk back.`);
  if (fit.cut) out.push(`It's ${pic.w}x${pic.h}, bigger than ${size}x${size}, so only the middle is kept.`);
  else if (fit.small) out.push(`It's ${pic.w}x${pic.h}, so it sits in the middle of the ${size}x${size} ${what}.`);
  if (pic.dropped) out.push("Its background color (the top-left corner's) is left empty.");
  return out;
}

// The preview box: before and after side by side, what happened, and an
// optional choice (like which colors) that redraws the "after" picture.
async function preview({ title, before, choice, draw, okLabel = "replace" }) {
  const after = h("div", {}), info = h("div", {});
  let value = choice?.value;
  const show = () => {
    const r = draw(value);
    after.replaceChildren(r.after);
    info.replaceChildren(...r.notes.map((n) => h("p", { class: "hint", style: "margin:8px 0 0" }, n)));
  };
  const body = h("div", {},
    h("p", { style: "margin:0 0 10px" }, title),
    choice && h("div", { class: "row", style: "margin-bottom:10px" }, choice.label,
      (function pick() {
        const s = seg(choice.options, value, (v) => { value = v; s.replaceWith(pick()); show(); });
        return s;
      })()),
    h("div", { class: "row", style: "align-items:flex-start;gap:12px" },
      h("div", {}, h("div", { class: "hint" }, "now"), before),
      h("div", {}, h("div", { class: "hint" }, "after"), after)),
    info);
  show();
  return (await customBox(body, okLabel)) ? { value } : null;
}

// ---- the four kinds ----

export async function importTile(app, t, done) {
  const img = await pickPicture();
  if (!img) return;
  const p = app.project, pals = p.palettes.bg;
  const pic = readPicture(img, 16), fit = fitTo(pic, 16);
  const best = bestPalette(fit, pals);
  const r = await preview({
    title: `Replace "${t.name}" with this picture?`,
    before: artPreview(t.px, 16, pals[t.pal], 4),
    choice: { label: "palette", value: best, options: pals.map((_, i) => [i, `${i + 1}${i === best ? " best" : ""}`]) },
    draw: (pi) => ({ after: artPreview(snap(fit, pals[pi]).px, 16, pals[pi], 4),
      notes: [...notes(pic, fit, 16, "tile"), "Each color becomes the closest one in the palette."] }),
  });
  if (!r) return;
  const px = snap(fit, pals[r.value]).px;
  const over = tilesOver(p, t, px);
  if (over) return alertBox(over);
  if (app.record({ list: "tiles", owner: t, obj: t, key: "px", before: t.px, after: px,
    also: [{ obj: t, key: "pal", before: t.pal, after: r.value }], where: { tab: "art" } })) { t.px = px; t.pal = r.value; }
  done();
}

export async function importFrame(app, ch, dir, frame, setFrames) {
  const img = await pickPicture();
  if (!img) return;
  const pal = app.project.palettes.spr[ch.pal];
  const pic = dropBackground(readPicture(img, 16)), fit = fitTo(pic, 16);
  const px = snap(fit, pal, 1).px;
  const r = await preview({
    title: `Replace ${dir} step ${frame + 1} of "${ch.name}" with this picture?`,
    before: artPreview(ch.frames[dir][frame], 16, pal, 4, 0x0f),
    draw: () => ({ after: artPreview(px, 16, pal, 4, 0x0f),
      notes: [...notes(pic, fit, 16, "frame"), "Each color becomes the closest one in the character's palette."] }),
  });
  if (!r) return;
  const next = ch.frames[dir].slice(); next[frame] = px;
  setFrames(dir, next, frame);
}

export async function importEnemy(app, e, done) {
  const img = await pickPicture();
  if (!img) return;
  const size = enemySize(e);
  const pic = dropBackground(readPicture(img, size)), fit = fitTo(pic, size);
  const own = bestEnemyColors(fit);
  const pal = (which) => [0x0f, ...(which === "own" ? own : e.pal)];
  const zoom = size > 48 ? 2 : 3;
  const r = await preview({
    title: `Replace "${e.name}" with this picture?`,
    before: artPreview(e.px, size, pal("keep"), zoom),
    choice: { label: "colors", value: "own", options: [["own", "its own"], ["keep", "keep these"]] },
    draw: (which) => ({ after: artPreview(snap(fit, pal(which)).px, size, pal(which), zoom),
      notes: [...notes(pic, fit, size, "picture"),
        which === "own" ? "Uses the 3 NES colors closest to the picture's own, plus black." : "Each color becomes the closest of this enemy's colors.",
        ...(fit.cut && e.size === "small" && pic.w <= LIMITS.bigEnemy && pic.h <= LIMITS.bigEnemy ? ["Make the enemy big first to fit all of it."] : [])] }),
  });
  if (!r) return;
  const colors = pal(r.value), px = snap(fit, colors).px;
  const over = enemyOver(app.project, e, px);
  if (over) return alertBox(over);
  if (app.record({ list: "enemies", owner: e, obj: e, key: "px", before: e.px, after: px,
    also: [{ obj: e, key: "pal", before: e.pal, after: colors.slice(1) }], where: { tab: "enemies" } })) { e.px = px; e.pal = colors.slice(1); }
  done();
}

export async function importSheet(app, done) {
  const img = await pickPicture();
  if (!img) return;
  const p = app.project, pals = p.palettes.bg;
  const pic = readPicture(img);
  if (pic.w < 16 || pic.h < 16) return alertBox(`That picture is ${pic.w}x${pic.h} after shrinking. A tile sheet needs 16x16 tiles side by side.`);
  const cut = cutSheet(pic, pals, p.tiles);
  const room = LIMITS.tiles - p.tiles.length;
  const add = [], all = p.tiles.slice();
  let noPieces = 0;
  for (const t of cut.tiles.slice(0, room)) {
    const next = [...all, t];
    if (tileBudget(next).used > LIMITS.pieces) { noPieces++; continue; }
    all.push(t); add.push(t);
  }
  const info = [
    pic.scale > 1 && `It was drawn ${pic.scale} times bigger, so it was shrunk back.`,
    (pic.w % 16 || pic.h % 16) && `It's ${pic.w}x${pic.h}; the edges that don't make a whole 16x16 tile are left out.`,
    cut.repeats && `${cut.repeats} repeated ${cut.repeats === 1 ? "tile is" : "tiles are"} skipped (including ones you already have).`,
    cut.blank && `${cut.blank} empty ${cut.blank === 1 ? "spot is" : "spots are"} skipped.`,
    cut.tiles.length > room && `${cut.tiles.length - room} more ${cut.tiles.length - room === 1 ? "doesn't" : "don't"} fit: the limit is ${LIMITS.tiles} tiles.`,
    noPieces && `${noPieces} more ${noPieces === 1 ? "doesn't" : "don't"} fit: map tiles can use ${LIMITS.pieces} different 8x8 pieces in all.`,
    "Each tile gets the map palette that fits it best.",
  ].filter(Boolean);
  if (!add.length) return alertBox(!room ? `The limit is ${LIMITS.tiles} tiles.` : (noPieces ? "None of those tiles fit. " : "No new tiles in that picture. ") + info.slice(0, -1).join(" "));
  const body = h("div", {},
    h("p", { style: "margin:0 0 10px" }, `Add ${add.length} new ${add.length === 1 ? "tile" : "tiles"}?`),
    h("div", { class: "row", style: "gap:4px" }, add.map((t) => artPreview(t.px, 16, pals[t.pal], 2))),
    info.map((n) => h("p", { class: "hint", style: "margin:8px 0 0" }, n)));
  if (!(await customBox(body, `add ${add.length}`))) return;
  for (const t of add) p.tiles.push({ name: `tile ${p.tiles.length + 1}`, pal: t.pal, solid: false, px: t.px });
  done(p.tiles.length - 1);
}
