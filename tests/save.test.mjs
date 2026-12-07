// The title screen and saving: the "save game" step, 3 logs in battery
// RAM, switching off and on, CONTINUE. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/[\0\s]+$/, "");
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
const gold = (e) => e.ram("gold") + e.ram("gold", 1) * 256;
const poke = (e, name, k, v) => { e.nes.cpu.mem[e.lbl[name] + k] = v; };
// someone right below the start (8,8) who offers to save
function saveP() {
  const p = clone(STARTER);
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [
    { op: "text", text: "Rest well." }, { op: "save" }, { op: "text", text: "Good luck!" }] }] });
  return p;
}
const romOf = (p) => buildRom(p, engineBytes()).rom;
const title = (rom, sram) => { const e = new Emu(rom, { title: true, sram }); e.frames(60); return e; };
// talk, past "Rest well." -> the log list
const toLogs = (e) => { e.press("a", 2, 40); e.press("a", 2, 40); };

test("title: the game's name, and only NEW GAME when nothing is saved", () => {
  const p = clone(STARTER);
  p.title = "The Long Road";
  const e = title(romOf(p));
  assert.equal(row(e, 10, 9, 13), "The Long Road", "centered on row 10");
  assert.equal(row(e, 17, 12, 8), "NEW GAME");
  assert.equal(e.ram("mn_n"), 1);
  e.press("a", 2, 60);
  assert.deepEqual([e.ram("map_id"), e.ram("px"), e.ram("py")], [0, 8, 8], "the start");
  p.title = "A Very Long Name For A Game Indeed";
  assert.equal(row(title(romOf(p)), 10, 4, 26), "A Very Long Name For A G", "24 letters at most");
});

test("save game: pick a log; it's written and the script goes on", () => {
  const e = new Emu(romOf(saveP()));
  e.frames(40);
  toLogs(e);
  assert.match(box(e), /Save in which log\?/);
  assert.deepEqual([3, 4, 5].map((r) => row(e, r, 4, 22)), ["LOG 1  EMPTY", "LOG 2  EMPTY", "LOG 3  EMPTY"]);
  assert.equal(e.ram("mn_sel"), 0, "the first empty log");
  e.press("down", 2, 4); e.press("a", 2, 40);
  assert.match(box(e), /Saved in log 2\./);
  assert.doesNotMatch(row(e, 4, 4, 22), /LOG/, "the window is closed");
  e.press("a", 2, 40);
  assert.match(box(e), /Good luck!/);
  const s = e.sram();
  assert.deepEqual([...s.slice(0x80, 0x83)], [0x45, 0x5a, 1], "log 2 is at $7880");
  assert.equal(s[0], 0, "log 1 is still empty");
  // B: nothing is saved and the script goes on
  const f = new Emu(romOf(saveP()));
  f.frames(40);
  toLogs(f);
  f.press("b", 2, 40);
  assert.match(box(f), /Good luck!/);
  assert.equal(f.sram()[0], 0);
});

test("switch off and on: CONTINUE loads the log, where and as it was saved", () => {
  const rom = romOf(saveP());
  const e = new Emu(rom);
  e.frames(40);
  poke(e, "gold", 0, 123); poke(e, "gold", 1, 0);
  poke(e, "switches", 3, 1); poke(e, "vars", 2, 7);
  poke(e, "pm_lv", 0, 4); poke(e, "pm_hpl", 1, 5);
  poke(e, "inv", 2, 3);                         // ARIN gets a MANA NUT
  toLogs(e);
  e.press("down", 2, 4); e.press("a", 2, 40);   // log 2
  const t = title(rom, e.sram());
  assert.deepEqual([row(t, 17, 12, 8), row(t, 18, 12, 8)], ["CONTINUE", "NEW GAME"]);
  assert.equal(t.ram("mn_n"), 2);
  t.press("a", 2, 40);
  assert.deepEqual([21, 22, 23].map((r) => row(t, r, 5, 22)), ["LOG 1  EMPTY", "LOG 2  ARIN      LV 4", "LOG 3  EMPTY"]);
  assert.equal(t.ram("mn_sel"), 1, "the cursor starts on the log that's used");
  t.press("a", 2, 80);
  assert.deepEqual([t.ram("map_id"), t.ram("px"), t.ram("py"), t.ram("pdir")], [0, 8, 8, 0]);
  assert.equal(gold(t), 123);
  assert.deepEqual([t.ram("switches", 3), t.ram("vars", 2), t.ram("pm_lv", 0), t.ram("pm_hpl", 1), t.ram("inv", 2)], [1, 7, 4, 5, 3]);
  assert.equal(t.ram("sv_cur"), 2);
  // saving again: the cursor starts on the log being played
  toLogs(t);
  assert.equal(t.ram("mn_sel"), 1);
});

test("CONTINUE: B goes back, an empty log can't be picked, NEW GAME starts fresh", () => {
  const rom = romOf(saveP());
  const e = new Emu(rom);
  e.frames(40);
  poke(e, "gold", 0, 99);
  toLogs(e);
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 40);   // log 3
  const t = title(rom, e.sram());
  t.press("a", 2, 40);
  assert.equal(t.ram("mn_sel"), 2);
  t.press("up", 2, 4); t.press("a", 2, 40);     // log 2 is empty
  assert.equal(t.ram("mn_n"), 3, "still picking");
  assert.equal(t.ram("map_id"), 0);
  t.press("b", 2, 40);
  assert.equal(row(t, 22, 5, 22), "", "the list is gone");
  assert.equal(t.ram("mn_n"), 2);
  t.press("down", 2, 4); t.press("a", 2, 80);   // NEW GAME
  assert.equal(gold(t), STARTER.gold);
  assert.equal(t.ram("sv_cur"), 0);
  toLogs(t);
  assert.equal(t.ram("mn_sel"), 0, "a new game's cursor starts on the first empty log");
});

test("a damaged log, or one from a game with fewer maps, isn't offered", () => {
  const rom = romOf(saveP());
  const e = new Emu(rom);
  e.frames(40);
  toLogs(e);
  e.press("a", 2, 40);                          // log 1
  const s = e.sram();
  assert.equal(title(rom, s).ram("mn_n"), 2);
  const bad = Uint8Array.from(s); bad[10] ^= 1;
  assert.equal(title(rom, bad).ram("mn_n"), 1, "the checksum doesn't match");
  const far = Uint8Array.from(s); far[4] = 9; far[3] = (far[3] + 9) & 255;
  assert.equal(title(rom, far).ram("mn_n"), 1, "map 10 doesn't exist");
});
