// Items in battle (the ITEM command) and healing spells outside battle
// (SPELL in the pause menu). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

// items: 0 HERB, 1 MANA NUT, 2 OLD KEY, 3 CLUB. Spells: HEAL (hero, level
// 2, 3 MP, one member), MEND ALL (mage, level 6, 8 MP, everyone).
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const txt = (e, r, c, n) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n));
const row = (e, r, c = 3, n = 26) => txt(e, r, c, n).replace(/[\0\s]+$/, "");
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
const hp = (e) => [0, 1, 2].map((k) => e.ram("pm_hpl", k));
const mp = (e) => [0, 1, 2].map((k) => e.ram("pm_mpl", k));
const poke = (e, name, k, v) => { e.nes.cpu.mem[e.lbl[name] + k] = v; };
const carried = (e, p, k) => {
  const out = [];
  for (let s = 0; s < 8; s++) { const v = e.ram("inv", k * 8 + s) & 0x7f; if (v) out.push(p.items[v - 1].name); }
  return out;
};

// the practice battle (village 5,12): talk, wait for ARIN's menu
function battle(p) {
  p.start = { map: 0, x: 5, y: 11, dir: "down" };
  const e = boot(p);
  e.press("a", 2, 120); e.press("a", 2, 20);
  for (let i = 0; i < 300 && !/FIGHT/.test(txt(e, 23, 2, 26)); i++) e.frames(1);
  assert.match(txt(e, 23, 2, 26), /FIGHT +SPELL/);
  assert.match(txt(e, 25, 2, 26), /RUN +ITEM/);
  return e;
}
// press A until it's ARIN's turn to choose again; returns every line seen
function playRound(e) {
  const seen = [];
  for (let i = 0; i < 900; i++) {
    e.frames(1);
    const t = [21, 23, 25].map((r) => row(e, r, 2)).join("|");
    if (seen.at(-1) !== t) seen.push(t);
    if (i > 30 && /FIGHT/.test(t)) break;
    if (i % 30 === 0) e.press("a", 2, 0);
  }
  return seen.join(" / ");
}

test("battle ITEM: each kind once with how many; healing works and uses one up", () => {
  const p = clone(STARTER);
  p.party[0].items = [0, 3, 0, 1, 2];           // HERB, CLUB, HERB, MANA NUT, OLD KEY
  const e = battle(p);
  poke(e, "pm_hpl", 1, 4);                      // BRUNO is hurt
  e.press("down", 2, 4); e.press("right", 2, 4); e.press("a", 2, 30);   // ITEM
  assert.equal(row(e, 21, 4, 24), "HERB     2  MANA NUT 1", "no key items or gear");
  e.press("a", 2, 30);                          // HERB
  assert.match(row(e, 21), /On whom\?/);
  e.press("right", 2, 4); e.press("a", 2, 30);  // BRUNO
  e.press("a", 2, 30); e.press("a", 2, 30);     // BRUNO and CORA fight
  const seen = playRound(e);
  assert.match(seen, /ARIN uses HERB\./);
  assert.match(seen, /BRUNO recovers \d+ HP\./);
  assert.ok(e.ram("pm_hpl", 1) > 4);
  assert.deepEqual(carried(e, p, 0), ["CLUB", "HERB", "MANA NUT", "OLD KEY"]);
});

test("battle ITEM: nothing to use says so; someone down isn't helped and keeps the item", () => {
  const p = clone(STARTER);
  p.party[0].items = [0];
  p.party[1].items = [3];                       // BRUNO: a CLUB only
  const e = battle(p);
  poke(e, "pm_hpl", 2, 0);                      // CORA is down
  e.press("down", 2, 4); e.press("right", 2, 4); e.press("a", 2, 30);
  e.press("a", 2, 30);                          // HERB
  e.press("down", 2, 4); e.press("a", 2, 30);   // CORA
  e.press("down", 2, 4); e.press("right", 2, 4); e.press("a", 2, 20);   // BRUNO: ITEM
  assert.match(row(e, 21), /Nothing to use\./);
  e.frames(50);
  assert.match(txt(e, 23, 2, 26), /FIGHT/, "back to BRUNO's menu");
  e.press("a", 2, 30);                          // BRUNO fights
  const seen = playRound(e);
  assert.match(seen, /ARIN uses HERB\..*But nothing happens\./);
  assert.equal(e.ram("pm_hpl", 2), 0);
  assert.deepEqual(carried(e, p, 0), ["HERB"], "not used up");
});

// pause menu -> SPELL -> caster k
function spellMenu(e, k) {
  e.press("start", 2, 30);
  e.press("down", 2, 4); e.press("a", 2, 30);   // SPELL
  for (let i = 0; i < k; i++) e.press("down", 2, 4);
  e.press("a", 2, 60);
}

test("SPELL: heal someone outside battle; MP is spent; not enough MP", () => {
  const p = clone(STARTER);
  p.party[0].level = 2;                         // ARIN knows HEAL
  const e = boot(p);
  poke(e, "pm_hpl", 1, 4);
  spellMenu(e, 0);
  assert.equal(row(e, 9, 14, 11), "HEAL      3");
  assert.match(box(e), /ARIN has 7 MP\./);
  e.press("a", 2, 30);
  assert.match(box(e), /Cast it on whom\?/);
  e.press("down", 2, 4); e.press("a", 2, 90);   // BRUNO
  assert.match(box(e), /ARIN casts HEAL!\|BRUNO recovers \d+ HP\./);
  assert.ok(e.ram("pm_hpl", 1) >= 4 + 11);
  assert.equal(e.ram("pm_mpl", 0), 4);
  // the names window shows one cursor (the old ones are wiped)
  e.press("a", 2, 30); e.press("b", 2, 30);
  assert.deepEqual([3, 4, 5].map((r) => e.ram("mn_n") && txt(e, r, 13, 1).charCodeAt(0)), [9, 32, 32]);
  poke(e, "pm_mpl", 0, 2);
  e.press("a", 2, 60); e.press("a", 2, 60);     // ARIN, HEAL
  assert.match(box(e), /Not enough MP\./);
  assert.equal(e.ram("pm_mpl", 0), 2);
});

test("SPELL: a spell for everyone heals all who are up; no spells; a caster who's down", () => {
  const p = clone(STARTER);
  p.party[2].level = 6;                         // CORA knows MEND ALL
  const e = boot(p);
  poke(e, "pm_hpl", 0, 0); poke(e, "pm_hpl", 1, 4); poke(e, "pm_hpl", 2, 5);
  spellMenu(e, 1);                              // BRUNO
  assert.match(box(e), /No spells to use here\./);
  e.press("a", 2, 30);
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 60);    // CORA
  assert.equal(row(e, 9, 14, 11), "MEND ALL  8", "SPARK and BLAZE aren't listed");
  e.press("a", 2, 90);
  assert.match(box(e), /CORA casts MEND ALL!\|Everyone recovers HP\./);
  const [a, b, c] = hp(e);
  assert.equal(a, 0, "ARIN is down and stays down");
  assert.ok(b > 4 && c > 5);
  assert.equal(mp(e)[2], e.ram("pm_mmpl", 2) - 8);
  e.press("a", 2, 30); e.press("b", 2, 30);
  e.press("a", 2, 60);                          // ARIN (the cursor starts there)
  assert.match(box(e), /ARIN is down\./);
});
