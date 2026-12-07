// Items and gold: chests, give/take item, gold, pages that need an item,
// and the pause menu's ITEM and STATUS screens. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, newItem, removeItem, newChest } from "../src/core/project.js";

const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/\s+$/, "");
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
// each member's items, as names
const carried = (e, p) => [0, 1, 2].map((k) => {
  const out = [];
  for (let s = 0; s < 8; s++) { const v = e.ram("inv", k * 8 + s) & 0x7f; if (v) out.push(p.items[v - 1].name); }
  return out;
});
const gold = (e) => e.ram("gold") + e.ram("gold", 1) * 256;
// a person below the start (village 8,8 facing down)
function withPerson(pages, p = clone(STARTER)) {
  p.maps[0].events.push({ x: 8, y: 9, pages });
  return p;
}
// talk, then keep pressing A until the box closes; returns every box seen
function talk(e) {
  const seen = [];
  e.press("a", 2, 10);
  for (let i = 0; i < 40; i++) {
    e.frames(30);
    const b = box(e);
    if (b && seen[seen.length - 1] !== b) seen.push(b);
    if (!e.ram("box_open")) break;
    e.press("a", 2, 0);
  }
  return seen;
}

test("starting gold and items go into the game", () => {
  const e = boot(clone(STARTER));
  assert.equal(gold(e), STARTER.gold);
  assert.deepEqual(carried(e, STARTER), [["HERB", "CLUB"], ["LEATHER"], ["STAFF"]]);
  // starting gear is worn (bit 7)
  assert.deepEqual([e.ram("inv", 1) & 0x80, e.ram("inv", 8) & 0x80, e.ram("inv", 16) & 0x80], [0x80, 0x80, 0x80]);
  assert.equal(e.ram("inv", 0) & 0x80, 0, "a HERB isn't worn");
});

test("a chest gives its item once, then shows its open look and is empty", () => {
  const p = clone(STARTER);
  p.start = { map: 1, x: 5, y: 4, dir: "up" };
  const e = boot(p);
  const chest = p.maps[1].events.length - 1;
  const slotBefore = e.ram("ev_spr", chest);
  assert.match(talk(e).join(" "), /ARIN gets MANA NUT\./);
  assert.deepEqual(carried(e, p)[0], ["HERB", "CLUB", "MANA NUT"]);
  assert.notEqual(e.ram("ev_spr", chest), slotBefore, "the open chest look");
  assert.match(talk(e).join(" "), /It's empty\./);
  assert.deepEqual(carried(e, p)[0], ["HERB", "CLUB", "MANA NUT"], "nothing more");
});

test("give item goes to the next member when one is full; no room stops the script", () => {
  const p = withPerson([{ trigger: "talk", char: 1, script: [{ op: "give", item: 0 }, { op: "switch", sw: 5, on: true }] }]);
  p.party[0].items = new Array(8).fill(0);
  let e = boot(p);
  assert.match(talk(e).join(" "), /BRUNO gets HERB\./);
  assert.equal(e.ram("switches") & 0x20, 0x20, "the script went on");
  for (const m of p.party) m.items = new Array(8).fill(1);
  e = boot(p);
  assert.match(talk(e).join(" "), /No room for HERB\./);
  assert.equal(e.ram("switches") & 0x20, 0, "the script stopped");
});

test("take item, and a page that needs an item (a locked door)", () => {
  const p = withPerson([
    { trigger: "talk", char: 1, script: [{ op: "text", text: "Locked." }] },
    { icond: { item: 2 }, trigger: "talk", char: 1, script: [{ op: "text", text: "It opens!" }, { op: "take", item: 2 }] },
  ]);
  let e = boot(p);
  assert.match(talk(e).join(" "), /Locked\./, "no key: page 1");
  p.party[1].items = [2];
  e = boot(p);
  assert.match(talk(e).join(" "), /It opens!/, "the key: page 2");
  assert.deepEqual(carried(e, p)[1], [], "the key is used up");
  assert.match(talk(e).join(" "), /Locked\./, "back to page 1");
  // take item with nothing to take stops the script
  const q = withPerson([{ trigger: "talk", char: 1, script: [{ op: "take", item: 2 }, { op: "text", text: "Got it." }] }]);
  assert.doesNotMatch(talk(boot(q)).join(" "), /Got it/);
});

test("gold: giving says so; taking more than you have stops the script", () => {
  const p = withPerson([{ trigger: "talk", char: 1, script: [
    { op: "gold", mode: "give", n: 25 },
    { op: "gold", mode: "take", n: 50 },
    { op: "text", text: "Paid." },
    { op: "gold", mode: "take", n: 50 },
    { op: "text", text: "Paid twice." }] }]);
  const e = boot(p);
  const seen = talk(e).join(" ");
  assert.match(seen, /The party gets 25 gold\./);
  assert.match(seen, /Paid\./);
  assert.doesNotMatch(seen, /Paid twice/);
  assert.equal(gold(e), STARTER.gold + 25 - 50);
});

// pause menu -> ITEM -> member k -> item s -> action
function itemMenu(e, k, s, action) {
  e.press("start", 2, 30);
  e.press("a", 2, 30);                          // ITEM
  for (let i = 0; i < k; i++) e.press("down", 2, 4);
  e.press("a", 2, 60);                          // whose
  for (let i = 0; i < s; i++) e.press("down", 2, 4);
  e.press("a", 2, 40);                          // which item
  for (let i = 0; i < action; i++) e.press("down", 2, 4);
  e.press("a", 2, 40);                          // USE / GIVE / DROP
}

test("ITEM: use a HERB on someone hurt; MANA NUT gives MP; the item is used up", () => {
  const p = clone(STARTER);
  p.party[0].items = [0, 1];
  const e = boot(p);
  e.nes.cpu.mem[e.lbl.pm_hpl + 1] = 5;          // BRUNO is hurt
  e.nes.cpu.mem[e.lbl.pm_mpl + 2] = 0;          // CORA is out of MP
  itemMenu(e, 0, 0, 0);
  e.press("down", 2, 4); e.press("a", 2, 60);   // on BRUNO
  assert.match(box(e), /ARIN uses HERB\.\|BRUNO recovers \d+ HP\./);
  const hp = e.ram("pm_hpl", 1);
  assert.ok(hp >= 5 + 19 && hp <= 30, `HP ${hp}`);
  assert.deepEqual(carried(e, p)[0], ["MANA NUT"]);
  e.press("a", 2, 30);
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("down", 2, 4);   // the cursor wraps: back on ARIN
  e.press("a", 2, 60);
  e.press("a", 2, 40); e.press("a", 2, 40);     // MANA NUT, USE
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 60);   // on CORA
  assert.match(box(e), /CORA recovers \d+ MP\./);
  assert.ok(e.ram("pm_mpl", 2) > 0);
  assert.deepEqual(carried(e, p)[0], []);
});

test("ITEM: give to someone, drop, and key items can't be dropped", () => {
  const p = clone(STARTER);
  p.party[0].items = [0, 2];
  p.party[1].items = []; p.party[2].items = [];
  const e = boot(p);
  itemMenu(e, 0, 0, 1);                         // HERB, GIVE
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 60);   // to CORA
  assert.match(box(e), /ARIN gives HERB\|to CORA\./);
  assert.deepEqual(carried(e, p), [["OLD KEY"], [], ["HERB"]]);
  e.press("a", 2, 30);
  e.press("a", 2, 60); e.press("a", 2, 40);     // ARIN, OLD KEY
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 40);   // DROP
  assert.match(box(e), /Better keep that\./);
  assert.deepEqual(carried(e, p)[0], ["OLD KEY"]);
  e.press("a", 2, 30);
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 60);   // CORA
  e.press("a", 2, 40);
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 40);   // DROP the HERB
  assert.match(box(e), /CORA drops HERB\./);
  assert.deepEqual(carried(e, p)[2], []);
  e.press("a", 2, 30);
  e.press("down", 2, 4); e.press("a", 2, 60);   // BRUNO has nothing
  assert.match(box(e), /BRUNO has no items\./);
});

test("the menu puts the map back when it closes, and people come back", () => {
  const e = boot(clone(STARTER));
  e.frames(16);
  const before = e.fb.slice(), f0 = e.ram("frame");
  e.press("start", 2, 30);
  e.press("a", 2, 60);
  e.press("a", 2, 60);                          // ARIN's items
  e.press("b", 2, 30); e.press("b", 2, 30); e.press("b", 2, 30);
  while (((e.ram("frame") - f0) & 31) !== 0) e.frames(1);
  let diff = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== e.fb[i]) diff++;
  assert.equal(diff, 0, `${diff} pixels differ`);
});

test("items in the editor data: new, remove, chests, old projects", () => {
  const p = clone(STARTER);
  assert.match(removeItem(p, 1), /gives, takes or checks/, "the chest gives it");
  assert.match(removeItem(p, 2), /gives, takes or checks/, "the locked shed checks for the key");
  p.party[0].items.push(8);                     // a SWORD
  assert.equal(removeItem(p, 4), null, "a STAFF: a shop sells it and CORA starts with it");
  assert.deepEqual(p.party[2].items, [], "CORA's STAFF is gone");
  assert.deepEqual(p.party[0].items, [0, 3, 7], "the CLUB stays; the SWORD moved down one");
  assert.equal(newItem(p), null);
  assert.equal(p.items.at(-1).kind, "hp");
  while (p.items.length < 64) newItem(p);
  assert.match(newItem(p), /up to 64/);
  const q = clone(STARTER);
  assert.equal(newChest(q, q.maps[0], 2, 2), null);
  const ch = q.maps[0].events.at(-1);
  assert.equal(q.chars[ch.pages[0].char].name, "chest");
  assert.equal(ch.pages[1].cond.sw, q.switches.length - 1);
  buildRom(q, engineBytes());
  const old = clone(STARTER);
  delete old.items; delete old.gold; for (const m of old.party) delete m.items;
  // old projects had no chests, shops or locked doors
  const usesItems = (ev) => ev.pages.some((pg) => pg.icond || pg.script.some((c) => ["give", "take", "shop"].includes(c.op)));
  for (const m of old.maps) m.events = m.events.filter((ev) => !usesItems(ev));
  normalize(old);
  assert.deepEqual([old.items, old.gold, old.party[0].items], [[], 0, []]);
  buildRom(old, engineBytes());
});

// pause menu -> EQUIP -> member k
function equipMenu(e, k) {
  e.press("start", 2, 30);
  e.press("down", 2, 4); e.press("down", 2, 4); e.press("a", 2, 30);   // EQUIP
  for (let i = 0; i < k; i++) e.press("down", 2, 4);
  e.press("a", 2, 90);
}
const atk = (e, k) => e.ram("pm_atk", k), dfn = (e, k) => e.ram("pm_dfn", k);
const worn = (e, k) => { const out = []; for (let s = 0; s < 8; s++) if (e.ram("inv", k * 8 + s) & 0x80) out.push(s); return out; };

test("EQUIP: take off, put on, swap the same kind, and class limits", () => {
  const p = clone(STARTER);
  p.items.push({ name: "SWORD", kind: "weapon", power: 10, price: 90, cant: [] });
  p.party[0].items = [0, 3, 4, 6, 8];            // HERB, CLUB, STAFF, BUCKLER, SWORD
  const e = boot(p);
  assert.deepEqual(worn(e, 0), [1, 3], "the first weapon and the shield start worn");
  equipMenu(e, 0);                              // list: CLUB E, STAFF, BUCKLER E, SWORD
  assert.match(box(e), /ATTACK 16 +DEFENSE 11/);
  e.press("down", 2, 4); e.press("a", 2, 60);   // STAFF
  assert.match(box(e), /ARIN can't use STAFF\./);
  e.press("a", 2, 40);
  assert.deepEqual(worn(e, 0), [1, 3], "nothing changed");
  e.press("down", 2, 4); e.press("a", 2, 60);   // BUCKLER off
  assert.deepEqual(worn(e, 0), [1]);
  assert.equal(dfn(e, 0), 8);
  assert.match(box(e), /DEFENSE 8/);
  e.press("down", 2, 4); e.press("a", 2, 60);   // SWORD on: the CLUB comes off
  assert.deepEqual(worn(e, 0), [4]);
  assert.equal(atk(e, 0), 22);
  assert.equal(e.ram("mn_sel"), 3, "the cursor stays on the SWORD");
  e.press("b", 2, 30); e.press("down", 2, 4); e.press("a", 2, 60);   // BRUNO: LEATHER only
  assert.match(box(e), /DEFENSE 14/);
  e.press("b", 2, 30); e.press("b", 2, 30);
  assert.deepEqual([e.ram("mn_n"), e.ram("mn_sel")], [4, 2], "the pause menu is still on EQUIP");
  const q = clone(STARTER);
  q.party[1].items = [0];
  const f = boot(q);
  equipMenu(f, 1);
  assert.match(box(f), /BRUNO has no gear\./);
});

test("a weapon adds its power to attack, up to 255 (battles use this attack)", () => {
  const hits = (power) => {
    const p = clone(STARTER);
    p.items.push({ name: "BIG AXE", kind: "weapon", power, price: 0, cant: [] });
    p.party[0].items = [p.items.length - 1];
    const e = boot(p);
    // the status screen runs the same sum a battle does (eq_calc)
    e.press("start", 2, 30); e.press("up", 2, 4); e.press("a", 2, 90);   // STATUS (the cursor wraps)
    return atk(e, 0);
  };
  assert.equal(hits(0), 12);
  assert.equal(hits(50), 62);
  assert.equal(hits(250), 255, "stops at 255");
});

test("export explains broken items", () => {
  const p = clone(STARTER);
  p.party[0].items = [9];
  assert.throws(() => buildRom(p, engineBytes()), /starts with an item that doesn't exist/);
  const q = withPerson([{ trigger: "talk", char: 1, script: [{ op: "give", item: 9 }] }]);
  assert.throws(() => buildRom(q, engineBytes()), /give item" uses an item that doesn't exist/);
  const r = clone(STARTER);
  r.party[0].items = new Array(9).fill(0);
  assert.throws(() => buildRom(r, engineBytes()), /more than 8 items/);
});
