// Battles: the sample's practice fight, winning, losing, running away, and
// the enemy data the editor makes. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, enemyPieces, groupProblem, xpTable, classStats, spellKind, LIMITS } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, newEnemy, removeEnemy, resizeEnemy, newGroup, removeGroup, groupLabel, normalize, newSpell, removeSpell, noBattles, newZone, removeZone } from "../src/core/project.js";

const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
// face the practice-battle soldier (village 5,12) from above
// the sample with just the TOADCAP, its practice group, and no zones (and
// without the hermit, whose fight is against the OGRE)
const simple = () => {
  const p = clone(STARTER);
  p.enemies = [p.enemies[0]]; p.groups = [p.groups[0]]; p.zones = [];
  for (const m of p.maps) m.battles = noBattles();
  for (const m of p.maps) m.events = m.events.filter((ev) => !ev.pages.some((pg) => pg.script.some((c) => c.op === "battle" && c.group > 0)));
  return p;
};
const atTrainer = (p = clone(STARTER)) => { p.start = { map: 0, x: 5, y: 11, dir: "down" }; return p; };
const trainer = (p) => p.maps[0].events.find((ev) => ev.pages[0].script.some((c) => c.op === "battle"));
const vram = (e, from, n) => Array.from(e.nes.ppu.vramMem.slice(from, from + n));
const text = (e, row, col, n) => String.fromCharCode(...vram(e, 0x2000 + row * 32 + col, n));

// talk, then press A (FIGHT, next...) until the battle is over
function fight(e, choose = () => "a") {
  e.press("a", 2, 120); e.press("a", 2, 20);    // "Want to practice?" -> battle
  let heroBack = null;
  for (let i = 0; i < 400 && (e.ram("bt_on") || i < 5); i++) {
    const k = choose(e);
    if (k === "down") e.press("down", 2, 4);
    e.press("a", 2, 0);
    for (let f = 0; f < 30; f++) {
      const was = e.ram("bt_on");
      e.frames(1);
      if (was && !e.ram("bt_on")) heroBack = e.ram("oam", 0) < 0xef;
    }
  }
  assert.equal(e.ram("bt_on"), 0, "the battle ended");
  assert.equal(heroBack, true, "the hero shows while the map fades back in");
}

test("the practice battle: win, get XP and gold, and the map comes back exactly", () => {
  const e = boot(atTrainer());
  const map = vram(e, 0x2000, 0x400), chr = vram(e, 0, 0x1000);
  e.press("a", 2, 120); e.press("a", 2, 20);
  let appeared = false;
  for (let i = 0; i < 150; i++) { e.frames(1); appeared ||= /TOADCAP A appears!/.test(text(e, 21, 3, 26)); }
  assert.ok(appeared, "TOADCAP A appears!");
  assert.equal(e.ram("bt_on"), 1, "a battle started");
  assert.equal(text(e, 3, 2, 4), "ARIN", "status box shows the leader");
  assert.equal(text(e, 4, 2, 2), "HP");
  for (let i = 0; i < 400 && e.ram("bt_on"); i++) e.press("a", 2, 30);
  assert.equal(e.ram("bt_on"), 0);
  for (let i = 0; i < 2; i++) assert.equal(e.ram("in_hpl", i) + e.ram("in_hph", i), 0, "both enemies are down");
  for (let k = 0; k < 3; k++) if (e.ram("pm_hpl", k)) assert.equal(e.ram("pm_xpl", k), 8, "XP from both");
  assert.equal(e.ram("gold"), STARTER.gold + 10);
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

test("losing (back to the last save, never saved): game over, then the title screen", () => {
  const p = atTrainer();
  p.afterLosing = "save";
  Object.assign(p.enemies[0], { hp: 999, atk: 255, def: 255, agi: 255 });
  const e = boot(p);
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 300 && !text(e, 14, 11, 9).startsWith("GAME OVER"); i++) e.press("a", 2, 30);
  assert.equal(text(e, 14, 11, 9), "GAME OVER");
  e.frames(60);
  e.press("a", 2, 60);
  assert.equal(text(e, 17, 12, 8), "NEW GAME", "the title screen");
  e.press("a", 2, 60);
  assert.deepEqual([e.ram("map_id"), e.ram("px"), e.ram("py")], [0, 5, 11], "back at the start");
  assert.equal(e.ram("pm_hpl", 0), 24, "HP back to full");
  assert.equal(e.ram("bt_on"), 0);
});

test("RUN gets away (sometimes after a try or two) with no reward", () => {
  const p = atTrainer();
  Object.assign(p.enemies[0], { atk: 1 });       // harmless, so the runs can't lose
  const e = boot(p);
  fight(e, (em) => (text(em, 25, 5, 3) === "RUN" ? "down" : "a"));
  assert.equal(e.ram("gold"), STARTER.gold);
  assert.equal(e.ram("pm_xpl", 0), 0);
  assert.equal(e.ram("in_hpl", 0), 14, "the enemies weren't hurt");
  assert.equal(e.ram("in_hpl", 1), 14);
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

test("enemies: add, resize, delete keep groups valid", () => {
  const p = simple();
  assert.equal(newEnemy(p, "big"), null);
  assert.equal(p.enemies[1].px.length, LIMITS.bigEnemy ** 2);
  resizeEnemy(p.enemies[0], "big");
  assert.equal(p.enemies[0].px.length, 80 * 80);
  resizeEnemy(p.enemies[0], "small");
  assert.equal(p.enemies[0].px, STARTER.enemies[0].px, "big and back keeps the picture");
  assert.match(removeEnemy(p, 0), /group 1 still has this enemy/);
  // move the group to enemy 1, then delete enemy 0: the group follows
  p.groups[0].enemies = [1];
  assert.equal(removeEnemy(p, 0), null);
  assert.deepEqual(p.groups[0].enemies, [0]);
  buildRom(p, engineBytes());
});

test("groups: delete keeps battle steps valid; labels; old projects", () => {
  const p = simple();
  assert.equal(groupLabel(p, p.groups[0]), "TOADCAP x2");
  assert.equal(newGroup(p, [0]), null);
  assert.match(removeGroup(p, 0), /start battle/);
  const step = trainer(p).pages[0].script.find((c) => c.op === "battle");
  step.group = 1;
  assert.equal(removeGroup(p, 0), null);
  assert.equal(step.group, 0);
  // a v5 project: the battle step named an enemy
  const old = simple();
  delete old.groups;
  const s5 = trainer(old).pages[0].script.find((c) => c.op === "battle");
  delete s5.group; s5.enemy = 0;
  normalize(old);
  assert.deepEqual(old.groups, [{ enemies: [0] }]);
  assert.equal(s5.group, 0);
  assert.equal(s5.enemy, undefined);
  buildRom(old, engineBytes());
});

test("groups: room, kinds and pieces are checked", () => {
  const p = simple();
  newEnemy(p, "big"); newEnemy(p, "small"); newEnemy(p, "small");
  const ok = (ids) => groupProblem(p, { enemies: ids });
  assert.equal(ok([0, 0, 0, 0]), null, "4 small");
  assert.equal(ok([1, 0, 2]), null, "1 big, 2 small, 3 kinds");
  assert.match(ok([0, 0, 0, 0, 0]), /4 small or 2 big/);
  assert.match(ok([1, 1, 0]), /4 small or 2 big/);
  assert.equal(ok([0, 2, 3, 3]), null, "3 kinds, 4 small");
  p.enemies.push(clone(p.enemies[2]));
  assert.match(ok([0, 2, 3, 4]), /up to 3 different/);
  assert.match(ok([]), /no enemies/);
  assert.match(ok([9]), /doesn't exist/);
  // pieces: three busy small enemies (36 different pieces each) fit; a
  // busy big one (100) with a busy small one doesn't
  // every 8x8 piece different: piece k shows the bits of k + seed*100
  const busy = (n, seed) => Array.from({ length: n * n }, (_, i) => {
    const x = i % n, y = Math.floor(i / n), k = Math.floor(y / 8) * (n / 8) + Math.floor(x / 8) + seed * 100;
    return ((k >> ((x % 8) + 8 * (y % 2))) & 1) ? "1" : "2";
  }).join("");
  p.enemies[0].px = busy(48, 1); p.enemies[2].px = busy(48, 2); p.enemies[3].px = busy(48, 3); p.enemies[1].px = busy(80, 4);
  const pieces = (id) => enemyPieces(p.enemies[id]).tiles.length;
  assert.ok(pieces(0) + pieces(2) + pieces(3) <= 128, "three small fit");
  assert.equal(ok([0, 2, 3]), null);
  assert.ok(pieces(1) + pieces(0) > 128);
  assert.match(ok([1, 0]), /8x8 pieces together/);
  p.groups.push({ enemies: [0, 0, 0, 0, 0] });
  assert.throws(() => buildRom(p, engineBytes()), /Enemy group 2: Too many enemies/);
});

test("a battle against 3 kinds: each in its own colors, and picking a target", () => {
  const p = atTrainer(simple());
  const big = clone(p.enemies[0]); big.name = "BIGCAP"; resizeEnemy(big, "big"); big.pal = [0x02, 0x12, 0x31];
  const blue = clone(p.enemies[0]); blue.name = "BLUECAP"; blue.pal = [0x09, 0x19, 0x38];
  p.enemies.push(big, blue);
  for (const en of p.enemies) en.atk = 0;            // nobody gets hurt
  p.groups[0].enemies = [0, 1, 2];
  const e = boot(p);
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 400 && text(e, 23, 5, 5) !== "FIGHT"; i++) e.frames(1);
  const pal = e.nes.ppu.vramMem.slice(0x3f00, 0x3f10);
  assert.deepEqual([pal[5], pal[6], pal[7]], [0x06, 0x16, 0x37]);
  assert.deepEqual([pal[9], pal[10], pal[11]], [0x02, 0x12, 0x31]);
  assert.deepEqual([pal[13], pal[14], pal[15]], [0x09, 0x19, 0x38]);
  assert.deepEqual([e.ram("in_col", 0), e.ram("in_col", 1), e.ram("in_col", 2)], [2, 10, 22], "side by side");
  assert.deepEqual([e.ram("in_row", 0), e.ram("in_row", 1)], [14, 10], "standing on the same row");
  e.press("a", 2, 60);                                // FIGHT
  assert.equal(text(e, 21, 3, 17), "Attack which one?");
  assert.equal(text(e, 23, 5, 7), "TOADCAP");
  assert.equal(text(e, 23, 17, 6), "BIGCAP");
  assert.equal(text(e, 25, 5, 7), "BLUECAP");
  e.press("b", 2, 30);                                // back to FIGHT / RUN
  assert.equal(text(e, 23, 5, 5), "FIGHT");
  e.press("a", 2, 60);
  e.press("down", 2, 10);
  e.press("a", 2, 60);                                // ARIN: BLUECAP
  for (let k = 0; k < 2; k++) { e.press("a", 2, 60); e.press("a", 2, 60); }  // the others: TOADCAP
  for (let i = 0; i < 1500 && e.ram("in_hpl", 2) === 14; i++) e.frames(1);
  assert.ok(e.ram("in_hpl", 2) < 14, "ARIN hit BLUECAP");
  assert.equal(e.ram("in_hpl", 1), 14, "nobody picked BIGCAP");
});

test("export checks battle steps and enemy pictures", () => {
  const p = simple();
  trainer(p).pages[0].script.find((c) => c.op === "battle").group = 5;
  assert.throws(() => buildRom(p, engineBytes()), /start battle" uses an enemy group that doesn't exist/);
  const q = simple();
  q.enemies[0].px = "00";
  assert.throws(() => buildRom(q, engineBytes()), /TOADCAP" has a broken picture/);
});

test("levels: the XP curve climbs to the level 30 target; stats step up evenly", () => {
  const t = xpTable({ leveling: { first: 10, last: 20000 } });
  assert.equal(t.length, 30);
  assert.deepEqual([t[0], t[1], t[29]], [0, 10, 20000]);
  for (let i = 1; i < 30; i++) assert.ok(t[i] > t[i - 1], "always more XP for the next level");
  // silly numbers still make a usable curve
  const u = xpTable({ leveling: { first: 60000, last: 5 } });
  for (let i = 1; i < 30; i++) assert.ok(u[i] > u[i - 1] && u[i] <= 65535);
  const c = { hp: 20, mp: 0, str: 10, agi: 8, def: 6, top: { hp: 310, mp: 0, str: 10, agi: 4, def: 64 } };
  assert.deepEqual(classStats(c, 1), { hp: 20, mp: 0, str: 10, agi: 8, def: 6 });
  assert.deepEqual(classStats(c, 30), { hp: 310, mp: 0, str: 10, agi: 8, def: 64 }, "never goes down");
  assert.equal(classStats(c, 2).hp, 30);
});

test("winning enough XP levels everyone up, with messages; starting level works", () => {
  const p = atTrainer();
  Object.assign(p.enemies[0], { hp: 1, xp: 60, atk: 0 });
  p.party[2].level = 3;
  const t = xpTable(p);
  const e = boot(p);
  assert.equal(e.ram("pm_lv", 2), 3, "CORA starts at level 3");
  assert.equal(e.ram("pm_xpl", 2) + 256 * e.ram("pm_xph", 2), t[2], "with that level's XP");
  e.press("a", 2, 120); e.press("a", 2, 20);
  let msgs = new Set();
  for (let i = 0; i < 6000 && (e.ram("bt_on") || i < 10); i++) {
    if (i % 30 === 0) e.press("a", 2, 0); else e.frames(1);
    for (const r of [21, 23, 25]) msgs.add(text(e, r, 3, 26).trim());
  }
  assert.equal(e.ram("bt_on"), 0);
  const level = (xp) => t.filter((x) => x <= xp).length;
  for (let k = 0; k < 3; k++) {
    const xp = e.ram("pm_xpl", k) + 256 * e.ram("pm_xph", k);
    const lv = level(xp), st = classStats(p.classes[p.party[k].cls], lv);
    assert.ok(lv > 1);
    assert.equal(e.ram("pm_lv", k), lv, `member ${k + 1} level`);
    assert.equal(e.ram("pm_mhpl", k) + 256 * e.ram("pm_mhph", k), st.hp, "max HP from the table");
    assert.equal(e.ram("pm_str", k), st.str);
  }
  const all = [...msgs].join("|");
  assert.match(all, /ARIN reaches level \d+!/);
  assert.match(all, /CORA reaches level \d+!/);
  assert.match(all, /Max HP goes up by \d+\./);
  assert.match(all, /Strength goes up by \d+\./);
  assert.doesNotMatch(all, /(^|\|)[\s\0]*goes up by/, "every line names its stat");
});

// Play a battle by reading the screen: when a member's menu is up, plan(name)
// gives the keys for their turn (default FIGHT the first enemy). Returns
// every message line seen.
function playBattle(e, plan = () => ["a", "a"], maxFrames = 8000) {
  const seen = new Set();
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < maxFrames && (e.ram("bt_on") || i < 10); i++) {
    e.frames(1);
    const rows = [21, 23, 25].map((r) => text(e, r, 3, 26).trim());
    rows.forEach((r) => r && seen.add(r));
    if (rows[1].endsWith("FIGHT SPELL") || /FIGHT +SPELL/.test(rows[1])) {
      e.frames(4);
      for (const k of plan(rows[0])) e.press(k, 2, 40);
    } else if (i % 40 === 0 && /GAME OVER/.test(text(e, 14, 11, 9)) === false && !/FIGHT/.test(rows[1]) && e.ram("bt_on")) {
      // let messages and the win screen move along
      if (/XP\.|gold\.|goes up|reaches|has fallen/.test(rows.join(" "))) e.press("a", 2, 0);
    }
  }
  return [...seen].join("|");
}

test("spells: the mage casts SPARK, MP goes down; HEAL brings HP back", () => {
  const p = atTrainer();
  Object.assign(p.enemies[0], { hp: 60, atk: 14 });
  p.party[0].level = 2;                                   // ARIN knows HEAL at level 2
  const e = boot(p);
  const mp0 = e.ram("pm_mpl", 2);
  let healed = false;
  const log = playBattle(e, (name) => {
    if (name === "CORA" && e.ram("pm_mpl", 2) >= 2) return ["right", "a", "a", "a"];  // SPELL, SPARK, first enemy
    if (name === "ARIN" && e.ram("pm_hpl", 0) < 20 && e.ram("pm_mpl", 0) >= 3 && !healed) { healed = true; return ["right", "a", "a", "a"]; } // SPELL, HEAL, ARIN
    return ["a", "a"];
  });
  assert.match(log, /CORA casts SPARK!/);
  assert.ok(e.ram("pm_mpl", 2) < mp0, "CORA used MP");
  if (healed) assert.match(log, /ARIN recovers \d+ HP\./);
});

test("spells: a list of what a member knows; no spells says so", () => {
  const p = atTrainer();
  Object.assign(p.enemies[0], { hp: 999, atk: 0 });
  const e = boot(p);
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 600 && text(e, 21, 3, 4) !== "ARIN"; i++) e.frames(1);
  e.frames(10);
  e.press("right", 2, 10); e.press("a", 2, 10);
  let note = false;
  for (let i = 0; i < 40; i++) { e.frames(1); note ||= text(e, 21, 3, 14) === "No spells yet."; }
  assert.ok(note, "ARIN at level 1 knows no spells");
  for (let i = 0; i < 300 && text(e, 21, 3, 4) !== "ARIN"; i++) e.frames(1);
  e.frames(10);
  e.press("a", 2, 40); e.press("a", 2, 40);               // ARIN fights
  e.press("a", 2, 40); e.press("a", 2, 40);               // BRUNO fights
  for (let i = 0; i < 100 && text(e, 21, 3, 4) !== "CORA"; i++) e.frames(1);
  e.frames(10);
  e.press("right", 2, 10); e.press("a", 2, 30);
  assert.equal(text(e, 21, 4, 5), "SPARK", "CORA's spell list");
  assert.equal(text(e, 21, 13, 2).trim(), "2", "with its MP cost");
});

test("enemies cast their spell; damage spells hurt the whole party", () => {
  const p = atTrainer();
  p.spells.push({ name: "STORM", mp: 0, effect: "damage", target: "all", power: 4 });
  Object.assign(p.enemies[0], { hp: 999, atk: 0, spell: 4, often: 3 });
  const e = boot(p);
  const log = playBattle(e, () => ["a", "a"], 2500);
  assert.match(log, /TOADCAP [AB] casts STORM!/);
  assert.match(log, /(ARIN|BRUNO|CORA) takes [1-4] damage\./);
});

test("spells: deleting one updates classes and enemies; export checks", () => {
  const p = clone(STARTER);
  p.enemies[0].spell = 2;
  removeSpell(p, 1);                                      // SPARK
  assert.deepEqual(p.classes[2].spells.map((s) => s.spell), [1, 2], "the mage loses SPARK, keeps the rest");
  assert.equal(p.enemies[0].spell, 1, "BLAZE moved down");
  buildRom(p, engineBytes());
  p.classes[0].spells.push({ spell: 9, level: 1 });
  assert.throws(() => buildRom(p, engineBytes()), /learns a spell that doesn't exist/);
  const q = clone(STARTER);
  assert.equal(newSpell(q), null);
  assert.equal(spellKind({ effect: "heal", target: "all" }), 7);
  assert.equal(spellKind({ effect: "damage", target: "one" }), 0);
});

// walk back and forth along a row until a battle starts (or give up)
// (one tile at a time: two steps one way, two back)
function wander(e, steps, a = "left", b = "right") {
  for (let i = 0; i < steps; i++) {
    e.hold(i % 4 < 2 ? a : b, 4);
    e.frames(12);
    if (e.ram("bt_on")) return i;
  }
  return -1;
}

test("random battles: walking in a zone starts fights; the safe square never does", () => {
  const p = clone(STARTER);
  p.start = { map: 2, x: 27, y: 28, dir: "down" };     // meadow, below the village
  let e = boot(p);
  assert.ok(wander(e, 300) >= 0, "a fight started in the meadow");
  for (let i = 0; i < 600 && e.ram("bt_on"); i++) e.press("down", 2, 2), e.press("a", 2, 20);   // RUN or fight it out
  // the square by the village door has no zone
  p.start = { map: 2, x: 27, y: 20, dir: "down" };
  e = boot(p);
  assert.equal(wander(e, 150), -1, "no fights next to the door");
  // a map with no battles at all
  p.maps[2].battles.mode = "off";
  p.start = { map: 2, x: 27, y: 28, dir: "down" };
  e = boot(p);
  assert.equal(wander(e, 150), -1, "no fights when random battles are off");
  // one zone for the whole map
  p.maps[2].battles = { ...p.maps[2].battles, mode: "map", zone: 1 };
  e = boot(p);
  assert.ok(wander(e, 300) >= 0, "a fight with the whole map as one zone");
});

test("zones: deleting a zone or a group keeps maps and zones valid; export checks", () => {
  const p = clone(STARTER);
  assert.match(removeGroup(p, 4), /wilds" still sends this group/);
  removeZone(p, 0);
  assert.equal(p.zones.length, 1);
  assert.equal(p.maps[2].battles.grid[0], -1, "meadow squares lose their zone");
  assert.equal(p.maps[2].battles.grid[5], 0, "wilds moved down to zone 1");
  buildRom(p, engineBytes());
  assert.equal(newZone(p), null);
  p.zones[0].groups.push(40);
  assert.throws(() => buildRom(p, engineBytes()), /uses an enemy group that doesn't exist/);
});

test("max stats (playtest tool): level 30, top stats, full HP and MP, top spells", async () => {
  const { maxStats } = await import("../src/core/debug.js");
  const p = atTrainer(simple());
  const e = boot(p);
  e.press("right", 2, 12);                      // play a little first
  maxStats(p, e.nes.cpu.mem, e.lbl);
  const t = xpTable(p);
  for (let k = 0; k < 3; k++) {
    const st = classStats(p.classes[p.party[k].cls], LIMITS.level);
    const w = (lo, hi) => e.ram(lo, k) + e.ram(hi, k) * 256;
    assert.equal(e.ram("pm_lv", k), LIMITS.level);
    assert.deepEqual([w("pm_hpl", "pm_hph"), w("pm_mhpl", "pm_mhph"), w("pm_mpl", "pm_mph"), w("pm_mmpl", "pm_mmph")], [st.hp, st.hp, st.mp, st.mp]);
    assert.deepEqual([e.ram("pm_str", k), e.ram("pm_agi", k), e.ram("pm_def", k)], [st.str, st.agi, st.def]);
    assert.equal(w("pm_xpl", "pm_xph"), t[LIMITS.level - 1]);
  }
  // the mage's spell list now has all 3 of their spells
  e.press("left", 2, 12); e.press("up", 2, 12); e.press("down", 2, 12);   // face the trainer again
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 60 && !/FIGHT/.test(text(e, 23, 3, 10)); i++) e.press("a", 2, 20);
  assert.equal(e.ram("bt_on"), 1, "a battle started");
  e.press("a", 2, 30);                          // ARIN: FIGHT
  e.press("a", 2, 30);                          // (which TOADCAP)
  for (let i = 0; i < 20 && !/CORA/.test(text(e, 21, 2, 12)); i++) e.press("a", 2, 30);
  e.press("right", 2, 6); e.press("a", 2, 30);  // CORA: SPELL
  e.frames(10);
  let list = "";
  for (let r = 20; r < 28; r++) list += text(e, r, 0, 32);
  for (const name of ["SPARK", "BLAZE", "MEND ALL"]) assert.match(list, new RegExp(name), `${name} in the list`);
});

test("battles count gear: worn weapons add to attack, armor to defense", () => {
  const p = atTrainer();
  p.items.push({ name: "BIG AXE", kind: "weapon", power: 200, price: 0, cant: [] });
  p.party[0].items = [p.items.length - 1];
  p.party[1].items = [];
  const e = boot(p);
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 150 && !/appears!/.test(text(e, 21, 3, 26)); i++) e.frames(1);
  assert.equal(e.ram("bt_on"), 1);
  assert.equal(e.ram("pm_atk", 0), 12 + 200, "ARIN: strength + BIG AXE");
  assert.equal(e.ram("pm_dfn", 1), 10, "BRUNO: no armor now");
  assert.equal(e.ram("pm_atk", 2), 6 + 3, "CORA: strength + STAFF");
  // ARIN's first hit takes down a TOADCAP (14 HP) in one go
  const seen = [];
  for (let i = 0; i < 60 && e.ram("bt_on"); i++) {
    e.press("a", 2, 10);
    const t = [21, 23, 25].map((r) => text(e, r, 3, 26).trim()).join(" ");
    if (seen.at(-1) !== t) seen.push(t);
  }
  const most = Math.max(...[...seen.join(" ").matchAll(/takes (\d+) damage/g)].map((m) => +m[1]));
  assert.ok(most >= 50, `ARIN hits hard: ${most}`);
});
