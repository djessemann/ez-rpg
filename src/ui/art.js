// Art tab: draw map tiles and characters, and pick palettes.
// NES rules are built in: every tile and character uses one 4-color palette.
import { h, select, seg, split } from "./dom.js";
import { NES_RGB, nesCss, artCanvas } from "../core/nes.js";
import { LIMITS, DIRS, mapLooks } from "../core/export.js";
import { EMPTY_ART, blankChar, removeTile, removeChar, mirrorArt, clone } from "../core/project.js";
import { undoButtons } from "./undo.js";

export function renderArtTab(root, app) {
  const v = app.view;
  root.append(h("div", { style: "margin-bottom:14px" },
    seg([["tiles", "map tiles"], ["chars", "characters"], ["pals", "palettes"]], v.artKind, (k) => { v.artKind = k; app.render(); })));
  const [stage, side] = split(root, v.artKind !== "pals");
  if (v.artKind === "tiles") tilesPanel(stage, side, app);
  else if (v.artKind === "chars") charsPanel(stage, side, app);
  else palettesPanel(stage, side, app);
}

// ---------- shared pixel editor ----------
function pixelEditor({ px, pal, transparent, color, onChange }) {
  const S = 16;
  const cv = h("canvas", { class: "px pixcv", width: 16 * S, height: 16 * S });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  let cur = px.split("");
  const draw = () => {
    for (let i = 0; i < 256; i++) {
      const x = i % 16, y = (i / 16) | 0, val = +cur[i];
      if (transparent && val === 0) ctx.fillStyle = (x + y) % 2 ? "#222" : "#333";
      else ctx.fillStyle = nesCss(pal[val]);
      ctx.fillRect(x * S, y * S, S, S);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    for (let k = 1; k < 16; k++) { ctx.moveTo(k * S + 0.5, 0); ctx.lineTo(k * S + 0.5, 16 * S); ctx.moveTo(0, k * S + 0.5); ctx.lineTo(16 * S, k * S + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(8 * S + 0.5, 0); ctx.lineTo(8 * S + 0.5, 16 * S); ctx.moveTo(0, 8 * S + 0.5); ctx.lineTo(16 * S, 8 * S + 0.5);
    ctx.stroke();
  };
  const at = (e) => {
    const r = cv.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 16), y = Math.floor(((e.clientY - r.top) / r.height) * 16);
    return x >= 0 && x < 16 && y >= 0 && y < 16 ? y * 16 + x : -1;
  };
  let down = false;
  const set = (e) => {
    const i = at(e);
    if (i < 0) return;
    const c = color();
    if (c.tool === "fill") return fill(i, String(c.color));
    if (cur[i] !== String(c.color)) { cur[i] = String(c.color); draw(); }
  };
  const fill = (start, val) => {
    const from = cur[start];
    if (from === val) return;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (cur[i] !== from) continue;
      cur[i] = val;
      const x = i % 16, y = (i / 16) | 0;
      if (x > 0) stack.push(i - 1);
      if (x < 15) stack.push(i + 1);
      if (y > 0) stack.push(i - 16);
      if (y < 15) stack.push(i + 16);
    }
    draw();
  };
  cv.addEventListener("pointerdown", (e) => { down = true; cv.setPointerCapture(e.pointerId); set(e); });
  cv.addEventListener("pointermove", (e) => { if (down && color().tool !== "fill") set(e); });
  const end = () => { if (down) { down = false; onChange(cur.join("")); } };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
  draw();
  return cv;
}

function colorBar(app, pal, transparent) {
  const v = app.view;
  v.pixTool ??= "pencil";
  return h("div", { class: "row", style: "margin-top:10px" },
    h("div", { class: "swatches" }, [0, 1, 2, 3].map((c) => h("div", {
      class: "swatch" + (v.color === c ? " on" : ""),
      style: transparent && c === 0 ? "background:repeating-conic-gradient(#222 0 25%,#333 0 50%) 0 0/10px 10px" : `background:${nesCss(pal[c])}`,
      title: transparent && c === 0 ? "transparent" : `color ${c}`,
      onClick: () => { v.color = c; app.render(); },
    }))),
    seg([["pencil", "pencil"], ["fill", "fill"]], v.pixTool, (t) => { v.pixTool = t; app.render(); }));
}

// ---------- tiles ----------
function tilesPanel(stage, side, app) {
  const p = app.project, v = app.view;
  v.tileEdit = Math.min(v.tileEdit, p.tiles.length - 1);
  const t = p.tiles[v.tileEdit];
  const commit = () => { app.save(); app.render(); };

  side.append(h("h2", {}, `map tiles (${p.tiles.length} of ${LIMITS.tiles})`),
    h("div", { class: "picker" }, p.tiles.map((tt, i) => {
      const c = artCanvas(tt.px, p.palettes.bg[tt.pal], "px" + (i === v.tileEdit ? " on" : ""));
      c.title = tt.name;
      c.addEventListener("click", () => { v.tileEdit = i; app.render(); });
      return c;
    })),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => {
        if (p.tiles.length >= LIMITS.tiles) return alert(`The limit is ${LIMITS.tiles} tiles.`);
        p.tiles.push({ name: `tile ${p.tiles.length + 1}`, pal: t.pal, solid: false, px: EMPTY_ART });
        v.tileEdit = p.tiles.length - 1; commit();
      } }, "+ new"),
      h("button", { class: "btn sm", onClick: () => {
        if (p.tiles.length >= LIMITS.tiles) return alert(`The limit is ${LIMITS.tiles} tiles.`);
        p.tiles.push({ ...clone(t), name: t.name + " copy" });
        v.tileEdit = p.tiles.length - 1; commit();
      } }, "duplicate"),
      h("button", { class: "btn sm", onClick: () => {
        if (!confirm(`Delete "${t.name}"? Map spots using it become "${p.tiles[0].name}".`)) return;
        const err = removeTile(p, v.tileEdit);
        if (err) return alert(err);
        app.clearHistory();   // recorded map strokes hold the old tile numbers
        v.tileEdit = Math.max(0, v.tileEdit - 1); commit();
      } }, "delete")));

  side.append(h("div", { class: "box" },
    h("div", { class: "row" },
      h("input", { type: "text", class: "grow", value: t.name, onChange: (e) => { t.name = e.target.value.slice(0, 24) || t.name; commit(); } })),
    h("div", { class: "row", style: "margin-top:8px" },
      "palette", palettePicker(p.palettes.bg, t.pal, (i) => { t.pal = i; commit(); }),
      seg([[false, "walkable"], [true, "solid"]], !!t.solid, (s) => { t.solid = s; commit(); })),
    colorBar(app, p.palettes.bg[t.pal], false),
    h("p", { class: "hint" }, "Each tile is 16x16 and uses one palette. The four 8x8 quarters (marked by the center lines) are shared between tiles when they match, which saves space.")));
  stage.append(
    pixelEditor({ px: t.px, pal: p.palettes.bg[t.pal], transparent: false, color: () => ({ color: v.color, tool: v.pixTool }),
      onChange: (px) => { if (app.record({ list: "tiles", owner: t, obj: t, key: "px", before: t.px, after: px, where: { tab: "art" } })) { t.px = px; commit(); } } }),
    undoButtons(app));
}

// ---------- characters ----------
// Which maps a character appears on. Each map can use 5 different looks.
function usedOn(p, c) {
  const names = p.maps.filter((m) => mapLooks(m).includes(c)).map((m) => m.name);
  const classes = p.classes.filter((k) => k.char === c).map((k) => k.name);
  return [classes.length && `look of class: ${classes.join(", ")}`,
    names.length ? `used on: ${names.join(", ")}` : !classes.length && "not used on any map yet"].filter(Boolean).join(". ");
}

function charsPanel(stage, side, app) {
  const p = app.project, v = app.view;
  v.charEdit = Math.min(v.charEdit, p.chars.length - 1);
  const ch = p.chars[v.charEdit];
  const commit = () => { app.save(); app.render(); };
  const pal = p.palettes.spr[ch.pal];

  side.append(h("h2", {}, `characters (${p.chars.length} of ${LIMITS.chars})`),
    h("div", { class: "picker" }, p.chars.map((c, i) => {
      const cv = artCanvas(c.frames.down[0], p.palettes.spr[c.pal], "px" + (i === v.charEdit ? " on" : ""), 0x0f);
      cv.title = c.name;
      cv.addEventListener("click", () => { v.charEdit = i; app.render(); });
      return cv;
    })),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => {
        if (p.chars.length >= LIMITS.chars) return alert(`The limit is ${LIMITS.chars} characters.`);
        p.chars.push(blankChar(`character ${p.chars.length + 1}`));
        v.charEdit = p.chars.length - 1; commit();
      } }, "+ new"),
      h("button", { class: "btn sm", onClick: () => {
        if (p.chars.length >= LIMITS.chars) return alert(`The limit is ${LIMITS.chars} characters.`);
        p.chars.push({ ...clone(ch), name: ch.name + " copy" });
        v.charEdit = p.chars.length - 1; commit();
      } }, "duplicate"),
      h("button", { class: "btn sm", disabled: p.chars.length <= 1, onClick: () => {
        if (!confirm(`Delete "${ch.name}"? Events using it become invisible.`)) return;
        const err = removeChar(p, v.charEdit);
        if (err) return alert(err);
        v.charEdit = Math.max(0, v.charEdit - 1); commit();
      } }, "delete")));

  const frames = ch.frames[v.dir];
  // Every character drawing change goes through here, so it can be undone.
  const setFrames = (dir, next, frame) => {
    if (app.record({ list: "chars", owner: ch, obj: ch.frames, key: dir, before: ch.frames[dir], after: next, where: { tab: "art", frame } })) {
      ch.frames[dir] = next; commit();
    }
  };
  const withFrame = (i, px) => { const f = frames.slice(); f[i] = px; return f; };
  const preview = h("canvas", { class: "px", width: 16, height: 16, style: "width:64px;height:64px;border:1px solid var(--soft)" });
  animate(preview, frames, pal);

  side.append(h("div", { class: "box" },
    h("div", { class: "row" },
      h("input", { type: "text", class: "grow", value: ch.name, onChange: (e) => { ch.name = e.target.value.slice(0, 24) || ch.name; commit(); } })),
    h("p", { class: "hint" }, usedOn(p, v.charEdit)),
    h("div", { class: "row", style: "margin-top:8px" }, "palette", palettePicker(p.palettes.spr, ch.pal, (i) => { ch.pal = i; commit(); }, true)),
    h("div", { class: "row", style: "margin-top:8px" },
      seg(DIRS.map((d) => [d, d]), v.dir, (d) => { v.dir = d; app.render(); }),
      seg([[0, "step 1"], [1, "step 2"]], v.frame, (f) => { v.frame = f; app.render(); }),
      preview),
    colorBar(app, pal, true),
    h("div", { class: "row", style: "margin-top:10px" },
      h("button", { class: "btn sm", onClick: () => setFrames(v.dir, withFrame(1 - v.frame, mirrorArt(frames[v.frame])), 1 - v.frame) }, `mirror into step ${2 - v.frame}`),
      h("button", { class: "btn sm", onClick: () => setFrames(v.dir, withFrame(1 - v.frame, frames[v.frame]), 1 - v.frame) }, `copy to step ${2 - v.frame}`),
      (v.dir === "left" || v.dir === "right") && h("button", { class: "btn sm", onClick: () => {
        setFrames(v.dir === "left" ? "right" : "left", frames.map(mirrorArt), null);
      } }, `mirror into ${v.dir === "left" ? "right" : "left"}`)),
    h("p", { class: "hint" }, "Characters are 16x16 with 3 colors plus transparent. Each direction has two steps that alternate as they walk. Tip: for down and up, \"mirror into step 2\" makes a walk cycle from one drawing.")));
  stage.append(
    pixelEditor({ px: frames[v.frame], pal, transparent: true, color: () => ({ color: v.color, tool: v.pixTool }),
      onChange: (px) => setFrames(v.dir, withFrame(v.frame, px), v.frame) }),
    undoButtons(app));
}

let animTimer = null;
function animate(cv, frames, pal) {
  clearInterval(animTimer);
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  let f = 0;
  const draw = () => {
    if (!cv.isConnected && f > 0) return clearInterval(animTimer);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 16, 16);
    const img = ctx.getImageData(0, 0, 16, 16);
    const px = frames[f % 2];
    for (let i = 0; i < 256; i++) {
      const val = +px[i];
      if (!val) continue;
      const [r, g, b] = NES_RGB[pal[val]];
      img.data.set([r, g, b, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    f++;
  };
  draw();
  animTimer = setInterval(draw, 270);
}

function palettePicker(pals, value, onChange, sprite = false) {
  return h("div", { class: "seg" }, pals.map((pal, i) =>
    h("button", { class: i === value ? "on" : "", onClick: () => onChange(i), title: `palette ${i + 1}` },
      h("span", { style: "display:inline-flex;gap:2px;vertical-align:middle" },
        pal.slice(sprite ? 1 : 0).map((c) => h("span", { style: `display:inline-block;width:10px;height:14px;background:${nesCss(c)};border:1px solid #444` }))))));
}

// ---------- palettes ----------
function palettesPanel(stage, side, app) {
  const p = app.project, v = app.view;
  v.palSel ??= { kind: "bg", pal: 0, color: 1 };
  const sel = v.palSel;
  const commit = () => { app.save(); app.render(); };
  const row = (kind, i) => h("div", { class: "row", style: "margin-top:6px" },
    h("span", { style: "width:90px", class: "hint" }, `${kind === "bg" ? "map" : "character"} ${i + 1}`),
    h("div", { class: "swatches" }, [0, 1, 2, 3].map((c) => {
      const locked = kind === "spr" && c === 0;
      return h("div", {
        class: "swatch" + (sel.kind === kind && sel.pal === i && sel.color === c ? " on" : ""),
        style: locked ? "background:repeating-conic-gradient(#222 0 25%,#333 0 50%) 0 0/10px 10px;cursor:default" : `background:${nesCss(p.palettes[kind][i][c])}`,
        title: locked ? "transparent" : "",
        onClick: () => { if (!locked) { v.palSel = { kind, pal: i, color: c }; app.render(); } },
      });
    })));
  stage.append(h("h2", { style: "margin-top:0" }, "map palettes"), ...[0, 1, 2, 3].map((i) => row("bg", i)),
    h("p", { class: "hint" }, "Color 1 (the first box) is shared by all four map palettes: it's the backdrop color. Text boxes use map palette 1: its backdrop for the box and its last color for the letters."),
    h("h2", {}, "character palettes"), ...[0, 1, 2, 3].map((i) => row("spr", i)));
  side.append(
    h("h2", {}, `pick a color for ${sel.kind === "bg" ? "map" : "character"} palette ${sel.pal + 1}, box ${sel.color + 1}`),
    h("div", { class: "nespal" }, NES_RGB.map((_, idx) => {
      if ([0x0d, 0x0e, 0x1e, 0x1f, 0x2e, 0x2f, 0x3e, 0x3f].includes(idx)) return h("div", { style: "visibility:hidden" });
      return h("div", {
        style: `background:${nesCss(idx)}` + (p.palettes[sel.kind][sel.pal][sel.color] === idx ? ";outline:2px solid #fff" : ""),
        title: "$" + idx.toString(16).padStart(2, "0"),
        onClick: () => {
          if (sel.kind === "bg" && sel.color === 0) p.palettes.bg.forEach((pal) => { pal[0] = idx; });
          else p.palettes[sel.kind][sel.pal][sel.color] = idx;
          commit();
        },
      });
    })));
}
