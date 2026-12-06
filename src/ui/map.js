// Map tab: paint tiles, place people and events, set the start position.
import { h, select, seg, num, split } from "./dom.js";
import { drawArt, drawSprite, artCanvas } from "../core/nes.js";
import { LIMITS } from "../core/export.js";
import { blankMap, removeMap, switchName } from "../core/project.js";
import { undoButtons } from "./undo.js";

const W = LIMITS.mapW, H = LIMITS.mapH;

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
    h("button", { class: "btn sm", onClick: () => {
      if (p.maps.length >= LIMITS.maps) return alert(`The limit is ${LIMITS.maps} maps.`);
      p.maps.push(blankMap(p, `map ${p.maps.length + 1}`));
      v.map = p.maps.length - 1; v.event = null; commit();
    } }, "+ map"),
    h("button", { class: "btn sm", onClick: () => {
      const name = prompt("Map name", map.name);
      if (name) { map.name = name.trim().slice(0, 24) || map.name; commit(); }
    } }, "rename"),
    h("button", { class: "btn sm", onClick: () => {
      if (!confirm(`Delete "${map.name}"?`)) return;
      const err = removeMap(p, v.map);
      if (err) return alert(err);
      v.map = Math.max(0, v.map - 1); v.event = null; commit();
    } }, "delete")));

  side.append(h("div", { class: "row", style: "margin-top:10px" },
    seg([["paint", "paint"], ["event", "people + events"], ["start", "start"]], v.tool, (t) => { v.tool = t; rerender(); })));

  // ---- canvas ----
  const cv = h("canvas", { class: "px mapcv", width: 256, height: 240 });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const draw = () => drawMap(ctx, p, map, v);
  stage.append(cv);
  draw();

  const cellAt = (e) => {
    const r = cv.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * H);
    return x >= 0 && x < W && y >= 0 && y < H ? { x, y } : null;
  };
  let painting = false, before = null;
  const paint = (e) => {
    const c = cellAt(e);
    if (!c) return;
    const i = c.y * W + c.x;
    if (map.cells[i] !== v.tile) { map.cells[i] = v.tile; draw(); }
  };
  cv.addEventListener("pointerdown", (e) => {
    const c = cellAt(e);
    if (!c) return;
    if (v.tool === "paint") {
      painting = true;
      before = map.cells.slice();
      cv.setPointerCapture(e.pointerId);
      paint(e);
    } else if (v.tool === "event") {
      const idx = map.events.findIndex((ev) => ev.x === c.x && ev.y === c.y);
      v.event = idx >= 0 ? idx : null;
      v.cell = c; v.page = 0;
      rerender();
    } else if (v.tool === "start") {
      p.start = { ...p.start, map: v.map, x: c.x, y: c.y };
      commit();
    }
  });
  cv.addEventListener("pointermove", (e) => { if (painting) paint(e); });
  // Save and record one undo step per stroke, then re-render (updates undo).
  const end = () => {
    if (!painting) return;
    painting = false;
    if (app.record({ list: "maps", owner: map, obj: map, key: "cells", before, after: map.cells, where: { tab: "map" } })) commit();
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);

  // ---- tool panels ----
  if (v.tool === "paint") { stage.append(undoButtons(app)); side.append(tilePicker(p, v, rerender)); }
  else if (v.tool === "event") side.append(eventPanel(p, map, v, commit, rerender));
  else side.append(h("p", { class: "hint" },
    "Tap the map to choose where the hero starts. Facing: ",
    seg([["down", "down"], ["up", "up"], ["left", "left"], ["right", "right"]], p.start.dir, (d) => { p.start.dir = d; commit(); })));
}

function drawMap(ctx, p, map, v) {
  const bg = map.palettes ?? p.palettes.bg;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = p.tiles[map.cells[y * W + x]] ?? p.tiles[0];
      drawArt(ctx, t.px, bg[t.pal], x * 16, y * 16);
    }
  map.events.forEach((ev, i) => {
    const pg = ev.pages[0];
    const ch = pg && pg.char != null ? p.chars[pg.char] : null;
    if (ch) drawSprite(ctx, ch.frames.down[0], p.palettes.spr[ch.pal], ev.x * 16, ev.y * 16);
    else {
      ctx.strokeStyle = "#fff"; ctx.setLineDash([2, 2]);
      ctx.strokeRect(ev.x * 16 + 2.5, ev.y * 16 + 2.5, 11, 11);
      ctx.setLineDash([]);
    }
    if (v.tool === "event" && v.event === i) {
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1;
      ctx.strokeRect(ev.x * 16 + 0.5, ev.y * 16 + 0.5, 15, 15);
    }
  });
  if (p.start.map === p.maps.indexOf(map)) {
    const hero = p.chars[0];
    drawSprite(ctx, hero.frames[p.start.dir][0], p.palettes.spr[hero.pal], p.start.x * 16, p.start.y * 16);
  }
  if (v.tool === "event" && v.event == null && v.cell) {
    ctx.strokeStyle = "#fff";
    ctx.strokeRect(v.cell.x * 16 + 0.5, v.cell.y * 16 + 0.5, 15, 15);
  }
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
      ". Edit tiles in the art tab."));
}

// ---------- events ----------

function eventPanel(p, map, v, commit, rerender) {
  const box = h("div", { class: "box" });
  if (v.event == null) {
    if (!v.cell) return h("p", { class: "hint" }, "Tap a spot on the map to add a person or event there, or tap one to edit it.");
    const add = (page) => {
      if (map.events.length >= LIMITS.events) return alert(`A map can have up to ${LIMITS.events} people and events.`);
      map.events.push({ x: v.cell.x, y: v.cell.y, pages: [page] });
      v.event = map.events.length - 1; v.page = 0; commit();
    };
    box.append(
      h("div", {}, `empty spot ${v.cell.x}, ${v.cell.y}`),
      h("div", { class: "row", style: "margin-top:8px" },
        h("button", { class: "btn sm", onClick: () => add({ trigger: "talk", char: p.chars.length > 1 ? 1 : null, script: [{ op: "text", text: "Hello!" }] }) }, "+ person"),
        h("button", { class: "btn sm", onClick: () => add({ trigger: "touch", char: null, script: [] }) }, "+ step-on trigger"),
        h("button", { class: "btn sm", onClick: () => add({ trigger: "talk", char: null, script: [{ op: "text", text: "A sign." }] }) }, "+ sign")),
      h("p", { class: "hint" }, "A person talks when you face them and press A. A step-on trigger runs when you walk onto it, like a doorway. A sign is invisible and talks when you press A facing it."));
    return box;
  }

  const ev = map.events[v.event];
  v.page = Math.min(v.page, ev.pages.length - 1);
  const pg = ev.pages[v.page];

  box.append(h("div", { class: "row" },
    h("span", { class: "grow" }, `event at ${ev.x}, ${ev.y}`),
    h("button", { class: "btn sm", onClick: () => {
      if (!confirm("Delete this event?")) return;
      map.events.splice(v.event, 1); v.event = null; commit();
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
  const condVal = !pg.cond ? "always" : pg.cond.on ? "on" : "off";
  box.append(h("h2", {}, "use this page"),
    h("div", { class: "row" },
      select([["always", "always"], ["on", "when switch is on"], ["off", "when switch is off"]], condVal, (val) => {
        if (val === "always") delete pg.cond;
        else pg.cond = { sw: pg.cond?.sw ?? 0, on: val === "on" };
        ensureSwitch(p, pg.cond?.sw ?? 0);
        commit();
      }),
      pg.cond && switchSelect(p, pg.cond.sw, (n) => { pg.cond.sw = n; commit(); })));

  // trigger + look
  box.append(h("h2", {}, "starts when"),
    seg([["talk", "you talk to it"], ["touch", "you step on it"]], pg.trigger, (t) => { pg.trigger = t; commit(); }),
    h("h2", {}, "looks like"),
    h("div", { class: "row" },
      select([["", "nothing (invisible)"], ...p.chars.slice(1).map((c, i) => [i + 1, c.name])], pg.char ?? "", (val) => {
        pg.char = val === "" ? null : +val; commit();
      }),
      pg.char != null && p.chars[pg.char] && Object.assign(artCanvas(p.chars[pg.char].frames.down[0], p.palettes.spr[p.chars[pg.char].pal], "px", 0x0f), { style: "width:32px;height:32px" })),
    pg.char != null && pg.trigger === "touch" ? h("p", { class: "hint" }, "People block the way, so you can't step on them. Use \"you talk to it\" for people.") : "");

  // commands
  box.append(h("h2", {}, "then do this"));
  const script = (pg.script ??= []);
  script.forEach((c, i) => box.append(commandRow(p, script, c, i, commit, rerender)));
  if (!script.length) box.append(h("p", { class: "hint" }, "Nothing yet."));
  box.append(h("div", { class: "row", style: "margin-top:8px" },
    h("button", { class: "btn sm", onClick: () => { script.push({ op: "text", text: "" }); commit(); } }, "+ show text"),
    h("button", { class: "btn sm", onClick: () => { script.push({ op: "warp", map: 0, x: p.start.x, y: p.start.y }); commit(); } }, "+ go to map"),
    h("button", { class: "btn sm", onClick: () => { ensureSwitch(p, 0); script.push({ op: "switch", sw: 0, on: true }); commit(); } }, "+ set switch")));
  return box;
}

function commandRow(p, script, c, i, commit, rerender) {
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
        select(p.maps.map((m, k) => [k, m.name]), c.map, (val) => { c.map = +val; commit(); }),
        "x", num(c.x, 0, LIMITS.mapW - 1, (n) => { c.x = n; commit(); }),
        "y", num(c.y, 0, LIMITS.mapH - 1, (n) => { c.y = n; commit(); })));
  }
  if (c.op === "switch") {
    return h("div", { class: "cmd" }, head("set switch"),
      h("div", { class: "row" },
        switchSelect(p, c.sw, (n) => { c.sw = n; commit(); }),
        seg([[true, "on"], [false, "off"]], c.on, (on) => { c.on = on; commit(); })));
  }
  return h("div", { class: "cmd" }, head(c.op));
}

function ensureSwitch(p, n) {
  while (p.switches.length <= n) p.switches.push(`switch ${p.switches.length + 1}`);
}

function switchSelect(p, value, onChange) {
  const opts = p.switches.map((_, i) => [i, switchName(p, i)]);
  if (p.switches.length < LIMITS.switches) opts.push(["new", "+ new switch…"]);
  return select(opts, value, (val) => {
    if (val === "new") {
      const name = prompt("Name the new switch (for example \"got the key\")", `switch ${p.switches.length + 1}`);
      if (!name) return onChange(value);
      p.switches.push(name.trim().slice(0, 32));
      onChange(p.switches.length - 1);
    } else onChange(+val);
  });
}
