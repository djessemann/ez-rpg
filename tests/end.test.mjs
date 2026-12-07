// The "the end" step (an ending screen, then the title screen) and the
// "game over" step. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, encodeEnding } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/\0/g, " ").trimEnd();
const gold = (e) => e.ram("gold") + e.ram("gold", 1) * 256;
const poke = (e, name, k, v) => { e.nes.cpu.mem[e.lbl[name] + k] = v; };
const noPeople = (e) => [...Array(64).keys()].every((k) => e.ram("oam", k * 4) >= 0xef);
// someone right below the start (8,8)
function withPerson(script) {
  const p = clone(STARTER);
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script }] });
  return p;
}
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };

test("the end: the ending page by page, centered, then THE END, then the title screen", () => {
  const e = boot(withPerson([{ op: "text", text: "You did it!" }, { op: "theend", text: "And so peace came back to the land.\n\nThanks for playing!" }, { op: "text", text: "never shown" }]));
  e.press("a", 2, 60); e.press("a", 2, 150);
  assert.deepEqual([row(e, 11, 0, 32), row(e, 13, 0, 32)], ["   And so peace came back to", "           the land."]);
  assert.ok(noPeople(e), "nobody on the ending screen");
  e.press("a", 2, 90);
  assert.deepEqual([row(e, 11, 0, 32), row(e, 13, 0, 32)], ["      Thanks for playing!", ""], "the next page, the old one cleared");
  e.press("a", 2, 60);
  assert.equal(row(e, 11, 0, 32), "");
  assert.equal(row(e, 14, 12, 7), "THE END");
  e.press("b", 2, 60);
  assert.equal(row(e, 14, 12, 7), "THE END", "B doesn't leave it");
  e.press("a", 2, 60);
  assert.equal(row(e, 17, 12, 8), "NEW GAME", "the title screen");
});

test("game over step: GAME OVER, then the last save; never saved: the title screen", () => {
  const p = withPerson([{ op: "text", text: "Wrong answer." }, { op: "gameover" }]);
  p.maps[0].events.push({ x: 9, y: 8, pages: [{ trigger: "talk", char: 1, script: [{ op: "save" }] }] });
  // never saved
  const e = boot(p);
  e.press("a", 2, 60); e.press("a", 2, 90);
  assert.equal(row(e, 14, 11, 9), "GAME OVER");
  assert.ok(noPeople(e));
  e.press("a", 2, 60);
  assert.equal(row(e, 17, 12, 8), "NEW GAME");
  // saved (on the right, at 9,8), then gold changes, then game over
  const f = boot(p);
  poke(f, "gold", 0, 42); poke(f, "gold", 1, 0);
  f.press("right", 2, 20); f.press("a", 2, 40); f.press("a", 2, 40); f.press("a", 2, 30);
  poke(f, "gold", 0, 1);
  f.press("down", 2, 20); f.press("a", 2, 60); f.press("a", 2, 90);
  assert.equal(row(f, 14, 11, 9), "GAME OVER");
  f.press("a", 2, 90);
  assert.equal(gold(f), 42);
  assert.deepEqual([f.ram("map_id"), f.ram("px"), f.ram("py"), f.ram("pdir")], [0, 8, 8, 3], "where they saved, facing right");
  f.press("left", 2, 30);
  assert.equal(f.ram("px"), 7, "the game goes on");
});

test("the ending's text: wrapped like other text, each line centered", () => {
  const s = (t) => String.fromCharCode(...encodeEnding(t));
  assert.equal(s("Hi"), "            Hi\0");
  assert.equal(s("a\nb\nc\nd"), "            a\n            b\n            c\f            d\0", "3 lines a page");
  const { rom } = buildRom(withPerson([{ op: "theend", text: "Bye" }, { op: "gameover" }]), engineBytes());
  assert.ok(rom.length > 0);
});
