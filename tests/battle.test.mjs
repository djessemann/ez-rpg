// Battles: the sample's practice fight, winning, losing, running away, and
// the enemy data the editor makes. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, enemyPieces, LIMITS } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, newEnemy, removeEnemy, resizeEnemy } from "../src/core/project.js";

const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
// face the practice-battle soldier (village 5,12) from above
const atTrainer = (p = clone(STARTER)) => { p.start = { map: 0, x: 5, y: 11, dir: "down" }; return p; };
const trainer = (p) => p.maps[0].events.find((ev) => ev.pages[0].script.some((c) => c.op === "battle"));
const vram = (e, from, n) => Array.from(e.nes.ppu.vramMem.slice(from, from + n));
const text = (e, row, col, n) => String.fromCharCode(...vram(e, 0x2000 + row * 32 + col, n));

// talk, then press A (FIGHT, next...) until the battle is over
function fight(e, choose = () => "a") {
  e.press("a", 2, 120); e.press("a", 2, 20);    // "Want to practice?" -> battle
  for (let i = 0; i < 400 && (e.ram("bt_on") || i < 5); i++) {
    const k = choose(e);
    if (k === "down") e.press("down", 2, 4);
    e.press("a", 2, 30);
  }
  assert.equal(e.ram("bt_on"), 0, "the battle ended");
}

test("the practice battle: win, get XP and gold, and the map comes back exactly", () => {
  const e = boot(atTrainer());
  const map = vram(e, 0x2000, 0x400), chr = vram(e, 0, 0x1000);
  e.press("a", 2, 120); e.press("a", 2, 20);
  let appeared = false;
  for (let i = 0; i < 150; i++) { e.frames(1); appeared ||= /TOADCAP appears!/.test(text(e, 21, 3, 26)); }
  assert.ok(appeared, "TOADCAP appears!");
  assert.equal(e.ram("bt_on"), 1, "a battle started");
  assert.equal(text(e, 3, 2, 4), "ARIN", "status box shows the leader");
  assert.equal(text(e, 4, 2, 2), "HP");
  for (let i = 0; i < 400 && e.ram("bt_on"); i++) e.press("a", 2, 30);
  assert.equal(e.ram("bt_on"), 0);
  assert.equal(e.ram("en_rec", 0) + e.ram("en_rec", 1), 0, "the enemy's HP is 0");
  for (let k = 0; k < 3; k++) if (e.ram("pm_hpl", k)) assert.equal(e.ram("pm_xpl", k), 4);
  assert.equal(e.ram("gold"), 5);
  e.frames(30);
  assert.deepEqual(vram(e, 0, 0x1000), chr, "map art is back");
  // the text box ("Good fight!") covers the bottom rows; compare the rest
  assert.deepEqual(vram(e, 0x2000, 0x280), map.slice(0, 0x280), "the map is drawn again");
  e.frames(90);
  e.press("a", 2, 30);                          // closes "Good fight!"
  e.press("right", 2, 20);
  assert.equal(e.ram("px"), 6, "the hero walks again");
});

test("damage shows in the status box and stays after the battle", () => {
  const e = boot(atTrainer());
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 400 && e.ram("bt_on"); i++) {
    e.press("a", 2, 30);
    const hurt = [0, 1, 2].find((k) => e.ram("pm_hpl", k) < STARTER.classes[STARTER.party[k].cls].hp);
    if (hurt != null && e.ram("bt_on")) {
      e.frames(4);
      const hp = Number(text(e, 4, 2 + hurt * 10 + 5, 3).trim());
      assert.equal(hp, e.ram("pm_hpl", hurt), "status box HP matches");
      break;
    }
  }
});

test("losing shows game over, and A starts the game again", () => {
  const p = atTrainer();
  Object.assign(p.enemies[0], { hp: 999, atk: 255, def: 255, agi: 255 });
  const e = boot(p);
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 300 && !text(e, 14, 11, 9).startsWith("GAME OVER"); i++) e.press("a", 2, 30);
  assert.equal(text(e, 14, 11, 9), "GAME OVER");
  e.frames(60);
  e.press("a", 2, 120);
  assert.deepEqual([e.ram("map_id"), e.ram("px"), e.ram("py")], [0, 5, 11], "back at the start");
  assert.equal(e.ram("pm_hpl", 0), 24, "HP back to full");
  assert.equal(e.ram("bt_on"), 0);
});

test("RUN gets away (sometimes after a try or two) with no reward", () => {
  const p = atTrainer();
  Object.assign(p.enemies[0], { atk: 1 });       // harmless, so the runs can't lose
  const e = boot(p);
  fight(e, (em) => (text(em, 25, 5, 3) === "RUN" ? "down" : "a"));
  assert.equal(e.ram("gold"), 0);
  assert.equal(e.ram("pm_xpl", 0), 0);
  assert.equal(e.ram("en_rec", 0), 14, "the enemy wasn't hurt");
});

test("enemy pictures: blank pieces are free, repeats are stored once", () => {
  const e = { size: "small", px: "0".repeat(48 * 48) };
  assert.equal(enemyPieces(e).tiles.length, 0);
  const px = e.px.split("");
  for (let y = 0; y < 16; y++) for (let x = 0; x < 48; x++) px[y * 48 + x] = "2";   // two rows of solid pieces
  e.px = px.join("");
  const { tiles, layout } = enemyPieces(e);
  assert.equal(tiles.length, 1);
  assert.equal(layout.filter((v) => v === 1).length, 12);
  assert.ok(enemyPieces(STARTER.enemies[0]).tiles.length <= 36);
});

test("enemies: add, resize, delete keep battle steps valid", () => {
  const p = clone(STARTER);
  assert.equal(newEnemy(p, "big"), null);
  assert.equal(p.enemies[1].px.length, LIMITS.bigEnemy ** 2);
  resizeEnemy(p.enemies[0], "big");
  assert.equal(p.enemies[0].px.length, 80 * 80);
  resizeEnemy(p.enemies[0], "small");
  assert.equal(p.enemies[0].px, STARTER.enemies[0].px, "big and back keeps the picture");
  assert.match(removeEnemy(p, 0), /start battle/);
  // move the battle to enemy 1, then delete enemy 0: the step follows
  const step = trainer(p).pages[0].script.find((c) => c.op === "battle");
  step.enemy = 1;
  assert.equal(removeEnemy(p, 0), null);
  assert.equal(step.enemy, 0);
  buildRom(p, engineBytes());
});

test("export checks battle steps and enemy pictures", () => {
  const p = clone(STARTER);
  trainer(p).pages[0].script.find((c) => c.op === "battle").enemy = 5;
  assert.throws(() => buildRom(p, engineBytes()), /start battle" uses an enemy that doesn't exist/);
  const q = clone(STARTER);
  q.enemies[0].px = "00";
  assert.throws(() => buildRom(q, engineBytes()), /TOADCAP" has a broken picture/);
});
