// Art tab: draw map tiles and characters, and pick palettes.
// NES rules are built in: every tile and character uses one 4-color palette.
import { h, select, seg, split, alertBox, confirmBox, meter } from "./dom.js";
import { NES_RGB, nesCss, artCanvas, drawArt, drawSprite } from "../core/nes.js";
import { LIMITS, DIRS, mapLooks, tileBudget } from "../core/export.js";
import { EMPTY_ART, blankChar, removeTile, removeChar, mirrorArt, clone, addLibraryTile, addLibraryChar } from "../core/project.js";
import { LIBRARY } from "../core/library.js";
import { libraryBox } from "./library.js";
import { undoButtons } from "./undo.js";
import { pixelEditor, colorBar, nesGrid } from "./pixel.js";
import { importTile, importFrame, importSheet, tilesOver } from "./importpic.js";

export function renderArtTab(root, app) {
  const v = app.view;
  root.append(h("div", { style: "margin-bottom:14px" },
    seg([["tiles", "map tiles"], ["chars", "characters"], ["pals", "palettes"]], v.artKind, (k) => { v.artKind = k; app.render(); })));
  const [stage, side] = split(root, v.artKind !== "pals");
  if (v.artKind === "tiles") tilesPanel(stage, side, app);
  else if (v.artKind === "chars") charsPanel(stage, side, app);
  else palettesPanel(stage, side, app);
}

// ---------- tiles ----------
function tilesPanel(stage, side, app) {
  const p = app.project, v = app.view;
  v.tileEdit = Math.min(v.tileEdit, p.tiles.length - 1);
  const t = p.tiles[v.tileEdit];
  const commit = () => { app.save(); app.render(); };
  // a new tile is blank: one more piece if no tile has an empty quarter yet
  const blankOver = tileBudget([...p.tiles, { px: EMPTY_ART }]).used > LIMITS.pieces;

  side.append(h("h2", {}, `map tiles (${p.tiles.length} of ${LIMITS.tiles})`),
    h("div", { class: "picker" }, p.tiles.map((tt, i) => {
      const c = artCanvas(tt.px, p.palettes.bg[tt.pal], "px" + (i === v.tileEdit ? " on" : ""));
      c.title = tt.name;
      c.addEventListener("click", () => { v.tileEdit = i; app.render(); });
      return c;
    })),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.tiles.length >= LIMITS.tiles || blankOver, onClick: () => {
        if (p.tiles.length >= LIMITS.tiles) return alertBox(`The limit is ${LIMITS.tiles} tiles.`);
        p.tiles.push({ name: `tile ${p.tiles.length + 1}`, pal: t.pal, solid: false, px: EMPTY_ART });
        v.tileEdit = p.tiles.length - 1; commit();
      } }, "+ new"),
      h("button", { class: "btn sm", disabled: p.tiles.length >= LIMITS.tiles, onClick: () => {
        if (p.tiles.length >= LIMITS.tiles) return alertBox(`The limit is ${LIMITS.tiles} tiles.`);
        p.tiles.push({ ...clone(t), name: t.name + " copy" });
        v.tileEdit = p.tiles.length - 1; commit();
      } }, "duplicate"),
      h("button", { class: "btn sm", onClick: async () => {
        if (!(await confirmBox(`Delete "${t.name}"? Map spots using it become "${p.tiles[0].name}".`, "delete"))) return;
        const err = removeTile(p, v.tileEdit);
        if (err) return alertBox(err);
        app.clearHistory();   // recorded map strokes hold the old tile numbers
        v.tileEdit = Math.max(0, v.tileEdit - 1); commit();
      } }, "delete")),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => importTile(app, t, commit) }, "import picture"),
      h("button", { class: "btn sm", disabled: p.tiles.length >= LIMITS.tiles, onClick: () => importSheet(app, (last) => { v.tileEdit = last; commit(); }) }, "import tile sheet")),
    h("div", { style: "margin-top:8px" }, libraryBox(app, "tiles", "map tiles",
      LIBRARY.tiles.map((lt) => ({ name: lt.name, look: () => artCanvas(lt.px, lt.colors) })),
      (i) => {
        const err = addLibraryTile(p, LIBRARY.tiles[i]);
        if (err) return err;
        v.tileEdit = p.tiles.length - 1; commit(); return null;
      }, "Tap one to add a copy to your map tiles. It uses the palette closest to its colors, so it can look a little different in your game. Solid, ship and airship are already set.")));

  side.append(h("div", { class: "box" },
    h("div", { class: "row" },
      h("input", { type: "text", class: "grow", value: t.name, onChange: (e) => { t.name = e.target.value.slice(0, 24) || t.name; commit(); } })),
    h("div", { class: "row", style: "margin-top:8px" },
      "palette", palettePicker(p.palettes.bg, t.pal, (i) => { t.pal = i; commit(); }),
      seg([[false, "walkable"], [true, "solid"]], !!t.solid, (s) => { t.solid = s; commit(); })),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm" + (t.ship ? " on" : ""), "aria-pressed": String(!!t.ship), onClick: () => { t.ship = !t.ship; commit(); } }, "ship can sail"),
      h("button", { class: "btn sm" + (t.land ? " on" : ""), "aria-pressed": String(!!t.land), onClick: () => { t.land = !t.land; commit(); } }, "airship can land")),
    colorBar(app, p.palettes.bg[t.pal], false),
    h("p", { class: "hint" }, "Water is usually solid with \"ship can sail\" on. Grass and paths usually have \"airship can land\" on. Each tile is 16x16 and uses one palette. The four 8x8 quarters (marked by the center lines) are shared between tiles when they match, which saves space.")));
  const budget = tileBudget(p.tiles);
  side.append(
    meter("map tile pieces (8x8)", budget.used, budget.max),
    h("p", { class: "hint" }, `All map tiles together. ${budget.own[v.tileEdit] ? `This tile has ${budget.own[v.tileEdit]} ${budget.own[v.tileEdit] === 1 ? "piece" : "pieces"} no other tile uses.` : "Every piece of this tile is shared with another tile, or empty."}`));
  stage.append(
    pixelEditor({ app, key: `tile:${v.tileEdit}`, px: t.px, pal: p.palettes.bg[t.pal], transparent: false,
      onChange: (px) => {
        const over = tilesOver(p, t, px);
        if (over) { app.render(); return alertBox(over); }   // the stroke is dropped
        if (app.record({ list: "tiles", owner: t, obj: t, key: "px", before: t.px, after: px, where: { tab: "art" } })) { t.px = px; commit(); }
      } }),
    undoButtons(app));
}

// ---------- characters ----------
// Which maps a character appears on. Each map can use 5 different looks.
function usedOn(p, c) {
  const names = p.maps.filter((m) => mapLooks(m, p).includes(c)).map((m) => m.name);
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
      h("button", { class: "btn sm", disabled: p.chars.length >= LIMITS.chars, onClick: () => {
        if (p.chars.length >= LIMITS.chars) return alertBox(`The limit is ${LIMITS.chars} characters.`);
        p.chars.push(blankChar(`character ${p.chars.length + 1}`));
        v.charEdit = p.chars.length - 1; commit();
      } }, "+ new"),
      h("button", { class: "btn sm", disabled: p.chars.length >= LIMITS.chars, onClick: () => {
        if (p.chars.length >= LIMITS.chars) return alertBox(`The limit is ${LIMITS.chars} characters.`);
        p.chars.push({ ...clone(ch), name: ch.name + " copy" });
        v.charEdit = p.chars.length - 1; commit();
      } }, "duplicate"),
      h("button", { class: "btn sm", disabled: p.chars.length <= 1, onClick: async () => {
        if (!(await confirmBox(`Delete "${ch.name}"? Events using it become invisible.`, "delete"))) return;
        const err = removeChar(p, v.charEdit);
        if (err) return alertBox(err);
        v.charEdit = Math.max(0, v.charEdit - 1); commit();
      } }, "delete")),
    h("div", { style: "margin-top:8px" }, libraryBox(app, "chars", "characters",
      LIBRARY.chars.map((lc) => ({ name: lc.name, look: () => artCanvas(lc.frames.down[0], lc.colors, "px", 0x0f) })),
      (i) => {
        const err = addLibraryChar(p, LIBRARY.chars[i]);
        if (err) return err;
        v.charEdit = p.chars.length - 1; commit(); return null;
      }, "Tap one to add a copy to your characters, with all its walking steps. It uses the palette closest to its colors.")));

  const frames = ch.frames[v.dir];
  // Every character drawing change goes through here, so it can be undone.
  const setFrames = (dir, next, frame) => {
    if (app.record({ list: "chars", owner: ch, obj: ch.frames, key: dir, before: ch.frames[dir], after: next, where: { tab: "art", frame } })) {
      ch.frames[dir] = next; commit();
    } else app.render();                 // nothing changed, but show where we are
  };
  const label = (d, f) => `${d} step ${f + 1}`;
  // copy (or mirror) the frame being drawn into another one: one undo step
  const copyInto = (target, mirror) => {
    const [d, f] = target.split(":"), fi = +f;
    const src = mirror ? mirrorArt(frames[v.frame]) : frames[v.frame];
    const next = ch.frames[d].slice(); next[fi] = src;
    v.dir = d; v.frame = fi;             // show the frame that changed
    setFrames(d, next, fi);
  };
  const targets = DIRS.flatMap((d) => [0, 1].map((f) => [`${d}:${f}`, label(d, f)]))
    .filter(([k]) => k !== `${v.dir}:${v.frame}`);
  const action = (name, mirror) => h("select", { "aria-label": name, onChange: (e) => { if (e.target.value) copyInto(e.target.value, mirror); } },
    h("option", { value: "" }, name + "…"), targets.map(([k, l]) => h("option", { value: k }, l)));

  const backdrop = p.palettes.bg[0][0];
  // all 8 frames: tap one to draw it
  const strip = h("div", { class: "frames" }, DIRS.map((d) => h("div", {},
    h("div", { class: "lbl" }, d),
    h("div", { class: "row" }, [0, 1].map((f) => {
      const cv = artCanvas(ch.frames[d][f], pal, "px" + (d === v.dir && f === v.frame ? " on" : ""), backdrop);
      cv.setAttribute("aria-label", label(d, f));
      cv.title = label(d, f);
      cv.addEventListener("click", () => { v.dir = d; v.frame = f; app.render(); });
      return cv;
    })))));

  const walk = h("canvas", { class: "px walk", width: 64, height: 48, "aria-label": "walk preview" });
  const steps = DIRS.map((d) => h("canvas", { class: "px", width: 16, height: 16, title: d, "aria-label": `${d} preview` }));
  walkPreview(walk, steps, ch, pal, groundTile(p), backdrop);

  side.append(h("div", { class: "box" },
    h("div", { class: "row" },
      h("input", { type: "text", class: "grow", value: ch.name, onChange: (e) => { ch.name = e.target.value.slice(0, 24) || ch.name; commit(); } })),
    h("p", { class: "hint" }, usedOn(p, v.charEdit)),
    h("div", { class: "row", style: "margin-top:8px" }, "palette", palettePicker(p.palettes.spr, ch.pal, (i) => { ch.pal = i; commit(); }, true)),
    h("h2", {}, "frames"),
    strip,
    h("h2", {}, "walking"),
    h("div", { class: "walkbox" }, walk, h("div", { class: "steps" }, steps)),
    h("h2", {}, `drawing: ${label(v.dir, v.frame)}`),
    colorBar(app, pal, true),
    h("div", { class: "row", style: "margin-top:10px" },
      h("button", { class: "btn sm", onClick: () => importFrame(app, ch, v.dir, v.frame, setFrames) }, "import picture"),
      action("copy this frame to", false),
      action("mirror this frame to", true)),
    (v.dir === "left" || v.dir === "right") && h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => {
        setFrames(v.dir === "left" ? "right" : "left", frames.map(mirrorArt), null);
      } }, `mirror both ${v.dir} steps into ${v.dir === "left" ? "right" : "left"}`)),
    h("p", { class: "hint" }, "Characters are 16x16 with 3 colors plus transparent. Each direction has two steps that alternate as they walk. Tip: for down and up, \"mirror this frame to\" the other step makes a walk cycle from one drawing.")));
  stage.append(
    pixelEditor({ app, key: `char:${v.charEdit}:${v.dir}:${v.frame}`, px: frames[v.frame], pal, transparent: true,
      onChange: (px) => setFrames(v.dir, withFrame(v.frame, px), v.frame) }),
    undoButtons(app));
  function withFrame(i, px) { const f = frames.slice(); f[i] = px; return f; }
}

// The tile under the hero's start spot, for the walk preview's ground.
function groundTile(p) {
  const m = p.maps[p.start?.map ?? 0];
  const t = m && p.tiles[m.cells[(p.start?.y ?? 0) * m.w + (p.start?.x ?? 0)]];
  return t && t.px ? { px: t.px, pal: p.palettes.bg[t.pal] } : null;
}

// The walk preview: the character walks a loop around a 4x3-tile patch of
// ground (right, down, left, up), 2 pixels a frame like the game, and the 4 small boxes
// step in place. Steps swap every 16 frames, like the game.
let walkRaf = 0;
function walkPreview(cv, steps, ch, pal, tile, backdrop) {
  cancelAnimationFrame(walkRaf);
  const sprite = (px) => { const c = document.createElement("canvas"); c.width = c.height = 16; drawSprite(c.getContext("2d"), px, pal, 0, 0); return c; };
  const pics = Object.fromEntries(DIRS.map((d) => [d, ch.frames[d].map(sprite)]));
  const ground = document.createElement("canvas"); ground.width = ground.height = 16;
  const gctx = ground.getContext("2d");
  gctx.fillStyle = nesCss(backdrop); gctx.fillRect(0, 0, 16, 16);
  if (tile) drawArt(gctx, tile.px, tile.pal, 0, 0);
  const ctx = cv.getContext("2d");
  const sctx = steps.map((s) => s.getContext("2d"));
  // the loop: 48 px right, 32 down, 48 left, 32 up
  const legs = [["right", 48, 1, 0], ["down", 32, 0, 1], ["left", 48, -1, 0], ["up", 32, 0, -1]];
  const total = legs.reduce((n, l) => n + l[1], 0);
  let t = 0;
  const start = performance.now();
  const draw = (now = start) => {
    if (!cv.isConnected && t > 0) return;
    t = Math.floor((now - start) / (1000 / 60));   // NES frames, whatever the screen's refresh rate
    const anim = (t >> 4) & 1;
    let pos = (t * 2) % total, x = 0, y = 0, dir = "right";
    for (const [d, len, dx, dy] of legs) {
      dir = d;
      if (pos < len) { x += dx * pos; y += dy * pos; break; }
      x += dx * len; y += dy * len; pos -= len;
    }
    for (let gy = 0; gy < 48; gy += 16) for (let gx = 0; gx < 64; gx += 16) ctx.drawImage(ground, gx, gy);
    ctx.drawImage(pics[dir][anim], x, y);
    DIRS.forEach((d, i) => { sctx[i].drawImage(ground, 0, 0); sctx[i].drawImage(pics[d][anim], 0, 0); });
    t = Math.max(t, 1);
    walkRaf = requestAnimationFrame(draw);
  };
  draw();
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
    nesGrid(p.palettes[sel.kind][sel.pal][sel.color], (idx) => {
      if (sel.kind === "bg" && sel.color === 0) p.palettes.bg.forEach((pal) => { pal[0] = idx; });
      else p.palettes[sel.kind][sel.pal][sel.color] = idx;
      commit();
    }));
}
