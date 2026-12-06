// Builds the starter project into a ROM, plays it in an emulator, and checks
// that walking, talking, switches and doors work. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, encodeText, textPages } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

const boot = (project = STARTER) => {
  const e = new Emu(buildRom(project, engineBytes()).rom);
  e.frames(30);
  return e;
};
const step = (e, dir, n = 1) => { for (let i = 0; i < n; i++) e.press(dir, 2, 12); };

test("text wraps to 26 columns, 3 lines a page; blank line = new page", () => {
  const pages = textPages("one two three four five six seven eight nine ten eleven twelve thirteen\n\nnext page");
  assert.ok(pages[0].every((l) => l.length <= 26));
  assert.deepEqual(pages[pages.length - 1], ["next page"]);
  const bytes = encodeText("hi\n\nthere");
  assert.deepEqual(bytes, [0x68, 0x69, 0x0c, 0x74, 0x68, 0x65, 0x72, 0x65, 0]);
});

test("game starts where the project says", () => {
  const e = boot();
  assert.equal(e.ram("map_id"), 0);
  assert.equal(e.ram("px"), 8);
  assert.equal(e.ram("py"), 8);
  assert.equal(e.ram("ev_count"), STARTER.maps[0].events.length);
});

test("hero walks, and solid tiles and people block the way", () => {
  const e = boot();
  step(e, "right", 2);
  assert.equal(e.ram("px"), 10);
  step(e, "down", 10);                 // tree border stops at y=13
  assert.equal(e.ram("py"), 13);
  const e2 = boot();
  step(e2, "right", 3); step(e2, "up", 3);   // elder stands at 11,5
  assert.equal(e2.ram("py"), 6);
});

test("talking shows text, sets a switch, and the next page takes over", () => {
  const e = boot();
  step(e, "right", 3); step(e, "up", 2);
  e.press("a", 2, 200);
  assert.equal(e.ram("box_open"), 1);
  e.press("a", 2, 120);                // page 2 of the message
  e.press("a", 2, 60);                 // close
  assert.equal(e.ram("box_open"), 0);
  assert.equal(e.ram("switches") & 1, 1);
  // second page of the elder's event now has the "talk" trigger
  const elder = 2;
  assert.equal(e.ram("ev_trig", elder), 0);
});

test("doors take you to other maps and back", () => {
  const e = boot();
  step(e, "up", 4);                    // walk onto the door at 8,4
  e.frames(20);
  assert.equal(e.ram("map_id"), 1);
  assert.deepEqual([e.ram("px"), e.ram("py")], [7, 7]);
  step(e, "down");
  e.frames(20);
  assert.equal(e.ram("map_id"), 0);
  assert.deepEqual([e.ram("px"), e.ram("py")], [8, 5]);
});

test("export catches broken projects with a readable message", () => {
  const p = clone(STARTER);
  p.maps[0].events[0].pages[0].script = [{ op: "warp", map: 9, x: 0, y: 0 }];
  assert.throws(() => buildRom(p, engineBytes()), /map that doesn't exist/);
});
