// The party of 3: they follow the leader in a line, stack up after a door,
// blink instead of vanishing when crowded. Classes and party in the editor
// data. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, removeChar, removeClass, addClass, memberChar } from "../src/core/project.js";

const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const step = (e, dir) => e.press(dir, 2, 12);
const tileOf = (e, k) => [e.ram("fl_x", k), e.ram("fl_y", k)];
const hero = (e) => [e.ram("px"), e.ram("py")];

test("the party starts stacked on the leader and walks in a line behind", () => {
  const e = boot(clone(STARTER));               // village, 8,8
  assert.deepEqual([tileOf(e, 0), tileOf(e, 1)], [[8, 8], [8, 8]]);
  step(e, "right");
  assert.deepEqual([hero(e), tileOf(e, 0), tileOf(e, 1)], [[9, 8], [8, 8], [8, 8]]);
  step(e, "right");
  assert.deepEqual([hero(e), tileOf(e, 0), tileOf(e, 1)], [[10, 8], [9, 8], [8, 8]]);
  step(e, "down");
  assert.deepEqual([hero(e), tileOf(e, 0), tileOf(e, 1)], [[10, 9], [10, 8], [9, 8]]);
  assert.equal(e.ram("fl_dir", 0), 3, "2nd member faces right (the way they last stepped)");
  // they never block: walk back into them
  step(e, "up");
  assert.deepEqual([hero(e), tileOf(e, 0), tileOf(e, 1)], [[10, 8], [10, 9], [10, 8]]);
});

test("after a door the party stacks on the leader again", () => {
  const p = clone(STARTER);
  p.start = { map: 0, x: 8, y: 12, dir: "down" };   // the village exit is at 8,14
  const e = boot(p);
  step(e, "down"); step(e, "down");
  e.frames(60);
  assert.notEqual(e.ram("map_id"), 0, "went through the exit");
  assert.deepEqual([tileOf(e, 0), tileOf(e, 1)], [hero(e), hero(e)]);
});

test("people take turns being drawn first, so a crowded row blinks", () => {
  const e = boot(clone(STARTER));
  const firstTile = () => e.ram("oam", 1);      // tile of the first sprite
  const seen = new Set();
  for (let i = 0; i < 12; i++) { e.frames(1); seen.add(firstTile() & 0xe0); }
  assert.ok(seen.size >= 3, `first sprite came from ${seen.size} different slots`);
});

test("each member's look, palette and name go into the ROM", () => {
  const p = clone(STARTER);
  p.party[1].name = "Zed";
  const { rom } = buildRom(p, engineBytes());
  const H = 16;                                 // header at bank 0, $8000
  assert.equal(rom[H + 4], 10, "format version");
  for (let k = 0; k < 3; k++) assert.equal(rom[H + 38 + k], p.chars[memberChar(p, k)].pal);
  const name = (k) => String.fromCharCode(...rom.slice(H + 46 + k * 9, H + 46 + k * 9 + 9)).replace(/\0.*$/, "");
  assert.deepEqual([0, 1, 2].map(name), ["ARIN", "Zed", "CORA"]);
});

test("the 2nd and 3rd members' art is loaded into sprite slots 1 and 2", () => {
  const p = clone(STARTER);
  const vram = boot(p).nes.ppu.vramMem;
  for (const k of [1, 2]) {
    // the same art a ROM with that member as leader loads into slot 0
    const q = clone(p); q.party[0].cls = p.party[k].cls;
    const lead = boot(q).nes.ppu.vramMem;
    assert.deepEqual(Array.from(vram.slice(0x1000 + k * 0x200, 0x1200 + k * 0x200)),
      Array.from(lead.slice(0x1000, 0x1200)), `slot ${k}`);
  }
});

test("classes and looks keep references valid", () => {
  const p = clone(STARTER);
  assert.match(removeChar(p, 4), /soldier/, "a class still uses the soldier look");
  assert.match(removeClass(p, 1), /BRUNO/, "a member is still a soldier");
  p.party[1].cls = 0;
  assert.equal(removeClass(p, 1), null);
  assert.equal(p.party[2].cls, 1, "the mage moved down a place");
  assert.equal(p.classes[1].name, "mage");
  while (p.classes.length < 8) assert.equal(addClass(p), null);
  assert.match(addClass(p), /up to 8/);
  // removing an unused look shifts class looks down
  const q = clone(STARTER);
  assert.equal(removeChar(q, 3), null);         // the sister
  assert.deepEqual(q.classes.map((c) => c.char), [0, 3, 4]);
});

test("old projects get one class and a party of 3", () => {
  const p = clone(STARTER);
  delete p.classes; delete p.party;
  normalize(p);
  assert.deepEqual(p.classes, [{ name: "hero", char: 0, hp: 20, mp: 0, str: 10, agi: 8, def: 6,
    top: { hp: 160, mp: 0, str: 60, agi: 48, def: 36 }, spells: [] }]);
  assert.deepEqual(p.party.map((m) => m.level), [1, 1, 1]);
  assert.deepEqual(p.party.map((m) => m.cls), [0, 0, 0]);
  assert.equal(p.party[0].name, "hero");
  buildRom(p, engineBytes());
});

test("export explains a broken party", () => {
  const p = clone(STARTER);
  p.classes[1].char = 99;
  assert.throws(() => buildRom(p, engineBytes()), /soldier" has no look/);
  const q = clone(STARTER);
  q.party[2].cls = 9;
  assert.throws(() => buildRom(q, engineBytes()), /member 3 has no class/);
});
