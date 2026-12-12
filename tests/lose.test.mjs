// After losing a battle: the game's "after losing" setting. Wake up at the
// save spot with half the gold, or GAME OVER and back to the last save.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, VERSION } from "../src/core/project.js";

const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/[\0\s]+$/, "");
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
const gold = (e) => e.ram("gold") + e.ram("gold", 1) * 256;
const poke = (e, name, k, v) => { e.nes.cpu.mem[e.lbl[name] + k] = v; };
const where = (e) => [e.ram("map_id"), e.ram("px"), e.ram("py"), e.ram("pdir")];

// The hero stands above the practice-battle soldier (village 5,12), whose
// TOADCAP can't lose; someone who saves stands on the left (4,11).
function setup(afterLosing) {
  const p = clone(STARTER);
  p.afterLosing = afterLosing;
  p.start = { map: 0, x: 5, y: 11, dir: "down" };
  Object.assign(p.enemies[0], { hp: 999, atk: 255, def: 255, agi: 255 });
  p.maps[0].events.push({ x: 4, y: 11, pages: [{ trigger: "talk", char: 1, script: [{ op: "save" }] }] });
  return p;
}
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
// face left, save in log 1 (past "Saved in log 1."), face down again
const save = (e) => { e.press("left", 2, 20); e.press("a", 2, 40); e.press("a", 2, 40); e.press("a", 2, 30); e.press("down", 2, 20); };
// talk to the soldier and press A until everyone has fallen and the battle is gone
function lose(e) {
  e.press("a", 2, 120); e.press("a", 2, 20);
  let seen = false;
  for (let i = 0; i < 400; i++) {
    e.press("a", 2, 0);
    for (let f = 0; f < 30; f++) { e.frames(1); if (e.ram("bt_on")) seen = true; else if (seen) return; }
  }
  assert.fail("the battle didn't end");
}
const toGameOver = (e) => {
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 300 && row(e, 14, 11, 9) !== "GAME OVER"; i++) e.press("a", 2, 30);
  assert.equal(row(e, 14, 11, 9), "GAME OVER");
  e.frames(60);
};

test("wake up: never saved, so at the start, with full HP and MP and half the gold", () => {
  const p = setup("gold");
  p.start = { map: 0, x: 5, y: 11, dir: "down" };
  const e = boot(p);
  poke(e, "switches", 2, 1);
  lose(e);
  e.frames(90);
  assert.match(box(e), /The party wakes up\.\|Half the gold is gone\./);
  assert.deepEqual(where(e), [0, 5, 11, 0], "the start");
  assert.equal(gold(e), STARTER.gold >> 1);
  for (const k of [0, 1, 2]) {
    assert.equal(e.ram("pm_hpl", k), e.ram("pm_mhpl", k), `member ${k + 1}'s HP`);
    assert.equal(e.ram("pm_mpl", k), e.ram("pm_mmpl", k), `member ${k + 1}'s MP`);
  }
  assert.equal(e.ram("switches", 2), 1, "everything else is kept");
  e.press("a", 2, 30);
  assert.doesNotMatch(box(e), /wakes/, "the box closes");
  e.press("up", 2, 30);
  assert.equal(e.ram("py"), 10, "the game goes on");
});

test("wake up: at the save spot; no gold means no line about it", () => {
  const e = boot(setup("gold"));
  save(e);
  poke(e, "gold", 0, 0); poke(e, "gold", 1, 0);
  lose(e);
  e.frames(90);
  assert.equal(box(e).split("|")[0], "The party wakes up.");
  assert.doesNotMatch(box(e), /gold/);
  assert.deepEqual(where(e), [0, 5, 11, 2], "where they saved, facing the way they did");
  assert.equal(e.ram("sv_cur"), 1, "still playing log 1");
});

test("back to the last save: GAME OVER, then the log as it was saved", () => {
  const e = boot(setup("save"));
  poke(e, "gold", 0, 77); poke(e, "gold", 1, 0);
  save(e);
  poke(e, "gold", 0, 5);
  poke(e, "switches", 3, 1);                    // happens after the save: lost
  toGameOver(e);
  e.press("a", 2, 90);
  assert.equal(e.ram("bt_on"), 0);
  assert.deepEqual(where(e), [0, 5, 11, 2]);
  assert.equal(gold(e), 77);
  assert.equal(e.ram("switches", 3), 0);
  assert.equal(e.ram("pm_hpl", 0), 24, "HP as saved");
  e.press("down", 2, 20); e.press("right", 2, 30);
  assert.equal(e.ram("px"), 6, "the game goes on");
});

test("back to the last save: never saved, so the title screen", () => {
  const e = boot(setup("save"));
  toGameOver(e);
  e.press("a", 2, 60);
  assert.equal(row(e, 17, 12, 8), "NEW GAME");
});

test("the setting goes into the ROM; old projects wake up with half the gold", () => {
  const rom = (p) => buildRom(p, engineBytes()).rom;
  const H = 16;
  assert.equal(rom(setup("gold"))[H + 185], 1);
  assert.equal(rom(setup("save"))[H + 185], 0);
  const old = clone(STARTER);
  delete old.afterLosing; old.version = 11;
  normalize(old);
  assert.equal(old.afterLosing, "gold");
  assert.equal(old.version, VERSION);
});
