// Playtest tools: they poke the running game's memory (core/debug.js) and
// the engine acts on it. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize } from "../src/core/project.js";
import { healAll, addGold, setSwitch, switchOn, setFlag, GHOST, NO_BATTLES, goTo } from "../src/core/debug.js";

const T = Object.fromEntries(STARTER.tiles.map((t, i) => [t.name, i]));
const step = (e, dir, n = 1) => { for (let i = 0; i < n; i++) e.press(dir, 2, 12); };
const at = (e) => [e.ram("map_id"), e.ram("px"), e.ram("py")];

// map 0: grass with a wall of water at x = 9; random battles everywhere, often
function field() {
  const p = normalize(clone(STARTER));
  const m = p.maps[0];
  m.events = [];
  m.cells = Array.from({ length: m.w * m.h }, (_, i) => ((i % m.w) === 9 ? T.water : T.grass));
  m.battles = { ...m.battles, mode: "map", zone: 0 };
  p.zones[0].rate = 1;
  p.start = { map: 0, x: 8, y: 7, dir: "right" };
  return p;
}
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(30); return e; };

test("walk through anything", () => {
  const p = field();
  p.maps[0].battles.mode = "off";
  const e = boot(p);
  step(e, "right");
  assert.deepEqual(at(e), [0, 8, 7], "the water stops you");
  setFlag(e.nes.cpu.mem, e.lbl, GHOST, true);
  step(e, "right", 2);
  assert.deepEqual(at(e), [0, 10, 7], "not any more");
  step(e, "right", 10);
  assert.deepEqual(at(e), [0, 15, 7], "but the map's edge does");
});

test("no random battles", () => {
  const walk = (e) => { for (let i = 0; i < 20; i++) { step(e, "left"); step(e, "right"); if (e.ram("bt_on")) return true; } return false; };
  assert.ok(walk(boot(field())), "battles come without it");
  const e = boot(field());
  setFlag(e.nes.cpu.mem, e.lbl, NO_BATTLES, true);
  assert.ok(!walk(e), "none with it");
});

test("jump to a map, flip a switch, heal, add gold", () => {
  const p = field();
  p.maps[0].battles.mode = "off";
  // someone on map 1 whose look changes with switch 3
  p.maps[1].events = [{ x: 2, y: 2, pages: [{ trigger: "talk", char: 1, script: [] }, { cond: { sw: 3, on: true }, trigger: "talk", char: 4, script: [] }] }];
  const e = boot(p);
  const mem = e.nes.cpu.mem, lbl = e.lbl;
  goTo(mem, lbl, 1, 5, 6);
  e.frames(10);
  assert.deepEqual(at(e), [1, 5, 6]);
  const look = () => e.ram("ev_spr", 0);
  const before = look();
  setSwitch(mem, lbl, 3, true);
  e.frames(4);
  assert.ok(switchOn(mem, lbl, 3));
  assert.notEqual(look(), before, "the page with the switch takes over right away");
  setSwitch(mem, lbl, 3, false);
  e.frames(4);
  assert.equal(look(), before);
  mem[lbl.pm_hpl] = 1; mem[lbl.pm_hph] = 0; mem[lbl.pm_mpl + 2] = 0;
  healAll(mem, lbl);
  assert.deepEqual([e.ram("pm_hpl"), e.ram("pm_mpl", 2)], [e.ram("pm_mhpl"), e.ram("pm_mmpl", 2)]);
  assert.equal(addGold(mem, lbl, 1000), 1000 + p.gold);
  assert.equal(addGold(mem, lbl, 99999), 65535, "stops at the most");
});
