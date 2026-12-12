// The library: ready-made tiles, characters, enemies and songs copy into a
// game and still export and play. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, LIMITS } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { LIBRARY } from "../src/core/library.js";
import { clone, normalize, addLibraryTile, addLibraryChar, addLibraryEnemy, addSong, removeSong } from "../src/core/project.js";

const fresh = () => normalize(clone(STARTER));

function addAll(p) {
  for (const t of LIBRARY.tiles) assert.equal(addLibraryTile(p, t), null, t.name);
  for (const c of LIBRARY.chars) assert.equal(addLibraryChar(p, c), null, c.name);
  for (const e of LIBRARY.enemies) assert.equal(addLibraryEnemy(p, e), null, e.name);
  while (p.songs.length > LIMITS.songs - LIBRARY.songs.length) removeSong(p, p.songs.length - 1);
  for (const s of LIBRARY.songs) assert.equal(addSong(p, clone(s)), null, s.name);
}

test("the library has the things it promises", () => {
  assert.ok(LIBRARY.tiles.length >= 15);
  assert.ok(LIBRARY.chars.length >= 5);
  assert.ok(LIBRARY.enemies.length >= 3);
  assert.ok(LIBRARY.songs.length >= 4);
  for (const t of LIBRARY.tiles) assert.equal(t.px.length, 256, t.name);
  for (const c of LIBRARY.chars) for (const f of Object.values(c.frames)) assert.deepEqual(f.map((x) => x.length), [256, 256], c.name);
  for (const e of LIBRARY.enemies) assert.equal(e.px.length, LIMITS.smallEnemy ** 2, e.name);
});

test("everything in the library copies into the sample game, and it still exports", () => {
  const p = fresh();
  const n = { tiles: p.tiles.length, chars: p.chars.length, enemies: p.enemies.length };
  addAll(p);
  assert.equal(p.tiles.length, n.tiles + LIBRARY.tiles.length);
  assert.equal(p.chars.length, n.chars + LIBRARY.chars.length);
  assert.equal(p.enemies.length, n.enemies + LIBRARY.enemies.length);
  // the sample game's palettes are the ones the library was drawn in: exact matches
  const king = p.chars.find((c) => c.name === "king");
  assert.equal(king.pal, 1);
  assert.deepEqual(king.frames, LIBRARY.chars.find((c) => c.name === "king").frames);
  const bridge = p.tiles.find((t) => t.name === "bridge");
  assert.equal(bridge.solid, false);
  assert.equal(p.tiles.find((t) => t.name === "mountain").solid, true);
  assert.equal(p.tiles.find((t) => t.name === "sand").land, true);
  // the enemies go in a group, the tiles and a library look on a map
  p.groups.push({ enemies: LIBRARY.enemies.map((_, k) => n.enemies + k) });
  p.maps[1].cells[0] = n.tiles;
  assert.doesNotThrow(() => buildRom(p, engineBytes()));
});

test("copying again says it's already there; full lists say so", () => {
  const p = fresh();
  assert.equal(addLibraryTile(p, LIBRARY.tiles[0]), null);
  assert.match(addLibraryTile(p, LIBRARY.tiles[0]), /already have this tile/);
  while (p.chars.length < LIMITS.chars) p.chars.push(clone(p.chars[0]));
  assert.match(addLibraryChar(p, LIBRARY.chars[0]), /up to 32 looks/);
});

test("in a game with other palettes, library art takes the closest palette", () => {
  const p = fresh();
  // only palette 2 has greens now; the bush must use it, with its colors moved over
  p.palettes.bg = [[0x0f, 0x00, 0x10, 0x30], [0x0f, 0x06, 0x16, 0x26], [0x0f, 0x0a, 0x1a, 0x2a], [0x0f, 0x01, 0x11, 0x21]];
  const bush = LIBRARY.tiles.find((t) => t.name === "bush");
  assert.equal(addLibraryTile(p, bush), null);
  const t = p.tiles.at(-1);
  assert.equal(t.pal, 2);
  assert.equal(t.px.length, 256);
  // a pink look goes to the pink sprite palette even when it isn't exact
  p.palettes.spr = [[0x0f, 0x0f, 0x12, 0x37], [0x0f, 0x0f, 0x16, 0x37], [0x0f, 0x0f, 0x00, 0x37], [0x0f, 0x0f, 0x24, 0x37]];
  assert.equal(addLibraryChar(p, LIBRARY.chars.find((c) => c.name === "princess")), null);
  assert.equal(p.chars.at(-1).pal, 3);
});

test("a library enemy group fights in the real game", () => {
  const p = fresh();
  for (const e of LIBRARY.enemies) addLibraryEnemy(p, e);
  const first = p.enemies.length - LIBRARY.enemies.length;
  p.groups.push({ enemies: [first, first + 1, first + 2] });
  const g = p.groups.length - 1;
  for (const m of p.party) m.level = 12;
  for (const c of p.classes) c.spells = [];
  p.start = { map: 0, x: 5, y: 11, dir: "down" };
  const tr = p.maps[0].events.find((ev) => ev.pages[0].script.some((c) => c.op === "battle"));
  for (const pg of tr.pages) for (const c of pg.script) if (c.op === "battle") c.group = g;
  const e = new Emu(buildRom(p, engineBytes()).rom);
  e.frames(60);
  e.press("a", 2, 120); e.press("a", 2, 20);
  let seen = false, j = 0;
  for (; j < 600 && (e.ram("bt_on") || j < 5); j++) { if (e.ram("bt_on")) seen = true; e.press("a", 2, 0); e.frames(30); }
  assert.ok(seen, "the battle started");
  assert.equal(e.ram("bt_on"), 0, "the battle ended");
});
