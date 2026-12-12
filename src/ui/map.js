// Map tab: paint tiles, place people and events, set the start position,
// and paint where random battles happen.
import { h, select, seg, num, split, alertBox, confirmBox, promptBox } from "./dom.js";
import { drawArt, drawSprite, artCanvas } from "../core/nes.js";
import { LIMITS, mapLooks, zoneBlocks, ZONE_RATES } from "../core/export.js";
import { blankMap, removeMap, removeEvent, resizeMap, switchName, counterName, memberChar, newGroup, groupLabel, newZone, noBattles, newChest, placeVehicle, newCommon, removeCommon } from "../core/project.js";
import { undoButtons } from "./undo.js";
import { songOptions, sfxOptions } from "./music.js";
import { playEffect } from "./preview.js";

export function renderMapTab(root, app) {
  const p = app.project, v = app.view;
  v.map = Math.min(v.map, p.maps.length - 1);
  const map = p.maps[v.map];
  const rerender = () => app.render();
  const commit = () => { app.save(); rerender(); };

  const [stage, side] = split(root);

  // ---- map picker ----
  side.append(h("div", { class: "row" },
    select(p.maps.map((m, i) => [i, m.name]), v.map, (val) => { v.map = +val; v.event = null; rerender(); }, { class: "grow" }),
    h("button", { class: "btn sm", disabled: p.maps.length >= LIMITS.maps, onClick: () => {
      if (p.maps.length >= LIMITS.maps) return alertBox(`The limit is ${LIMITS.maps} maps.`);
      p.maps.push(blankMap(p, `map ${p.maps.length + 1}`));
      v.map = p.maps.length - 1; v.event = null; commit();
    } }, "+ map"),
    h("button", { class: "btn sm", onClick: async () => {
      const name = await promptBox("New name for this map", map.name, "rename");
      if (name) { map.name = name.trim().slice(0, 24) || map.name; commit(); }
    } }, "rename"),
    h("button", { class: "btn sm", onClick: async () => {
      if (!(await confirmBox(`Delete "${map.name}"?`, "delete"))) return;
      const err = removeMap(p, v.map);
      if (err) return alertBox(err);
      v.map = Math.max(0, v.map - 1); v.event = null; commit();
    } }, "delete")));

  if (v.map === p.titleMap) side.append(h("p", { class: "hint" }, "This map is the title screen's picture (set in the game tab). Only its top-left screen shows, without people. The dashed boxes show where the game's name, the menu and the list of saved games will cover it."));

  side.append(h("div", { class: "row", style: "margin-top:10px" },
    seg([["paint", "paint"], ["event", "people + events"], ["battles", "battles"], ["start", "start"], ["vehicles", "ship + airship"]], v.tool, (t) => { v.tool = t; rerender(); })));

  // ---- size, music ----
  side.append(sizeRow(app, map, v, commit),
    h("div", { class: "row", style: "margin-top:10px" }, h("span", { class: "lbl" }, "music"),
      select(songOptions(p), map.song ?? "", (val) => { map.song = val === "" ? null : +val; commit(); }, { "aria-label": "map song" }),
      p.songs?.length ? null : h("span", { class: "hint" }, "import songs in the music tab")));

  // ---- canvas ----
  // The canvas holds the whole map at 1 canvas pixel = 1 NES pixel, inside a
  // scrolling view. Zoom only changes its CSS size. Two fingers pan and pinch
  // (iPad); Ctrl/Cmd + wheel zooms (laptop).
  const W = map.w, H = map.h;
  if (v.zoomMap !== v.map) { v.zoom = null; v.scroll = null; v.zoomMap = v.map; }
  const cv = h("canvas", { class: "px mapcv", width: W * 16, height: H * 16 });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const view = h("div", { class: "mapview" }, cv);
  const where = h("span", { class: "hint" }, "");
  stage.append(view);
  const tiles = tileImages(p, map);
  const isTitle = v.map === p.titleMap;
  const drawCell = (x, y) => { drawMapCell(ctx, p, map, v, tiles, x, y); if (isTitle && x < 16 && y < 15) drawTitleGuide(ctx, p); };
  map.battles ??= noBattles();
  const B = LIMITS.zoneBlock, zoning = v.tool === "battles" && map.battles.mode === "area";
  // one battle square: its tiles, then the zone overlay on top
  const drawSquare = (bx, by) => {
    for (let y = by * B; y < Math.min(H, by * B + B); y++) for (let x = bx * B; x < Math.min(W, bx * B + B); x++) drawCell(x, y);
    drawZoneSquare(ctx, map, bx, by);
  };
  const drawAll = () => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawMapCell(ctx, p, map, v, tiles, x, y);
    if (zoning) { const [bw, bh] = zoneBlocks(map); for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) drawZoneSquare(ctx, map, bx, by); }
    if (isTitle) drawTitleGuide(ctx, p);
  };
  drawAll();

  let scale = 1;
  const fitScale = () => {
    const maxH = parseFloat(getComputedStyle(view).maxHeight) || window.innerHeight * 0.65;
    return Math.min((view.parentElement.clientWidth - 2) / (W * 16), (maxH - 2) / (H * 16));
  };
  const setScale = (s) => {
    scale = Math.max(Math.min(fitScale(), 1), Math.min(8, s));
    cv.style.width = Math.floor(W * 16 * scale) + "px";
    cv.style.height = Math.floor(H * 16 * scale) + "px";
  };
  const zoomAround = (s, cx, cy) => {        // keep the map point under (cx, cy) still
    const r = view.getBoundingClientRect();
    const mx = (view.scrollLeft + cx - r.left) / scale, my = (view.scrollTop + cy - r.top) / scale;
    setScale(s);
    view.scrollLeft = mx * scale - (cx - r.left);
    view.scrollTop = my * scale - (cy - r.top);
  };
  const remember = () => { v.zoom = scale; v.scroll = [view.scrollLeft, view.scrollTop]; };
  requestAnimationFrame(() => {
    const fit = fitScale();
    setScale(v.zoom ?? (fit >= 1.5 ? fit : 2));
    if (v.scroll) [view.scrollLeft, view.scrollTop] = v.scroll;
    else if (p.start.map === v.map) {          // open big maps centred on the hero
      view.scrollLeft = (p.start.x * 16 + 8) * scale - view.clientWidth / 2;
      view.scrollTop = (p.start.y * 16 + 8) * scale - view.clientHeight / 2;
    }
  });
  view.addEventListener("scroll", remember);
  view.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomAround(scale * Math.pow(1.0015, -e.deltaY), e.clientX, e.clientY);
    remember();
  }, { passive: false });

  const zoomBtns = h("div", { class: "row" },
    h("button", { class: "btn sm", onClick: () => { const r = view.getBoundingClientRect(); zoomAround(scale / 1.5, r.left + r.width / 2, r.top + r.height / 2); remember(); } }, "zoom \u2212"),
    h("button", { class: "btn sm", onClick: () => { setScale(fitScale()); remember(); } }, "fit"),
    h("button", { class: "btn sm", onClick: () => { const r = view.getBoundingClientRect(); zoomAround(scale * 1.5, r.left + r.width / 2, r.top + r.height / 2); remember(); } }, "zoom +"),
    where);

  const cellAt = (e) => {
    const r = cv.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * H);
    return x >= 0 && x < W && y >= 0 && y < H ? { x, y } : null;
  };

  // Pointers: one finger or the mouse paints / taps. A second finger cancels
  // the stroke and turns the gesture into pan + pinch.
  const pts = new Map();
  let painting = false, before = null, tap = null, pinch = null;
  const paint = (e) => {
    const c = cellAt(e);
    if (!c) return;
    if (zoning) {                               // battles: one 8x8-tile square at a time
      const bx = Math.floor(c.x / B), by = Math.floor(c.y / B), i = by * 16 + bx, z = v.zoneBrush ?? -1;
      if (map.battles.grid[i] !== z) { map.battles.grid[i] = z; drawSquare(bx, by); }
      return;
    }
    const i = c.y * W + c.x;
    if (map.cells[i] !== v.tile) { map.cells[i] = v.tile; drawCell(c.x, c.y); }
  };
  const target = () => (zoning ? [map.battles, "grid"] : [map, "cells"]);
  const pinchState = () => {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  cv.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch {}
    if (pts.size === 2) {
      if (painting) {                          // undo the half-made stroke
        painting = false;
        const [obj, key] = target();
        obj[key] = before;
        drawAll();
      }
      tap = null;
      const st = pinchState();
      pinch = { ...st, s: scale };
      return;
    }
    if (pts.size > 2 || e.button > 0) return;
    const c = cellAt(e);
    if (!c) return;
    if (v.tool === "paint" || zoning) {
      painting = true;
      const [obj, key] = target();
      before = obj[key].slice();
      paint(e);
    } else tap = { c, x: e.clientX, y: e.clientY };
  });
  cv.addEventListener("pointermove", (e) => {
    const c = cellAt(e);
    where.textContent = c ? `${c.x}, ${c.y}` : "";
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const st = pinchState();
      zoomAround(pinch.s * st.d / pinch.d, pinch.x, pinch.y);   // zoom about the start point
      view.scrollLeft -= st.x - pinch.x;                         // then follow the fingers
      view.scrollTop -= st.y - pinch.y;
      pinch = { ...st, s: scale };
    } else if (painting) paint(e);
    else if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 12) tap = null;
  });
  // Save and record one undo step per stroke, then re-render (updates undo).
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pinch) { if (pts.size === 0) { pinch = null; remember(); } return; }
    if (painting) {
      painting = false;
      const [obj, key] = target();
      if (app.record({ list: "maps", owner: map, obj, key, before, after: obj[key], where: { tab: "map" } })) commit();
      return;
    }
    if (!tap || e.type === "pointercancel") return;
    const c = tap.c; tap = null;
    if (v.tool === "event") {
      const idx = map.events.findIndex((ev) => ev.x === c.x && ev.y === c.y);
      v.event = idx >= 0 ? idx : null;
      v.cell = c; v.page = 0; v.evMode = "map";
      rerender();
    } else if (v.tool === "start") {
      p.start = { ...p.start, map: v.map, x: c.x, y: c.y };
      commit();
    } else if (v.tool === "vehicles") {
      const err = placeVehicle(p, v.vehicle ?? "ship", v.map, c.x, c.y);
      if (err) return alertBox(err);
      commit();
    }
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
  cv.addEventListener("pointerleave", () => { where.textContent = ""; });

  // ---- tool panels ----
  stage.append(h("div", { class: "row", style: "margin-top:8px;justify-content:space-between" },
    zoomBtns, v.tool === "paint" || zoning ? undoButtons(app) : ""));
  if (v.tool === "paint") side.append(tilePicker(p, v, rerender));
  else if (v.tool === "event") side.append(
    h("div", { class: "row", style: "margin-bottom:8px" },
      seg([["map", "on this map"], ["common", "common events"]], v.evMode ?? "map", (m) => { v.evMode = m; rerender(); })),
    v.evMode === "common" ? commonPanel(p, v, commit, rerender) : eventPanel(p, map, v, commit, rerender));
  else if (v.tool === "battles") side.append(battlesPanel(app, map, commit));
  else if (v.tool === "vehicles") side.append(vehiclePanel(p, map, v, commit, rerender));
  else side.append(h("p", { class: "hint" },
    "Tap the map to choose where the hero starts. Facing: ",
    seg([["down", "down"], ["up", "up"], ["left", "left"], ["right", "right"]], p.start.dir, (d) => { p.start.dir = d; commit(); })));
}

// One small canvas per tile, in this map's colors, so drawing is a copy.
function tileImages(p, map) {
  const bg = map.palettes ?? p.palettes.bg;
  return p.tiles.map((t) => {
    const c = document.createElement("canvas");
    c.width = 16; c.height = 16;
    drawArt(c.getContext("2d", { willReadFrequently: true }), t.px, bg[t.pal], 0, 0);
    return c;
  });
}

// Draw one map cell: the tile, then whoever stands there, then highlights.
function drawMapCell(ctx, p, map, v, tiles, x, y) {
  const X = x * 16, Y = y * 16;
  ctx.drawImage(tiles[map.cells[y * map.w + x]] ?? tiles[0], X, Y);
  map.events.forEach((ev, i) => {
    if (ev.x !== x || ev.y !== y) return;
    const pg = ev.pages[0];
    const ch = pg && pg.char != null ? p.chars[pg.char] : null;
    if (ch) drawSprite(ctx, ch.frames.down[0], p.palettes.spr[ch.pal], X, Y);
    else {
      ctx.strokeStyle = "#fff"; ctx.setLineDash([2, 2]);
      ctx.strokeRect(X + 2.5, Y + 2.5, 11, 11);
      ctx.setLineDash([]);
    }
    if (v.tool === "event" && v.event === i) { ctx.strokeStyle = "#fff"; ctx.strokeRect(X + 0.5, Y + 0.5, 15, 15); }
  });
  const mi = p.maps.indexOf(map);
  for (const kind of ["ship", "airship"]) {
    const veh = p.vehicles?.[kind];
    if (!veh || veh.map !== mi || veh.x !== x || veh.y !== y) continue;
    const ch = p.chars[veh.char];
    if (ch) drawSprite(ctx, ch.frames.down[0], p.palettes.spr[ch.pal], X, Y);
    if (v.tool === "vehicles" && (v.vehicle ?? "ship") === kind) { ctx.strokeStyle = "#fff"; ctx.strokeRect(X + 0.5, Y + 0.5, 15, 15); }
  }
  if (p.start.map === mi && p.start.x === x && p.start.y === y) {
    const hero = p.chars[memberChar(p, 0)];
    drawSprite(ctx, hero.frames[p.start.dir][0], p.palettes.spr[hero.pal], X, Y);
  }
  if (v.tool === "event" && v.event == null && v.cell && v.cell.x === x && v.cell.y === y) {
    ctx.strokeStyle = "#fff"; ctx.strokeRect(X + 0.5, Y + 0.5, 15, 15);
  }
}

// Title picture guide: dashed outlines of the windows the title screen
// draws over the map (see title14 in engine/saves.asm). Canvas pixels are
// NES pixels here; window rows/columns are 8px tiles. The name box is rows
// 8-11, (len+7)&~3 tiles wide, centered; the menu rows 16-19 x columns
// 10-21; the save list rows 20-25 x columns 2-29. Plus the edge of the one
// screen that shows (256x240).
function drawTitleGuide(ctx, p) {
  const box = (c0, r0, c1, r1) => ctx.strokeRect(c0 * 8 + 0.5, r0 * 8 + 0.5, (c1 - c0 + 1) * 8 - 1, (r1 - r0 + 1) * 8 - 1);
  ctx.save();
  ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
  for (const [color, off] of [["#000", 0], ["#fff", 4]]) {
    ctx.strokeStyle = color; ctx.lineDashOffset = off;
    box(0, 0, 31, 29);
    const len = String(p.title ?? "").trim().slice(0, LIMITS.title).length;
    if (len && p.titleName !== false) { const w = (len + 7) & ~3, c0 = (32 - w) >> 1; box(c0, 8, c0 + w - 1, 11); }
    box(10, 16, 21, 19);
    box(2, 20, 29, 25);
  }
  ctx.restore();
}

// Battle squares overlay, drawn only in black and white: a thin frame per
// square, the zone's number in the middle, and squares with no random
// battles darkened.
function drawZoneSquare(ctx, map, bx, by) {
  const S = LIMITS.zoneBlock * 16, X = bx * S, Y = by * S;
  const w = Math.min(S, map.w * 16 - X), hh = Math.min(S, map.h * 16 - Y);
  const z = map.battles.grid[by * 16 + bx] ?? -1;
  if (z < 0) { ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(X, Y, w, hh); }
  ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1;
  ctx.strokeRect(X + 0.5, Y + 0.5, w - 1, hh - 1);
  if (z >= 0) {
    ctx.font = "bold 40px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 6; ctx.strokeStyle = "#000"; ctx.fillStyle = "#fff";
    ctx.strokeText(String(z + 1), X + w / 2, Y + hh / 2);
    ctx.fillText(String(z + 1), X + w / 2, Y + hh / 2);
    ctx.lineWidth = 1;
  }
}

// how often a zone's battles come, in plain words
export const zoneRateSays = (rate) => `about 1 battle every ${Math.round(256 / (ZONE_RATES[rate] ?? 16))} steps`;

// Random battles on this map: none, one zone everywhere, or zones painted
// by area in squares of 8x8 tiles.
function battlesPanel(app, map, commit) {
  const p = app.project, v = app.view, b = map.battles;
  const zoneName = (i) => `${i + 1}: ${p.zones[i].name}`;
  const setMode = (mode) => {
    if (mode !== "off" && !p.zones.length) {
      const err = newZone(p);
      if (err) return alertBox(err);
    }
    b.mode = mode;
    b.zone = Math.min(b.zone ?? 0, p.zones.length - 1);
    commit();
  };
  const out = h("div", {},
    h("h2", {}, "random battles"),
    seg([["off", "off"], ["map", "whole map"], ["area", "by area"]], b.mode, setMode));
  if (b.mode === "off") {
    out.append(h("p", { class: "hint" }, "No enemies attack while walking on this map. Good for towns and houses."));
  } else if (b.mode === "map") {
    const z = p.zones[b.zone];
    out.append(h("div", { class: "row", style: "margin-top:10px" }, "zone",
      select(p.zones.map((_, i) => [i, zoneName(i)]), b.zone, (val) => { b.zone = +val; commit(); }, { "aria-label": "battle zone" })),
      h("p", { class: "hint" }, `Enemies from this zone attack anywhere on the map, ${z ? zoneRateSays(z.rate) : ""}. Set up zones in the enemies tab.`));
  } else {
    v.zoneBrush = Math.min(v.zoneBrush ?? 0, p.zones.length - 1);
    out.append(h("div", { class: "hint", style: "margin-top:10px" }, "paint with"),
      h("div", { class: "seg wrap" }, [[-1, "no battles"], ...p.zones.map((_, i) => [i, zoneName(i)])].map(([val, label]) =>
        h("button", { class: val === v.zoneBrush ? "on" : "", onClick: () => { v.zoneBrush = val; app.render(); } }, label))),
      h("p", { class: "hint" }, `Tap or drag on the map to paint squares of ${LIMITS.zoneBlock} by ${LIMITS.zoneBlock} tiles. The number is the zone. Dark squares have no battles. Set up zones (which enemies, how often) in the enemies tab.`));
  }
  return out;
}

// Map size. Growing adds space on the right and bottom; shrinking cuts it.
function sizeRow(app, map, v, commit) {
  const p = app.project;
  let w = map.w, hh = map.h;
  const apply = async () => {
    if (w === map.w && hh === map.h) return;
    const dry = resizeMap(p, v.map, w, hh, true);
    if (dry.error) { alertBox(dry.error); return app.render(); }
    if (dry.lost && !(await confirmBox(`${dry.lost} ${dry.lost === 1 ? "person or event is" : "people and events are"} in the part you'd cut off and will be deleted. Resize?`, "resize"))) return app.render();
    if ((w < map.w || hh < map.h) && !dry.lost && !(await confirmBox("Cut off the right or bottom of the map?", "cut off"))) return app.render();
    resizeMap(p, v.map, w, hh);
    app.clearHistory();
    v.event = null; v.cell = null; v.zoom = null;
    commit();
  };
  return h("div", { class: "row", style: "margin-top:10px" },
    h("span", { class: "lbl" }, "size"),
    num(map.w, LIMITS.mapW, LIMITS.maxMapW, (n) => { w = n; }),
    "x",
    num(map.h, LIMITS.mapH, LIMITS.maxMapH, (n) => { hh = n; }),
    h("button", { class: "btn sm", onClick: apply }, "resize"),
    h("span", { class: "hint" }, `one screen is ${LIMITS.mapW}x${LIMITS.mapH}`));
}

function tilePicker(p, v, rerender) {
  v.tile = Math.min(v.tile, p.tiles.length - 1);
  return h("div", {},
    h("h2", {}, "tiles"),
    h("div", { class: "picker" }, p.tiles.map((t, i) => {
      const c = artCanvas(t.px, p.palettes.bg[t.pal], "px" + (i === v.tile ? " on" : ""));
      c.title = t.name + (t.solid ? " (solid)" : "");
      c.addEventListener("click", () => { v.tile = i; rerender(); });
      return c;
    })),
    h("p", { class: "hint" }, `painting with: `, h("b", {}, p.tiles[v.tile].name), p.tiles[v.tile].solid ? " (solid, can't walk through)" : " (walkable)",
      p.tiles[v.tile].ship ? ", ship can sail" : "", p.tiles[v.tile].land ? ", airship can land" : "",
      ". Edit tiles in the art tab."));
}

// ---------- ship + airship ----------

function vehiclePanel(p, map, v, commit, rerender) {
  const kind = v.vehicle ?? "ship", veh = p.vehicles[kind];
  const box = h("div", { class: "box" },
    seg([["ship", "ship"], ["airship", "airship"]], kind, (k) => { v.vehicle = k; rerender(); }));
  if (!veh) box.append(h("p", { class: "hint" }, `No ${kind} yet. Tap the map to put it there.`));
  else {
    const here = veh.map === v.map;
    box.append(
      h("div", { class: "row", style: "margin-top:8px" },
        h("span", { class: "grow" }, here ? `on this map at ${veh.x}, ${veh.y}` : `on "${p.maps[veh.map].name}" at ${veh.x}, ${veh.y}`),
        !here && h("button", { class: "btn sm", onClick: () => { v.map = veh.map; v.event = null; rerender(); } }, "go there"),
        h("button", { class: "btn sm", onClick: async () => {
          if (!(await confirmBox(`Take the ${kind} out of the game?`, "remove"))) return;
          p.vehicles[kind] = null; commit();
        } }, "remove")),
      h("p", { class: "hint" }, "Tap the map to move it."),
      h("h2", {}, "looks like"),
      h("div", { class: "row" },
        select(p.chars.slice(1).map((c, i) => [i + 1, c.name]), veh.char ?? "", (val) => {
          const old = veh.char;
          veh.char = +val;
          if (mapLooks(p.maps[veh.map], p).length > LIMITS.looksPerMap) {
            veh.char = old;
            alertBox(`A map can use ${LIMITS.looksPerMap} different looks, and that map already uses ${LIMITS.looksPerMap}. Pick one it already uses.`);
            return rerender();
          }
          commit();
        }, { "aria-label": `${kind} look` }),
        p.chars[veh.char] && Object.assign(artCanvas(p.chars[veh.char].frames.down[0], p.palettes.spr[p.chars[veh.char].pal], "px", 0x0f), { style: "width:32px;height:32px" })),
      h("h2", {}, "there"),
      h("div", { class: "row" },
        select([["always", "from the start"], ["sw", "once a switch is on"]], veh.sw == null ? "always" : "sw", (val) => {
          veh.sw = val === "always" ? null : 0;
          if (veh.sw != null) ensureSwitch(p, 0);
          commit();
        }, { "aria-label": `${kind} appears` }),
        veh.sw != null && switchSelect(p, veh.sw, (n) => { veh.sw = n; commit(); })));
  }
  box.append(h("p", { class: "hint" }, kind === "ship"
    ? "Walk onto the ship to board it. It sails over tiles marked \"ship can sail\" (art tab, tiles). Step onto walkable land to get off; the ship waits there. It always stays on its map."
    : "Walk onto the airship to board it. It flies over everything. Press A to land, on tiles marked \"airship can land\" (art tab, tiles). It always stays on its map."));
  return box;
}

// ---------- events ----------

function eventPanel(p, map, v, commit, rerender) {
  const box = h("div", { class: "box" });
  if (v.event == null) {
    if (!v.cell) return h("p", { class: "hint" }, "Tap a spot on the map to add a person or event there, or tap one to edit it.");
    const add = (page) => {
      if (map.events.length >= LIMITS.events) return alertBox(`A map can have up to ${LIMITS.events} people and events.`);
      map.events.push({ x: v.cell.x, y: v.cell.y, pages: [page] });
      v.event = map.events.length - 1; v.page = 0; commit();
    };
    const mi = p.maps.indexOf(map);
    const veh = Object.entries(p.vehicles ?? {}).find(([, o]) => o && o.map === mi && o.x === v.cell.x && o.y === v.cell.y);
    if (veh) return h("p", { class: "hint" }, `The ${veh[0]} is at ${v.cell.x}, ${v.cell.y}. To put someone here, move it first (ship + airship).`);
    const full = map.events.length + Object.values(p.vehicles ?? {}).filter((o) => o && o.map === mi).length >= LIMITS.events;
    box.append(
      h("div", {}, `empty spot ${v.cell.x}, ${v.cell.y}`),
      full && h("p", { class: "hint" }, `This map has ${LIMITS.events} people and events, the most it can have.`),
      h("div", { class: "row", style: "margin-top:8px" + (full ? ";display:none" : "") },
        h("button", { class: "btn sm", onClick: () => {
          const used = mapLooks(map, p);
          const char = used[0] ?? (p.chars.length > 1 ? 1 : null);
          add({ trigger: "talk", char, script: [{ op: "text", text: "Hello!" }] });
        } }, "+ person"),
        h("button", { class: "btn sm", onClick: () => add({ trigger: "touch", char: null, script: [] }) }, "+ step-on trigger"),
        h("button", { class: "btn sm", onClick: () => add({ trigger: "talk", char: null, script: [{ op: "text", text: "A sign." }] }) }, "+ sign"),
        h("button", { class: "btn sm", onClick: () => {
          if (map.events.length >= LIMITS.events) return alertBox(`A map can have up to ${LIMITS.events} people and events.`);
          const err = newChest(p, map, v.cell.x, v.cell.y);
          if (err) return alertBox(err);
          v.event = map.events.length - 1; v.page = 0; commit();
        } }, "+ chest")),
      h("p", { class: "hint" }, "A person talks when you face them and press A. A step-on trigger runs when you walk onto it, like a doorway. A sign is invisible and talks when you press A facing it. A chest gives an item once, then stays open."));
    return box;
  }

  const ev = map.events[v.event];
  v.page = Math.min(v.page, ev.pages.length - 1);
  const pg = ev.pages[v.page];

  box.append(h("div", { class: "row" },
    h("span", { class: "grow" }, `event at ${ev.x}, ${ev.y}`),
    h("button", { class: "btn sm", onClick: async () => {
      if (!(await confirmBox("Delete this event?", "delete"))) return;
      removeEvent(map, v.event); v.event = null; commit();
    } }, "delete event")));

  // pages
  box.append(h("h2", {}, "pages"),
    h("div", { class: "row" },
      h("div", { class: "seg" }, ev.pages.map((_, i) =>
        h("button", { class: i === v.page ? "on" : "", onClick: () => { v.page = i; rerender(); } }, String(i + 1)))),
      h("button", { class: "btn sm", onClick: () => {
        if (ev.pages.length >= LIMITS.pages) return;
        ev.pages.push(JSON.parse(JSON.stringify(pg)));
        v.page = ev.pages.length - 1; commit();
      } }, "+ page"),
      ev.pages.length > 1 && h("button", { class: "btn sm", onClick: () => { ev.pages.splice(v.page, 1); v.page = 0; commit(); } }, "remove page")),
    h("p", { class: "hint" }, "The game uses the last page whose condition is true. Use pages to change what someone says or does after something happens."));

  // condition
  const condVal = !pg.cond ? "none" : pg.cond.on ? "on" : "off";
  box.append(h("h2", {}, "use this page"),
    h("div", { class: "row" },
      select([["none", "no switch needed"], ["on", "when switch is on"], ["off", "when switch is off"]], condVal, (val) => {
        if (val === "none") delete pg.cond;
        else pg.cond = { sw: pg.cond?.sw ?? 0, on: val === "on" };
        ensureSwitch(p, pg.cond?.sw ?? 0);
        commit();
      }),
      pg.cond && switchSelect(p, pg.cond.sw, (n) => { pg.cond.sw = n; commit(); })),
    h("div", { class: "row", style: "margin-top:6px" },
      select([["none", "no counter needed"], ["min", "when counter is at least"]], pg.vcond ? "min" : "none", (val) => {
        if (val === "none") delete pg.vcond;
        else { pg.vcond = { v: 0, min: 1 }; ensureCounter(p, 0); }
        commit();
      }),
      pg.vcond && counterSelect(p, pg.vcond.v, (n) => { pg.vcond.v = n; commit(); }),
      pg.vcond && num(pg.vcond.min, 0, 255, (n) => { pg.vcond.min = n; commit(); })),
    h("div", { class: "row", style: "margin-top:6px" },
      select([["none", "no item needed"], ["has", "when the party has"]], pg.icond ? "has" : "none", (val) => {
        if (val === "none") delete pg.icond;
        else if (!p.items.length) { alertBox("Make an item first (items tab)."); return rerender(); }
        else pg.icond = { item: 0 };
        commit();
      }),
      pg.icond && itemSelect(p, pg.icond.item, (n) => { pg.icond.item = n; commit(); }, "page item")),
    [pg.cond, pg.vcond, pg.icond].filter(Boolean).length > 1 ? h("p", { class: "hint" }, "All of them have to be true.") : "");

  // trigger + look
  box.append(h("h2", {}, "starts when"),
    seg([["talk", "you talk to it"], ["touch", "you step on it"]], pg.trigger, (t) => { pg.trigger = t; commit(); }),
    h("h2", {}, "looks like"),
    h("div", { class: "row" },
      select([["", "nothing (invisible)"], ...p.chars.slice(1).map((c, i) => [i + 1, c.name])], pg.char ?? "", (val) => {
        const old = pg.char;
        pg.char = val === "" ? null : +val;
        if (mapLooks(map, p).length > LIMITS.looksPerMap) {
          pg.char = old;
          alertBox(`A map can use ${LIMITS.looksPerMap} different looks. People can share a look, like a row of guards.`);
          return rerender();
        }
        commit();
      }),
      pg.char != null && p.chars[pg.char] && Object.assign(artCanvas(p.chars[pg.char].frames.down[0], p.palettes.spr[p.chars[pg.char].pal], "px", 0x0f), { style: "width:32px;height:32px" })),
    h("p", { class: "hint" }, `looks used on this map: ${mapLooks(map, p).length} of ${LIMITS.looksPerMap}`),
    pg.char != null && pg.trigger === "touch" ? h("p", { class: "hint" }, "People block the way, so you can't step on them. Use \"you talk to it\" for people.") : "");

  // commands
  box.append(h("h2", {}, "then do this"), ...stepList(p, (pg.script ??= []), commit, rerender, map, v.event, v));
  return box;
}

// The steps of a script, and the buttons that add steps. map is null for a
// common event (it can run anywhere).
function stepList(p, script, commit, rerender, map, self, v) {
  const out = [];
  script.forEach((c, i) => out.push(commandRow(p, script, c, i, commit, rerender, map, self, v)));
  if (!script.length) out.push(h("p", { class: "hint" }, "Nothing yet."));
  // add a step
  const full = script.length >= LIMITS.steps;
  const add = (label, make) => h("button", { class: "btn sm", disabled: full, onClick: () => {
    const c = make();
    if (c) { script.push(c); commit(); }
  } }, label);
  out.push(h("div", { class: "row", style: "margin-top:8px" },
    add("+ show text", () => ({ op: "text", text: "" })),
    add("+ ask yes/no", () => { ensureSwitch(p, 0); return { op: "ask", text: "", sw: 0 }; }),
    add("+ set switch", () => { ensureSwitch(p, 0); return { op: "switch", sw: 0, on: true }; }),
    add("+ change counter", () => { ensureCounter(p, 0); return { op: "var", v: 0, mode: "add", n: 1 }; }),
    add("+ go to map", () => ({ op: "warp", map: 0, x: p.start.x, y: p.start.y })),
    add("+ move person", () => ({ op: "move", who: "self", path: [] })),
    add("+ wait", () => ({ op: "wait", tenths: 10 })),
    add("+ fade", () => ({ op: "fade", dir: "out" })),
    add("+ give item", () => itemStep(p, { op: "give", item: 0 })),
    add("+ take item", () => itemStep(p, { op: "take", item: 0 })),
    add("+ gold", () => ({ op: "gold", mode: "give", n: 10 })),
    add("+ shop", () => itemStep(p, { op: "shop", items: [0] })),
    add("+ inn", () => ({ op: "inn", price: 10 })),
    add("+ save game", () => ({ op: "save" })),
    add("+ game over", () => ({ op: "gameover" })),
    add("+ the end", () => ({ op: "theend", text: "" })),
    add("+ play song", () => ({ op: "song", song: p.songs?.length ? 0 : null })),
    add("+ play fanfare", () => {
      if (!p.songs?.length) { alertBox("Import a song in the music tab first."); return null; }
      return { op: "fanfare", song: 0 };
    }),
    add("+ play sound effect", () => ({ op: "sfx", sfx: 3 })),
    add("+ run common event", () => {
      if (!p.commons.length) { alertBox("Make a common event first: \"common events\" at the top of people + events."); return null; }
      return { op: "common", ev: 0 };
    }),
    add("+ start battle", () => {
      if (!p.enemies.length) { alertBox("Make an enemy in the enemies tab first."); return null; }
      if (!p.groups.length) newGroup(p, [0]);     // the first battle: a group of the first enemy
      return { op: "battle", group: 0 };
    })),
    full ? h("p", { class: "hint" }, `${map ? "A page" : "A common event"} can have ${LIMITS.steps} steps.`) : "");
  return out;
}

// ---------- common events ----------

function commonPanel(p, v, commit, rerender) {
  const box = h("div", { class: "box" });
  const cs = p.commons;
  v.common = Math.min(v.common ?? 0, cs.length - 1);
  const ce = cs[v.common];
  box.append(h("div", { class: "row" },
    cs.length ? select(cs.map((c, i) => [i, c.name]), v.common, (val) => { v.common = +val; rerender(); }, { class: "grow", "aria-label": "common event" }) : h("span", { class: "grow" }, "none yet"),
    h("button", { class: "btn sm", disabled: cs.length >= LIMITS.commons, onClick: async () => {
      const name = await promptBox("Name the common event (for example \"inn\" or \"healer\")", `common ${cs.length + 1}`, "add");
      if (!name) return;
      const err = newCommon(p);
      if (err) return alertBox(err);
      cs.at(-1).name = name.trim().slice(0, 24) || cs.at(-1).name;
      v.common = cs.length - 1; commit();
    } }, "+ new"),
    ce && h("button", { class: "btn sm", onClick: async () => {
      const name = await promptBox("New name for this common event", ce.name, "rename");
      if (name) { ce.name = name.trim().slice(0, 24) || ce.name; commit(); }
    } }, "rename"),
    ce && h("button", { class: "btn sm", onClick: async () => {
      if (!(await confirmBox(`Delete "${ce.name}"?`, "delete"))) return;
      const err = removeCommon(p, v.common);
      if (err) return alertBox(err);
      v.common = Math.max(0, v.common - 1); commit();
    } }, "delete")));
  box.append(h("p", { class: "hint" }, "A common event is a list of steps that many people and events can share, like an inn or a healer. Make it once here, then add the step \"run common event\" to anyone who should do it. Change it here and it changes for all of them."));
  if (ce) box.append(h("h2", {}, "steps"), ...stepList(p, (ce.script ??= []), commit, rerender, null, null, v));
  return box;
}

function commandRow(p, script, c, i, commit, rerender, map, self, v) {
  const tools = h("div", { class: "row", style: "margin-left:auto" },
    h("button", { class: "btn sm", disabled: i === 0, onClick: () => { [script[i - 1], script[i]] = [script[i], script[i - 1]]; commit(); } }, "up"),
    h("button", { class: "btn sm", disabled: i === script.length - 1, onClick: () => { [script[i + 1], script[i]] = [script[i], script[i + 1]]; commit(); } }, "down"),
    h("button", { class: "btn sm", onClick: () => { script.splice(i, 1); commit(); } }, "x"));
  const head = (label) => h("div", { class: "row" }, h("span", { class: "lbl" }, label), tools);

  if (c.op === "text") {
    return h("div", { class: "cmd" }, head("show text"),
      h("textarea", { value: c.text, placeholder: "What they say. Blank line = wait for a button press.",
        onInput: (e) => { c.text = e.target.value; }, onChange: () => commit() }));
  }
  if (c.op === "warp") {
    return h("div", { class: "cmd" }, head("go to map"),
      h("div", { class: "row" },
        select(p.maps.map((m, k) => [k, m.name]), c.map, (val) => {
          c.map = +val;
          c.x = Math.min(c.x, p.maps[c.map].w - 1); c.y = Math.min(c.y, p.maps[c.map].h - 1);
          commit();
        }),
        "x", num(c.x, 0, (p.maps[c.map]?.w ?? LIMITS.mapW) - 1, (n) => { c.x = n; commit(); }),
        "y", num(c.y, 0, (p.maps[c.map]?.h ?? LIMITS.mapH) - 1, (n) => { c.y = n; commit(); })));
  }
  if (c.op === "switch") {
    return h("div", { class: "cmd" }, head("set switch"),
      h("div", { class: "row" },
        switchSelect(p, c.sw, (n) => { c.sw = n; commit(); }),
        seg([[true, "on"], [false, "off"]], c.on, (on) => { c.on = on; commit(); })));
  }
  if (c.op === "ask") {
    return h("div", { class: "cmd" }, head("ask yes/no"),
      h("textarea", { value: c.text, placeholder: "The question. YES and NO show up next to it.",
        onInput: (e) => { c.text = e.target.value; }, onChange: () => commit() }),
      h("div", { class: "row", style: "margin-top:6px" },
        h("span", { class: "hint" }, "yes turns on"),
        switchSelect(p, c.sw, (n) => { c.sw = n; commit(); })),
      h("p", { class: "hint" }, "No (or B) turns it off. Add a page that checks this switch to react to the answer."));
  }
  if (c.op === "give" || c.op === "take") {
    return h("div", { class: "cmd" }, head(c.op === "give" ? "give item" : "take item"),
      h("div", { class: "row" }, itemSelect(p, c.item, (n) => { c.item = n; commit(); }, `${c.op} item`)),
      h("p", { class: "hint" }, c.op === "give"
        ? "Goes to the first member with room, and says who got it. If no one has room, it says so and the rest of the steps are skipped."
        : "Takes it from whoever has it. If no one does, the rest of the steps are skipped."));
  }
  if (c.op === "gold") {
    return h("div", { class: "cmd" }, head("gold"),
      h("div", { class: "row" },
        seg([["give", "give"], ["take", "take"]], c.mode, (m) => { c.mode = m; commit(); }),
        num(c.n, 0, LIMITS.gold, (n) => { c.n = n; commit(); }), "gold"),
      h("p", { class: "hint" }, c.mode === "give" ? "Says \"The party gets N gold.\"" : "Takes it quietly. If the party has less, the rest of the steps are skipped."));
  }
  if (c.op === "shop") {
    const items = (c.items ??= []);
    return h("div", { class: "cmd" }, head("shop"),
      ...items.map((id, k) => h("div", { class: "row", style: "margin-top:4px" },
        h("span", { class: "grow" }, p.items[id] ? `${p.items[id].name}: ${p.items[id].price} gold` : "?"),
        h("button", { class: "btn sm", "aria-label": `remove ${p.items[id]?.name ?? "item"} from shop`, onClick: () => { items.splice(k, 1); commit(); } }, "x"))),
      items.length < LIMITS.shop ? h("div", { class: "row", style: "margin-top:6px" },
        select([["", "+ add item"], ...p.items.map((it, k) => [k, it.name])], "", (val) => {
          if (val === "") return;
          items.push(+val); commit();
        }, { "aria-label": "add item to shop" })) : "",
      h("p", { class: "hint" }, `Up to ${LIMITS.shop} items. Players can buy these and sell anything but key items, for half the price. Prices are set in the items tab. The steps after the shop happen when they leave.`));
  }
  if (c.op === "inn") {
    return h("div", { class: "cmd" }, head("inn"),
      h("div", { class: "row" }, "a night costs", num(c.price ?? 0, 0, LIMITS.gold, (n) => { c.price = n; commit(); }), "gold"),
      h("p", { class: "hint" }, `Asks "A night is ${c.price ?? 0} gold. Will you stay?" Staying brings everyone back to full HP and MP, even someone who's down. If they say no or can't pay, the rest of the steps are skipped, so put "Good morning!" after this step.`));
  }
  if (c.op === "save") {
    return h("div", { class: "cmd" }, head("save game"),
      h("p", { class: "hint" }, `Asks "Save in which log?" and shows the 3 logs. The player picks one, or presses B to skip saving. Either way the next steps run. A saved game comes back with "continue" on the title screen.`));
  }
  if (c.op === "song") {
    return h("div", { class: "cmd" }, head("play song"),
      h("div", { class: "row" }, select(songOptions(p).map(([v, l]) => [v, v === "" ? "none (quiet)" : l]), c.song ?? "", (val) => { c.song = val === "" ? null : +val; commit(); }, { "aria-label": "song" })),
      h("p", { class: "hint" }, "Starts this song, over and over, until the party goes to another map (then that map's song plays). None makes it quiet."));
  }
  if (c.op === "fanfare") {
    return h("div", { class: "cmd" }, head("play fanfare"),
      h("div", { class: "row" }, select(songOptions(p).slice(1), c.song ?? 0, (val) => { c.song = +val; commit(); }, { "aria-label": "fanfare" })),
      h("p", { class: "hint" }, "Plays the song once and waits for it to end, like a jingle for finding a treasure. Then the song from before starts again."));
  }
  if (c.op === "sfx") {
    return h("div", { class: "cmd" }, head("play sound effect"),
      h("div", { class: "row" }, select(sfxOptions(), c.sfx ?? 0, (val) => { c.sfx = +val; commit(); }, { "aria-label": "sound effect" }),
        h("button", { class: "btn sm", onClick: () => playEffect(c.sfx ?? 0) }, "play")),
      h("p", { class: "hint" }, "Plays a short sound and goes straight on to the next step. Hear them all in the music tab."));
  }
  if (c.op === "gameover") {
    return h("div", { class: "cmd" }, head("game over"),
      h("p", { class: "hint" }, "Fades to black and shows GAME OVER. Then the game goes back to the last save, or to the title screen if they never saved. Steps after this one never run."));
  }
  if (c.op === "theend") {
    return h("div", { class: "cmd" }, head("the end"),
      h("textarea", { value: c.text, "aria-label": "ending text", placeholder: "The ending. Blank line = next page.",
        onInput: (e) => { c.text = e.target.value; }, onChange: () => commit() }),
      h("p", { class: "hint" }, "Fades to black and shows this text in the middle of the screen, 3 lines at a time, then THE END. Pressing A after that goes back to the title screen. Steps after this one never run."));
  }
  if (c.op === "wait") {
    return h("div", { class: "cmd" }, head("wait"),
      select([[5, "half a second"], [10, "1 second"], [20, "2 seconds"], [30, "3 seconds"], [50, "5 seconds"]], c.tenths,
        (val) => { c.tenths = +val; commit(); }));
  }
  if (c.op === "fade") {
    return h("div", { class: "cmd" }, head("fade"),
      seg([["out", "fade out to black"], ["in", "fade back in"]], c.dir, (d) => { c.dir = d; commit(); }),
      c.dir === "out" ? h("p", { class: "hint" }, "Stays dark through \"go to map\" until a fade in. If you forget, it fades back in when the event ends.") : "");
  }
  if (c.op === "move") {
    const ARROW = { up: "\u2191", down: "\u2193", left: "\u2190", right: "\u2192" };
    const whoOpts = [["self", map ? "this person" : "whoever runs it"], ["hero", "the hero"],
      ...(map?.events ?? []).map((ev, k) => [k, `person at ${ev.x}, ${ev.y}`]).filter(([k]) => k !== self)];
    const path = (c.path ??= []);
    const step = (d) => { if (path.length < LIMITS.path) { path.push(d); commit(); } };
    return h("div", { class: "cmd" }, head("move person"),
      h("div", { class: "row" },
        select(whoOpts, c.who ?? "self", (val) => { c.who = val === "self" || val === "hero" ? val : +val; commit(); })),
      h("div", { class: "row", style: "margin-top:6px" },
        ...["up", "down", "left", "right"].map((d) => h("button", { class: "btn sm", disabled: path.length >= LIMITS.path, onClick: () => step(d) }, ARROW[d])),
        h("button", { class: "btn sm", disabled: !path.length, onClick: () => { path.pop(); commit(); } }, "undo step"),
        h("button", { class: "btn sm", disabled: !path.length, onClick: () => { path.length = 0; commit(); } }, "clear")),
      h("p", { class: "hint" }, path.length ? `path: ${path.map((d) => ARROW[d]).join(" ")} (${path.length} of ${LIMITS.path})` : "Tap the arrows to set the path, one tile per tap."),
      h("p", { class: "hint" }, "They walk through anything and stop at the map's edge. People stay where they end up until you leave the map."));
  }
  if (c.op === "common") {
    return h("div", { class: "cmd" }, head("run common event"),
      h("div", { class: "row" },
        select(p.commons.map((ce, k) => [k, ce.name]), c.ev, (val) => { c.ev = +val; commit(); }, { "aria-label": "which common event" }),
        h("button", { class: "btn sm", onClick: () => { v.evMode = "common"; v.common = c.ev; rerender(); } }, "edit it")),
      h("p", { class: "hint" }, "Does its steps, then goes on with the next step here."));
  }
  if (c.op === "battle") {
    return h("div", { class: "cmd" }, head("start battle"),
      h("div", { class: "row" }, "against",
        select(p.groups.map((g, k) => [k, `group ${k + 1}: ${groupLabel(p, g)}`]), c.group, (val) => { c.group = +val; commit(); })),
      h("div", { class: "row" }, "running away",
        seg([[true, "allowed"], [false, "not allowed"]], c.run !== false, (val) => { c.run = val; commit(); })),
      h("p", { class: "hint" }, c.run === false
        ? "The party can't run from this battle. When they win, the next steps happen. Good for a boss."
        : "Make and change groups in the enemies tab. If the party wins or runs away, the next steps happen."),
      h("p", { class: "hint" }, "If everyone falls, what happens is set under \"after losing\" in the game tab."));
  }
  if (c.op === "var") {
    return h("div", { class: "cmd" }, head("change counter"),
      h("div", { class: "row" },
        counterSelect(p, c.v, (n) => { c.v = n; commit(); }),
        seg([["set", "set to"], ["add", "add"], ["sub", "subtract"]], c.mode, (m) => { c.mode = m; commit(); }),
        num(c.n, 0, 255, (n) => { c.n = n; commit(); })));
  }
  return h("div", { class: "cmd" }, head(c.op));
}

function itemSelect(p, value, onChange, label) {
  return select(p.items.map((it, i) => [i, it.name]), value, (val) => onChange(+val), { "aria-label": label });
}
function itemStep(p, c) {
  if (!p.items.length) { alertBox("Make an item first (items tab)."); return null; }
  return c;
}

function ensureCounter(p, n) {
  while (p.variables.length <= n) p.variables.push(`counter ${p.variables.length + 1}`);
}

// Counters are numbers from 0 to 255, like "times talked to the guard".
function counterSelect(p, value, onChange) {
  const opts = p.variables.map((_, i) => [i, counterName(p, i)]);
  if (p.variables.length < LIMITS.variables) opts.push(["new", "+ new counter…"]);
  return select(opts, value, async (val) => {
    if (val === "new") {
      const name = await promptBox("Name the new counter (for example \"times talked to the guard\")", `counter ${p.variables.length + 1}`, "add");
      if (!name) return onChange(value);
      p.variables.push(name.trim().slice(0, 32));
      onChange(p.variables.length - 1);
    } else onChange(+val);
  });
}

function ensureSwitch(p, n) {
  while (p.switches.length <= n) p.switches.push(`switch ${p.switches.length + 1}`);
}

function switchSelect(p, value, onChange) {
  const opts = p.switches.map((_, i) => [i, switchName(p, i)]);
  if (p.switches.length < LIMITS.switches) opts.push(["new", "+ new switch…"]);
  return select(opts, value, async (val) => {
    if (val === "new") {
      const name = await promptBox("Name the new switch (for example \"got the key\")", `switch ${p.switches.length + 1}`, "add");
      if (!name) return onChange(value);
      p.switches.push(name.trim().slice(0, 32));
      onChange(p.switches.length - 1);
    } else onChange(+val);
  });
}
