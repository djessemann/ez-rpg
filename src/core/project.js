// Project helpers: create, edit, and keep references consistent when things
// are added or removed. The project format is described in docs/PLAN.md.
import { STARTER } from "./starter.js";
import { LIMITS, DIRS, blankEnemyArt, tileBudget, tileBudgetSays } from "./export.js";
import { NES_RGB } from "./nes.js";
import { colorDist } from "./picture.js";

export const clone = (x) => JSON.parse(JSON.stringify(x));
// the project format version normalize() brings old projects up to
export const VERSION = 16;
export const EMPTY_ART = "0".repeat(256);

export function newProject() { return clone(STARTER); }

// Put the ship or airship at x, y on map mi (moving it if it's already
// somewhere). Returns an error message, or null when it's placed.
export function placeVehicle(p, kind, mi, x, y) {
  const m = p.maps[mi], old = p.vehicles[kind];
  if (m.events.some((ev) => ev.x === x && ev.y === y)) return `Someone is already there. The ${kind} needs a spot of its own.`;
  const other = p.vehicles[kind === "ship" ? "airship" : "ship"];
  if (other && other.map === mi && other.x === x && other.y === y) return "The other vehicle is already there.";
  const onMap = m.events.length + Object.values(p.vehicles).filter((v) => v && v.map === mi && v !== old).length;
  if (onMap >= LIMITS.events) return `A map can have up to ${LIMITS.events} people and events, counting the ship and airship. This one is full.`;
  const named = p.chars.findIndex((c, i) => i > 0 && c.name === kind);
  const char = old?.char ?? (named > 0 ? named : p.chars.length > 1 ? 1 : null);
  const next = { map: mi, x, y, char, sw: old?.sw ?? null };
  const looks = new Set();
  for (const ev of m.events) for (const pg of ev.pages) if (pg.char != null) looks.add(pg.char);
  for (const v of [...Object.values(p.vehicles).filter((v) => v && v !== old && v.map === mi), next]) if (v.char != null) looks.add(v.char);
  if (looks.size > LIMITS.looksPerMap) return `A map can use ${LIMITS.looksPerMap} different looks, and this one would need ${looks.size}. Give the ${kind} a look the map already uses, or move it to another map.`;
  p.vehicles[kind] = next;
  return null;
}

const fillTile = (p) => Math.max(0, p.tiles.findIndex((t) => !t.solid));

export function blankMap(p, name, w = LIMITS.mapW, h = LIMITS.mapH) {
  return { name, w, h, cells: new Array(w * h).fill(fillTile(p)), events: [], battles: noBattles(), song: null };
}

// Change a map's size, keeping the top-left corner where it is. New space
// gets the first walkable tile. Returns an error message, or null.
// `dryRun` only checks and reports what would be lost.
export function resizeMap(p, mi, w, h, dryRun = false) {
  const m = p.maps[mi];
  if (w < LIMITS.mapW || h < LIMITS.mapH || w > LIMITS.maxMapW || h > LIMITS.maxMapH)
    return { error: `Maps can be ${LIMITS.mapW}x${LIMITS.mapH} up to ${LIMITS.maxMapW}x${LIMITS.maxMapH}.` };
  const off = (x, y) => x >= w || y >= h;
  if (p.start.map === mi && off(p.start.x, p.start.y))
    return { error: "The hero starts in the part you'd cut off. Move the start first." };
  let doorInto = false;
  eachCommand(p, (c) => { if (c.op === "warp" && c.map === mi && off(c.x, c.y)) doorInto = true; });
  if (doorInto) return { error: "A \"go to map\" command leads into the part you'd cut off. Change it first." };
  const lost = m.events.filter((ev) => off(ev.x, ev.y)).length;
  if (dryRun) return { lost };
  const fill = fillTile(p), cells = new Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) cells[y * w + x] = x < m.w && y < m.h ? m.cells[y * m.w + x] : fill;
  m.cells = cells; m.w = w; m.h = h;
  for (let i = m.events.length - 1; i >= 0; i--) if (off(m.events[i].x, m.events[i].y)) removeEvent(m, i);
  return { lost };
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
// every step in every script: events' pages, then common events
function eachCommand(p, fn) {
  eachPage(p, (pg) => (pg.script ?? []).forEach((c) => fn(c, pg)));
  for (const ce of p.commons ?? []) (ce.script ?? []).forEach((c) => fn(c, null));
}

// ---------- common events ----------

export function newCommon(p) {
  if (p.commons.length >= LIMITS.commons) return `A game can have up to ${LIMITS.commons} common events.`;
  p.commons.push({ name: `common ${p.commons.length + 1}`, script: [] });
  return null;
}

// Where a common event is run from, as a few words, or null if nowhere.
export function commonUses(p, i) {
  const where = [];
  p.maps.forEach((m) => m.events.forEach((ev) => {
    if (ev.pages.some((pg) => (pg.script ?? []).some((c) => c.op === "common" && c.ev === i))) where.push(`${m.name} ${ev.x},${ev.y}`);
  }));
  (p.commons ?? []).forEach((ce, k) => { if (k !== i && (ce.script ?? []).some((c) => c.op === "common" && c.ev === i)) where.push(`"${ce.name}"`); });
  return where.length ? where.join(", ") : null;
}

export function removeCommon(p, i) {
  const used = commonUses(p, i);
  if (used) return `It's still run from: ${used}. Take those steps out first.`;
  p.commons.splice(i, 1);
  eachCommand(p, (c) => { if (c.op === "common" && c.ev > i) c.ev--; });
  return null;
}

export function removeTile(p, i) {
  if (p.tiles.length <= 1) return "A project needs at least one tile.";
  p.tiles.splice(i, 1);
  for (const m of p.maps) m.cells = m.cells.map((c) => (c === i ? 0 : c > i ? c - 1 : c));
  return null;
}

export function removeChar(p, i) {
  if (p.chars.length <= 1) return "A game needs at least one character.";
  const cls = p.classes.find((c) => c.char === i);
  if (cls) return `The class "${cls.name}" uses this look. Give it another look first (party tab).`;
  const veh = Object.entries(p.vehicles ?? {}).find(([, v]) => v?.char === i);
  if (veh) return `The ${veh[0]} uses this look. Give it another look first (map tab, ship + airship).`;
  p.chars.splice(i, 1);
  for (const c of p.classes) if (c.char > i) c.char--;
  for (const v of Object.values(p.vehicles ?? {})) if (v && v.char > i) v.char--;
  eachPage(p, (pg) => {
    if (pg.char === i) pg.char = null;
    else if (pg.char > i) pg.char--;
  });
  return null;
}

export function removeMap(p, i) {
  if (p.maps.length <= 1) return "A game needs at least one map.";
  if (p.start.map === i) return "This is where the game starts. Move the start somewhere else first.";
  const veh = Object.entries(p.vehicles ?? {}).find(([, v]) => v?.map === i);
  if (veh) return `The ${veh[0]} is on this map. Move it somewhere else first (map tab, ship + airship).`;
  let used = false;
  eachCommand(p, (c) => { if (c.op === "warp" && c.map === i) used = true; });
  if (used) return "A \"go to map\" command still leads here. Change it first.";
  p.maps.splice(i, 1);
  eachCommand(p, (c) => { if (c.op === "warp" && c.map > i) c.map--; });
  if (p.start.map > i) p.start.map--;
  for (const v of Object.values(p.vehicles ?? {})) if (v && v.map > i) v.map--;
  if (p.titleMap === i) p.titleMap = null;           // the title picture: none
  else if (p.titleMap > i) p.titleMap--;
  return null;
}

// ---------- the library: ready-made things to copy in ----------
// Library tiles and characters keep their own 4 NES colors. Copying one in
// picks the game palette that draws it best (an exact match if there is one)
// and moves each pixel to that palette's closest color.

// how far a library thing's colors are from palette `pal`, and the color
// each of its 4 colors becomes. `from` = 1 for sprites (color 0 is see-through).
function fitColors(colors, uses, pal, from) {
  let err = 0;
  const to = colors.map((c, k) => {
    if (k < from) return k;
    let best = from, bd = Infinity;
    for (let j = from; j < 4; j++) {
      const d = colorDist(NES_RGB[c & 0x3f], NES_RGB[pal[j] & 0x3f]);
      if (d < bd) { bd = d; best = j; }
    }
    err += bd * uses[k];
    return best;
  });
  return { err, to };
}
function fitPalette(pals, colors, pxs, from) {
  const uses = [0, 0, 0, 0];
  for (const s of pxs) for (const ch of s) uses[+ch]++;
  let best = null;
  pals.forEach((pal, i) => {
    const same = pal.every((c, k) => k < from || c === colors[k]);
    const f = fitColors(colors, uses, pal, from);
    const err = same ? -1 : f.err;
    if (!best || err < best.err) best = { pal: i, err, to: f.to };
  });
  return { pal: best.pal, recolor: (px) => [...px].map((ch) => best.to[+ch]).join("") };
}

// Copy a library map tile in. Returns an error message, or null.
export function addLibraryTile(p, t) {
  if (p.tiles.length >= LIMITS.tiles) return `A game can have up to ${LIMITS.tiles} map tiles.`;
  const { pal, recolor } = fitPalette(p.palettes.bg, t.colors, [t.px], 0);
  const tile = { name: t.name, pal, solid: t.solid, ship: t.ship, land: t.land, px: recolor(t.px) };
  if (p.tiles.some((x) => x.pal === tile.pal && x.px === tile.px)) return `You already have this tile (${t.name}).`;
  const next = [...p.tiles, tile];
  const b = tileBudget(next);
  if (b.used > LIMITS.pieces) return tileBudgetSays(next, b);
  p.tiles.push(tile);
  return null;
}

// Copy a library character look in. Returns an error message, or null.
export function addLibraryChar(p, c) {
  if (p.chars.length >= LIMITS.chars) return `A game can have up to ${LIMITS.chars} looks.`;
  const all = Object.values(c.frames).flat();
  const { pal, recolor } = fitPalette(p.palettes.spr, c.colors, all, 1);
  const frames = Object.fromEntries(Object.entries(c.frames).map(([d, f]) => [d, f.map(recolor)]));
  p.chars.push({ name: c.name, pal, frames });
  return null;
}

// Copy a library enemy in (with its own colors and suggested stats).
export function addLibraryEnemy(p, e) {
  if (p.enemies.length >= LIMITS.enemies) return `A game can have up to ${LIMITS.enemies} enemies.`;
  p.enemies.push(clone(e));
  return null;
}

// ---------- songs ----------

// Add an imported song (from readSong). Returns an error message, or null.
export function addSong(p, song) {
  p.songs ??= [];
  if (p.songs.length >= LIMITS.songs) return `A game can have up to ${LIMITS.songs} songs.`;
  p.songs.push(song);
  return null;
}

// Delete a song: maps and slots that played it play nothing; later songs move up.
export function removeSong(p, i) {
  p.songs.splice(i, 1);
  const fix = (k) => (k == null || k === i ? null : k > i ? k - 1 : k);
  for (const m of p.maps) m.song = fix(m.song);
  eachCommand(p, (c) => { if (c.op === "song" || c.op === "fanfare") c.song = fix(c.song); });
  for (const k of Object.keys(p.music ?? {})) p.music[k] = fix(p.music[k]);
}

// Delete a person or event and keep "move person" steps on that map pointing
// at the right people (steps that moved the deleted one now move "this person").
export function removeEvent(map, i) {
  map.events.splice(i, 1);
  for (const ev of map.events) for (const pg of ev.pages) for (const c of pg.script ?? []) {
    if (c.op !== "move" || typeof c.who !== "number") continue;
    if (c.who === i) c.who = "self";
    else if (c.who > i) c.who--;
  }
}

// ---------- party and classes ----------

export const PARTY_SIZE = 3;
// the look (character) a party member walks around as
export const memberChar = (p, k) => p.classes[p.party[k].cls]?.char ?? 0;

export function addClass(p) {
  if (p.classes.length >= LIMITS.classes) return `A game can have up to ${LIMITS.classes} classes.`;
  p.classes.push({ name: `class ${p.classes.length + 1}`, char: 0, ...CLASS_STATS, top: topStats(CLASS_STATS), spells: [] });
  return null;
}

// starting stats at level 1 for a new class
export const CLASS_STATS = { hp: 20, mp: 0, str: 10, agi: 8, def: 6 };
// a first guess at level 30 stats, from level 1 stats
export const topStats = (c) => ({
  hp: Math.min(LIMITS.hp, (c.hp ?? 20) * 8), mp: Math.min(LIMITS.hp, (c.mp ?? 0) * 8),
  str: Math.min(LIMITS.stat, (c.str ?? 10) * 6), agi: Math.min(LIMITS.stat, (c.agi ?? 8) * 6), def: Math.min(LIMITS.stat, (c.def ?? 6) * 6),
});
// XP for level 2 and for level 30 (the curve in between is worked out)
export const LEVELING = { first: 10, last: 20000 };

// ---------- enemies ----------

export function newEnemy(p, size = "small") {
  if (p.enemies.length >= LIMITS.enemies) return `A game can have up to ${LIMITS.enemies} enemies.`;
  const n = size === "big" ? LIMITS.bigEnemy : LIMITS.smallEnemy;
  p.enemies.push({ name: `enemy ${p.enemies.length + 1}`, size, px: blankEnemyArt(n), pal: [0x1a, 0x2a, 0x30],
    hp: 10, atk: 8, def: 4, agi: 4, xp: 2, gold: 2, spell: -1, often: 1 });
  return null;
}

export function removeEnemy(p, i) {
  const g = p.groups.findIndex((g) => g.enemies.includes(i));
  if (g >= 0) return `Enemy group ${g + 1} still has this enemy. Take it out of the group first.`;
  p.enemies.splice(i, 1);
  for (const g of p.groups) g.enemies = g.enemies.map((id) => (id > i ? id - 1 : id));
  return null;
}

// ---------- spells ----------

export function newSpell(p) {
  if (p.spells.length >= LIMITS.spells) return `A game can have up to ${LIMITS.spells} spells.`;
  p.spells.push({ name: `SPELL${p.spells.length + 1}`.slice(0, LIMITS.name), mp: 2, effect: "damage", target: "one", power: 10 });
  return null;
}

// Classes and enemies that use the spell lose it; the rest keep theirs.
export function removeSpell(p, i) {
  p.spells.splice(i, 1);
  for (const c of p.classes) {
    c.spells = c.spells.filter((ls) => ls.spell !== i);
    for (const ls of c.spells) if (ls.spell > i) ls.spell--;
  }
  for (const e of p.enemies) {
    if (e.spell === i) e.spell = -1;
    else if (e.spell > i) e.spell--;
  }
}

// ---------- enemy groups ----------

export function newGroup(p, enemies = [0]) {
  if (p.groups.length >= LIMITS.groups) return `A game can have up to ${LIMITS.groups} enemy groups.`;
  if (!p.enemies.length) return "Make an enemy first.";
  p.groups.push({ enemies: [...enemies] });
  return null;
}

export function removeGroup(p, i) {
  const z = p.zones.findIndex((z) => z.groups.includes(i));
  if (z >= 0) return `The battle zone "${p.zones[z].name}" still sends this group. Take it out of the zone first.`;
  let used = false;
  eachCommand(p, (c) => { if (c.op === "battle" && c.group === i) used = true; });
  if (used) return "A \"start battle\" step still uses this group. Change it first.";
  p.groups.splice(i, 1);
  eachCommand(p, (c) => { if (c.op === "battle" && c.group > i) c.group--; });
  for (const z of p.zones) z.groups = z.groups.map((g) => (g > i ? g - 1 : g));
  return null;
}

// ---------- items ----------

export function newItem(p) {
  if (p.items.length >= LIMITS.items) return `A game can have up to ${LIMITS.items} items.`;
  p.items.push({ name: `ITEM${p.items.length + 1}`.slice(0, LIMITS.name), kind: "hp", power: 20, price: 10, cant: [] });
  return null;
}

// Deleting an item takes it out of the party's starting items. Steps that
// give or take it, and pages that check for it, block the delete.
export function removeItem(p, i) {
  let used = false;
  eachCommand(p, (c) => { if ((c.op === "give" || c.op === "take") && c.item === i) used = true; });
  eachPage(p, (pg) => { if (pg.icond?.item === i) used = true; });
  if (used) return "An event gives, takes or checks for this item. Change it first (map tab).";
  p.items.splice(i, 1);
  const drop = (ids) => ids.filter((id) => id !== i).map((id) => (id > i ? id - 1 : id));
  for (const m of p.party) m.items = drop(m.items);
  eachCommand(p, (c) => { if (c.op === "shop") c.items = drop(c.items ?? []); });   // shops just stop selling it
  eachCommand(p, (c) => { if ((c.op === "give" || c.op === "take") && c.item > i) c.item--; });
  eachPage(p, (pg) => { if (pg.icond?.item > i) pg.icond.item--; });
  return null;
}

// A chest: talk to it to get the item once. It turns on its own switch
// (made here) and then shows its open look and is empty. Looks are the
// characters named "chest" and "open chest", if the game has them.
export function newChest(p, map, x, y) {
  if (p.switches.length >= LIMITS.switches) return `A game can have up to ${LIMITS.switches} switches, and a chest needs one.`;
  if (!p.items.length) return "Make an item first (items tab).";
  const sw = p.switches.length;
  p.switches.push(`${map.name} chest ${x},${y} opened`.slice(0, 32));
  const look = (name) => { const i = p.chars.findIndex((c) => c.name === name); return i > 0 ? i : null; };
  map.events.push({ x, y, pages: [
    { trigger: "talk", char: look("chest"), script: [{ op: "sfx", sfx: 5 }, { op: "give", item: 0 }, { op: "switch", sw, on: true }] },
    { cond: { sw, on: true }, trigger: "talk", char: look("open chest"), script: [{ op: "text", text: "It's empty." }] },
  ] });
  return null;
}

// ---------- battle zones ----------

export function newZone(p) {
  if (p.zones.length >= LIMITS.zones) return `A game can have up to ${LIMITS.zones} battle zones.`;
  p.zones.push({ name: `zone ${p.zones.length + 1}`, rate: 2, groups: p.groups.length ? [0] : [] });
  return null;
}

// Maps that used the zone lose it (those squares get no battles).
export function removeZone(p, i) {
  p.zones.splice(i, 1);
  for (const m of p.maps) {
    const b = m.battles;
    if (b.mode === "map") { if (b.zone === i) b.mode = "off"; else if (b.zone > i) b.zone--; }
    b.grid = b.grid.map((z) => (z === i ? -1 : z > i ? z - 1 : z));
  }
}

// a map with no random battles: grid is 16x16 squares of 8x8 tiles, -1 = none
export const noBattles = () => ({ mode: "off", zone: 0, grid: new Array(256).fill(-1) });

// "TOADCAP x2, SLIME": a group's name in menus
export function groupLabel(p, g) {
  const counts = new Map();
  for (const id of g.enemies) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, n]) => (p.enemies[id]?.name || "?") + (n > 1 ? ` x${n}` : "")).join(", ") || "(empty)";
}

// Switch an enemy between small and big. Growing keeps the picture in the
// top-left corner; shrinking cuts the right and bottom off.
export function resizeEnemy(e, size) {
  const from = e.size === "big" ? LIMITS.bigEnemy : LIMITS.smallEnemy;
  const to = size === "big" ? LIMITS.bigEnemy : LIMITS.smallEnemy;
  let px = "";
  for (let y = 0; y < to; y++)
    for (let x = 0; x < to; x++) px += x < from && y < from ? e.px[y * from + x] : "0";
  e.px = px; e.size = size;
}

export function removeClass(p, i) {
  if (p.classes.length <= 1) return "A game needs at least one class.";
  const k = p.party.findIndex((m) => m.cls === i);
  if (k >= 0) return `${p.party[k].name || "A party member"} is this class. Change their class first.`;
  p.classes.splice(i, 1);
  for (const m of p.party) if (m.cls > i) m.cls--;
  for (const it of p.items ?? []) if (it.cant) it.cant = it.cant.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c));
  return null;
}

export function switchName(p, n) { return p.switches[n] || `switch ${n + 1}`; }
export function counterName(p, n) { return p.variables[n] || `counter ${n + 1}`; }

// Make sure older or hand-edited projects have every field the app expects.
export function normalize(p) {
  if (p?.format !== "ez-rpg") throw new Error("This isn't an ez-rpg project file.");
  p.switches ??= [];
  p.variables ??= [];           // counters (v3)
  p.start ??= { map: 0, x: 0, y: 0, dir: "down" };
  for (const m of p.maps) {
    m.events ??= [];
    m.w ??= LIMITS.mapW;          // v1 maps were always one screen
    m.h ??= LIMITS.mapH;
  }
  // v4: classes and a party of 3. Older projects get one class with the
  // old hero's look, and three members of it.
  if (!p.classes?.length) p.classes = [{ name: "hero", char: 0 }];
  for (const c of p.classes) for (const [k, v] of Object.entries(CLASS_STATS)) c[k] ??= v;   // v5
  for (const c of p.classes) c.top ??= topStats(c);   // v7: levels
  p.spells ??= [];                                    // v8: spells
  for (const c of p.classes) c.spells ??= [];
  for (const e of p.enemies) { e.spell ??= -1; e.often ??= 1; }
  p.zones ??= [];                                     // v9: battle zones
  for (const m of p.maps) m.battles ??= noBattles();
  p.leveling ??= { ...LEVELING };
  p.enemies ??= [];
  // v6: battles are against groups. A v5 "start battle" step named one
  // enemy; it gets a group of just that enemy.
  p.groups ??= [];
  eachCommand(p, (c) => {
    if (c.op !== "battle" || c.group != null) return;
    let g = p.groups.findIndex((g) => g.enemies.length === 1 && g.enemies[0] === c.enemy);
    if (g < 0) { p.groups.push({ enemies: [c.enemy] }); g = p.groups.length - 1; }
    c.group = g;
    delete c.enemy;
  });
  p.party ??= [];
  const names = [p.chars[0]?.name || "hero", "ally", "friend"];
  for (let k = p.party.length; k < PARTY_SIZE; k++) p.party.push({ name: names[k], cls: 0 });
  p.party.length = PARTY_SIZE;
  for (const m of p.party) m.level ??= 1;
  p.items ??= [];                                     // v10: items and gold
  p.gold ??= 0;
  for (const m of p.party) m.items ??= [];
  for (const it of p.items) it.cant ??= [];           // v11: gear
  p.afterLosing ??= "gold";                           // v12: saves
  p.titleMap ??= null;                                // v13: title picture (a map)
  p.titleName ??= true;
  p.songs ??= [];                                     // v14: music
  p.music ??= {};
  for (const m of p.maps) m.song ??= null;
  p.vehicles ??= { ship: null, airship: null };       // v15: vehicles; tiles say
  for (const t of p.tiles) { t.ship ??= false; t.land ??= false; }   // who can cross
  p.commons ??= [];                                   // v16: common events
  p.version = VERSION;
  for (const c of p.chars) for (const d of DIRS) {
    c.frames[d] ??= [EMPTY_ART, EMPTY_ART];
    if (c.frames[d].length < 2) c.frames[d][1] = c.frames[d][0];
  }
  return p;
}
