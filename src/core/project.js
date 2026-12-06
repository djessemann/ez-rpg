// Project helpers: create, edit, and keep references consistent when things
// are added or removed. The project format is described in docs/PLAN.md.
import { STARTER } from "./starter.js";
import { LIMITS, DIRS } from "./export.js";

export const clone = (x) => JSON.parse(JSON.stringify(x));
export const EMPTY_ART = "0".repeat(256);

export function newProject() { return clone(STARTER); }

export function blankMap(p, name) {
  const fill = p.tiles.findIndex((t) => !t.solid);
  return { name, cells: new Array(LIMITS.mapW * LIMITS.mapH).fill(Math.max(0, fill)), events: [] };
}

export function blankChar(name) {
  const f = () => [EMPTY_ART, EMPTY_ART];
  return { name, pal: 1, frames: { down: f(), up: f(), left: f(), right: f() } };
}

export function mirrorArt(px) {
  let out = "";
  for (let y = 0; y < 16; y++) out += px.slice(y * 16, y * 16 + 16).split("").reverse().join("");
  return out;
}

function eachPage(p, fn) {
  p.maps.forEach((m) => m.events.forEach((ev) => ev.pages.forEach((pg) => fn(pg, ev, m))));
}
function eachCommand(p, fn) { eachPage(p, (pg) => (pg.script ?? []).forEach((c) => fn(c, pg))); }

export function removeTile(p, i) {
  if (p.tiles.length <= 1) return "A project needs at least one tile.";
  p.tiles.splice(i, 1);
  for (const m of p.maps) m.cells = m.cells.map((c) => (c === i ? 0 : c > i ? c - 1 : c));
  return null;
}

export function removeChar(p, i) {
  if (i === 0) return "The hero can't be removed.";
  p.chars.splice(i, 1);
  eachPage(p, (pg) => {
    if (pg.char === i) pg.char = null;
    else if (pg.char > i) pg.char--;
  });
  return null;
}

export function removeMap(p, i) {
  if (p.maps.length <= 1) return "A game needs at least one map.";
  if (p.start.map === i) return "This is where the game starts. Move the start somewhere else first.";
  let used = false;
  eachCommand(p, (c) => { if (c.op === "warp" && c.map === i) used = true; });
  if (used) return "A \"go to map\" command still leads here. Change it first.";
  p.maps.splice(i, 1);
  eachCommand(p, (c) => { if (c.op === "warp" && c.map > i) c.map--; });
  if (p.start.map > i) p.start.map--;
  return null;
}

export function switchName(p, n) { return p.switches[n] || `switch ${n + 1}`; }

// Make sure older or hand-edited projects have every field the app expects.
export function normalize(p) {
  if (p?.format !== "ez-rpg") throw new Error("This isn't an ez-rpg project file.");
  p.switches ??= [];
  p.start ??= { map: 0, x: 0, y: 0, dir: "down" };
  for (const m of p.maps) m.events ??= [];
  for (const c of p.chars) for (const d of DIRS) {
    c.frames[d] ??= [EMPTY_ART, EMPTY_ART];
    if (c.frames[d].length < 2) c.frames[d][1] = c.frames[d][0];
  }
  return p;
}
