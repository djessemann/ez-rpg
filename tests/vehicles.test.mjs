// Ship and airship: board by walking on, sail only on sea tiles, get off
// onto land; fly over anything, land only where allowed. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, placeVehicle, removeMap, removeChar } from "../src/core/project.js";

const T = Object.fromEntries(STARTER.tiles.map((t, i) => [t.name, i]));
const step = (e, dir, n = 1) => { for (let i = 0; i < n; i++) e.press(dir, 2, 12); };

// map 0 becomes: grass on the left (x < 8), sea on the right, a tree in
// the sea at 9,4 and a grass island at 12,7
function sea({ ship = null, airship = null, start = 5, events = [], rom = false } = {}) {
  const p = normalize(clone(STARTER));
  const m = p.maps[0];
  m.events = events;
  m.cells = Array.from({ length: m.w * m.h }, (_, i) => ((i % m.w) < 8 ? T.grass : T.water));
  m.cells[4 * m.w + 9] = T.tree;
  m.cells[7 * m.w + 12] = T.grass;
  p.start = { map: 0, x: start, y: 7, dir: "right" };
  p.vehicles = { ship, airship };
  if (rom) return buildRom(p, engineBytes()).rom;
  const e = new Emu(buildRom(p, engineBytes()).rom);
  e.frames(30);
  return e;
}
const at = (e) => [e.ram("px"), e.ram("py"), e.ram("move_mode")];

test("the ship: walk on to board, sail the sea, stopped by land that isn't sea", () => {
  const e = sea({ ship: { map: 0, x: 8, y: 7, char: 1, sw: null } });
  assert.equal(e.ram("veh_ev"), 0, "the ship is event 0 on its map");
  step(e, "right", 2);
  assert.deepEqual(at(e), [7, 7, 0]);
  step(e, "right");
  assert.deepEqual(at(e), [8, 7, 1], "boarded");
  assert.equal(e.ram("ev_spr", 0), 0xff, "the ship event hides: the hero is drawn as it");
  step(e, "right", 2);
  assert.deepEqual(at(e), [10, 7, 1]);
  step(e, "left");
  step(e, "up", 3);                     // the tree at 9,4 isn't sea
  assert.deepEqual(at(e), [9, 5, 1]);
  step(e, "down", 2);
  step(e, "left");
  assert.deepEqual(at(e), [8, 7, 1]);
  step(e, "left");                      // grass: get off, the ship stays
  assert.deepEqual(at(e), [7, 7, 0]);
  assert.equal(e.ram("veh_x"), 8);
  assert.equal(e.ram("ev_x", 0), 8);
  assert.notEqual(e.ram("ev_spr", 0), 0xff, "the ship shows again");
  step(e, "right");
  assert.deepEqual(at(e), [8, 7, 1], "and boards again");
});

test("the ship can wait for a switch", () => {
  const e = sea({ ship: { map: 0, x: 8, y: 7, char: 1, sw: 5 } });
  assert.equal(e.ram("ev_spr", 0), 0xff, "not there while switch 6 is off");
  step(e, "right", 3);
  assert.deepEqual(at(e), [7, 7, 0], "the sea stops you without it");
});

test("the airship: fly over anything, land only where allowed", () => {
  const e = sea({ airship: { map: 0, x: 3, y: 7, char: 2, sw: null }, start: 2 });
  step(e, "right");
  assert.deepEqual(at(e), [3, 7, 2], "boarded");
  step(e, "right", 6);
  assert.deepEqual(at(e), [9, 7, 2], "over the sea");
  step(e, "up", 3);                     // and over the tree
  assert.deepEqual(at(e), [9, 4, 2]);
  e.press("a");
  assert.equal(e.ram("move_mode"), 2, "can't land on a tree");
  step(e, "down", 3);
  step(e, "right", 3);
  assert.deepEqual(at(e), [12, 7, 2]);
  e.press("a");
  assert.deepEqual(at(e), [12, 7, 0], "landed on the island");
  assert.equal(e.ram("veh_x", 1), 12);
  step(e, "right");                     // on foot again: the sea stops you
  assert.deepEqual(at(e), [12, 7, 0]);
});

test("vehicles go in the ROM header and count as looks on their map", () => {
  const p = normalize(clone(STARTER));
  p.vehicles = { ship: { map: 1, x: 3, y: 4, char: 5, sw: null }, airship: null };
  const { rom } = buildRom(p, engineBytes());
  const H = 16 + 0 * 0x4000;
  assert.deepEqual([...rom.slice(H + 192, H + 200)], [2, p.maps[1].events.length, 3, 4, 0, 0, 0, 0]);
  p.vehicles.ship.x = 99;
  assert.throws(() => buildRom(p, engineBytes()), /ship is off its map/);
});

test("saved in the ship, CONTINUE puts you back in it", () => {
  const opts = { ship: { map: 0, x: 8, y: 7, char: 1, sw: null },
    events: [{ x: 9, y: 6, pages: [{ trigger: "talk", char: 3, script: [{ op: "text", text: "Rest." }, { op: "save" }] }] }] };
  const rom = sea({ ...opts, rom: true });
  const e = new Emu(rom);
  e.frames(30);
  step(e, "right", 4);                  // board, sail to 9,7
  assert.deepEqual(at(e), [9, 7, 1]);
  e.press("up", 2, 12);                 // face the sailor
  e.press("a", 2, 40); e.press("a", 2, 40); e.press("a", 2, 40); e.press("a", 2, 40);
  const f = new Emu(rom, { title: true, sram: e.sram() });
  f.frames(60);
  f.press("a", 2, 40);                  // CONTINUE
  f.press("a", 2, 90);                  // log 1
  assert.deepEqual(at(f), [9, 7, 1], "still in the ship");
  assert.equal(f.ram("ev_spr", 1), 0xff, "the ship (event 1) stays hidden");
  step(f, "left", 2);                   // sail back and get off
  assert.deepEqual(at(f), [7, 7, 0]);
  assert.equal(f.ram("veh_x"), 8);
});

test("placing: the ship look by name, not on someone, the map's limits, kept references", () => {
  const p = normalize(clone(STARTER));
  const ev = p.maps[0].events[0];
  assert.match(placeVehicle(p, "ship", 0, ev.x, ev.y), /Someone is already there/);
  assert.equal(placeVehicle(p, "ship", 1, 2, 2), null);
  assert.equal(p.chars[p.vehicles.ship.char].name, "ship");
  assert.match(placeVehicle(p, "airship", 1, 2, 2), /other vehicle/);
  assert.equal(placeVehicle(p, "ship", 1, 3, 3), null, "moving it");
  assert.deepEqual([p.vehicles.ship.x, p.vehicles.ship.y], [3, 3]);
  assert.match(removeMap(p, 1), /ship is on this map/);
  assert.match(removeChar(p, p.vehicles.ship.char), /ship uses this look/);
  buildRom(p, engineBytes());
  p.maps[1].events.push({ x: 3, y: 3, pages: [{ trigger: "talk", char: null, script: [] }] });
  assert.throws(() => buildRom(p, engineBytes()), /ship is on top of someone/);
});
