// The sample game's save spot and ending: the journal keeper in the
// village saves; the hermit at the end of the east road fights with no
// running away, then the ending plays. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/\0/g, " ").trimEnd();
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };

test("sample: the journal keeper saves, then points to the hermit", () => {
  const p = clone(STARTER);
  p.start = { map: 0, x: 14, y: 4, dir: "up" };
  const e = boot(p);
  e.press("a", 2, 120);
  assert.match(box(e), /I keep the village/);
  e.press("a", 2, 40);
  assert.equal(row(e, 3, 4, 22), "LOG 1  EMPTY");
  e.press("a", 2, 40);
  assert.match(box(e), /Saved in log 1\./);
  e.press("a", 2, 120);
  assert.match(box(e), /A hermit waits/);
  assert.deepEqual([...e.sram().slice(0, 3)], [0x45, 0x5a, 1]);
});

test("sample: the hermit's fight can't be run from; winning plays the ending", () => {
  const p = clone(STARTER);
  p.start = { map: 2, x: 44, y: 3, dir: "up" };
  Object.assign(p.enemies[2], { atk: 1, hp: 30 });   // a harmless OGRE
  const e = boot(p);
  e.press("a", 2, 60);
  assert.match(box(e), /So you made it/);
  e.press("a", 2, 20);
  let runs = 0, noEscape = false, started = false;
  for (let i = 0; i < 400 && (e.ram("bt_on") || !started); i++) {
    if (row(e, 25, 5, 3) === "RUN" && runs < 3) { e.press("down", 2, 4); runs++; }
    e.press("a", 2, 0);
    for (let f = 0; f < 30; f++) {
      e.frames(1);
      started ||= !!e.ram("bt_on");
      noEscape ||= /There's no escape!/.test(box(e));
    }
    if (runs < 3 || !noEscape) assert.equal(e.ram("bt_on"), 1, "still fighting");
  }
  assert.equal(runs, 3);
  assert.ok(noEscape, "RUN says there's no escape");
  assert.equal(e.ram("bt_on"), 0, "won");
  e.frames(60);
  assert.match(box(e), /Well fought!/);
  let ending = false;
  for (let i = 0; i < 20 && row(e, 14, 12, 7) !== "THE END"; i++) {
    e.press("a", 2, 90);
    ending ||= /ARIN, BRUNO and CORA/.test(row(e, 11, 0, 32));
  }
  assert.ok(ending, "the ending text");
  assert.equal(row(e, 14, 12, 7), "THE END");
  e.press("a", 2, 90);
  assert.equal(row(e, 17, 12, 8), "NEW GAME", "back to the title screen");
});

test("start battle: running away not allowed goes into the ROM as bit 7", () => {
  const p = clone(STARTER);
  const ev = p.maps[0].events.find((v) => v.pages[0].script.some((c) => c.op === "battle"));
  ev.pages[0].script = [{ op: "battle", group: 3, run: false }];
  const a = buildRom(p, engineBytes()).rom;
  ev.pages[0].script = [{ op: "battle", group: 3 }];
  const b = buildRom(p, engineBytes()).rom;
  const diff = [...a.keys()].filter((i) => a[i] !== b[i]);
  assert.equal(diff.length, 1);
  assert.deepEqual([a[diff[0]], b[diff[0]]], [0x83, 0x03]);
});
