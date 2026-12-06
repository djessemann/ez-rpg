// Character looks: the game holds up to 32, each map uses up to 5, and the
// engine loads a map's looks into sprite slots 3-7 when you enter it.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, LIMITS, mapLooks } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

// a character whose art is unique to its number
function look(c) {
  let px = "";
  for (let k = 0; k < 256; k++) px += String(((k * (c + 3)) >> 3) % 4);
  return { name: `look ${c}`, pal: c % 4, frames: { down: [px, px], up: [px, px], left: [px, px], right: [px, px] } };
}

// 2bpp NES tile for the top-left 8x8 of a 16x16 art string
function tlTile(px) {
  const out = new Array(16).fill(0);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const v = +px[y * 16 + x];
      if (v & 1) out[y] |= 0x80 >> x;
      if (v & 2) out[y + 8] |= 0x80 >> x;
    }
  return out;
}

// village (map 0) gets people with looks 1-5, the house (map 1) looks 6-10
function project() {
  const p = clone(STARTER);
  while (p.chars.length < 11) p.chars.push(look(p.chars.length));
  for (const m of p.maps) for (const ev of m.events) for (const pg of ev.pages) pg.char = null;
  const person = (x, y, c) => ({ x, y, pages: [{ trigger: "talk", char: c, script: [{ op: "text", text: "Hi." }] }] });
  for (let i = 0; i < 5; i++) p.maps[0].events.push(person(2 + i, 2, 1 + i));
  for (let i = 0; i < 5; i++) p.maps[1].events.push(person(2 + i, 9, 6 + i));
  return p;
}

const slotTile = (e, slot) => {   // first tile of a sprite slot ($1000 + slot * $200)
  const ppu = e.nes.ppu, base = 0x1000 + slot * 0x200;
  return Array.from({ length: 16 }, (_, i) => ppu.vramMem[base + i]);
};

test("each map's looks are loaded into slots 3-7, and again after a door", () => {
  const p = project();
  const e = new Emu(buildRom(p, engineBytes()).rom);
  e.frames(40);
  const check = (first) => {
    for (let i = 0; i < 5; i++) {
      const c = first + i;
      assert.deepEqual(slotTile(e, 3 + i), tlTile(p.chars[c].frames.down[0]), `slot ${3 + i} should hold look ${c}`);
      assert.equal(e.ram("char_pal", 3 + i), p.chars[c].pal, `slot ${3 + i} palette`);
    }
  };
  check(1);
  assert.deepEqual(slotTile(e, 0), tlTile(p.chars[0].frames.down[0]), "the hero is in slot 0");
  for (let i = 0; i < 4; i++) { e.press("up", 2, 12); }   // onto the door at 8,4
  e.frames(20);
  assert.equal(e.ram("map_id"), 1);
  check(6);
  assert.deepEqual(slotTile(e, 0), tlTile(p.chars[0].frames.down[0]), "the hero is still in slot 0");
});

test("people point at their map's slot", () => {
  const p = project();
  const e = new Emu(buildRom(p, engineBytes()).rom);
  e.frames(40);
  const n = e.ram("ev_count");
  const slots = [];
  for (let i = 0; i < n; i++) if (e.ram("ev_spr", i) !== 0xff) slots.push(e.ram("ev_spr", i));
  assert.deepEqual(slots, [3, 4, 5, 6, 7]);
});

test("a map with too many looks gets a readable error", () => {
  const p = project();
  p.maps[0].events.push({ x: 2, y: 3, pages: [{ trigger: "talk", char: 9, script: [] }] });
  assert.equal(mapLooks(p.maps[0]).length, 6);
  assert.throws(() => buildRom(p, engineBytes()), /6 different character looks; the limit is 5/);
});

test("people sharing a look use one slot; 32 characters fit", () => {
  const p = project();
  while (p.chars.length < LIMITS.chars) p.chars.push(look(p.chars.length));
  p.maps[0].events.push({ x: 2, y: 3, pages: [{ trigger: "talk", char: 1, script: [] }] });
  assert.equal(mapLooks(p.maps[0]).length, 5);
  assert.ok(buildRom(p, engineBytes()).rom.length > 0);
  p.chars.push(look(32));
  assert.throws(() => buildRom(p, engineBytes()), /Too many characters/);
});
