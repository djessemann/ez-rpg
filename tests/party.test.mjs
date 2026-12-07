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

test("the hero is always drawn first; the others take turns, so a crowded row blinks", () => {
  const e = boot(clone(STARTER));
  const tile = (k) => e.ram("oam", k * 4 + 1);  // tile of sprite k
  const first = new Set(), next = new Set();
  for (let i = 0; i < 12; i++) { e.frames(1); first.add(tile(0) & 0xe0); next.add(tile(4) & 0xe0); }
  assert.deepEqual([...first], [0], "the hero (slot 0) every frame");
  assert.ok(next.size >= 3, `the next person came from ${next.size} different slots`);
});

test("each member's look, palette and name go into the ROM", () => {
  const p = clone(STARTER);
  p.party[1].name = "Zed";
  const { rom } = buildRom(p, engineBytes());
  const H = 16;                                 // header at bank 0, $8000
  assert.equal(rom[H + 4], 12, "format version");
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

// screen y of every sprite that shows (OAM y is one above the screen row)
const shownY = (e) => { const out = []; for (let k = 0; k < 64; k++) { const y = e.ram("oam", k * 4); if (y < 0xef) out.push({ y: y + 1, x: e.ram("oam", k * 4 + 3) }); } return out; };

test("people don't show through the text box or the yes/no window", () => {
  const p = clone(STARTER);
  p.maps[0].events.push(
    { x: 2, y: 12, pages: [{ trigger: "talk", char: 2, script: [] }] },     // in the box's rows
    { x: 12, y: 7, pages: [{ trigger: "talk", char: 2, script: [] }] },     // under the yes/no window
    { x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script: [{ op: "text", text: "Hello." }, { op: "ask", text: "Ready?", sw: 0 }] }] });
  const e = boot(p);
  const inBox = () => shownY(e).filter((s) => s.y > 152 && s.y < 224);
  const inYesNo = () => shownY(e).filter((s) => s.y > 104 && s.y < 144 && s.x > 168 && s.x < 240);
  assert.ok(inBox().length > 0 && inYesNo().length > 0, "both people show at first");
  e.press("a", 2, 60);
  assert.deepEqual(inBox(), [], "nobody over the text box");
  assert.ok(inYesNo().length > 0, "the window isn't up yet");
  e.press("a", 2, 60);
  assert.deepEqual(inYesNo(), [], "nobody over the yes/no window");
  e.press("a", 2, 60);
  assert.ok(inBox().length > 0 && inYesNo().length > 0, "both are back after the talk");
});

test("5 people side by side: each one blinks briefly, not one for long", () => {
  const p = clone(STARTER);
  for (let x = 2; x <= 6; x++) p.maps[0].events.push({ x, y: 3, pages: [{ trigger: "talk", char: 2, script: [] }] });
  const e = boot(p);
  const line = 3 * 16 + 4, dark = { 2: "", 3: "", 4: "", 5: "", 6: "" };
  for (let f = 0; f < 120; f++) {
    e.frames(1);
    let n = 0; const shown = new Set();     // the NES shows the first 8 sprites on a line
    for (let k = 0; k < 64; k++) {
      const y = e.ram("oam", k * 4) + 1;
      if (y < 240 && line >= y && line < y + 8 && ++n <= 8) shown.add(e.ram("oam", k * 4 + 3) >> 4);
    }
    for (const x in dark) dark[x] += shown.has(+x) ? "." : "X";
  }
  for (const [x, s] of Object.entries(dark)) {
    const longest = Math.max(0, ...(s.match(/X+/g) ?? []).map((r) => r.length));
    const share = (s.match(/X/g) ?? []).length / 120;
    assert.ok(longest <= 2, `person at x ${x} is off ${longest} frames in a row: ${s}`);
    assert.ok(share > 0.1 && share < 0.35, `person at x ${x} is off ${Math.round(share * 100)}% of the time`);
  }
});
