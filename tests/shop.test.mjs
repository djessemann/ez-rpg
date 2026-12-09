// Shops (buy, sell) and inns: the "shop" and "inn" steps. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, removeItem } from "../src/core/project.js";

// items in the sample: 0 HERB 8g, 1 MANA NUT, 2 OLD KEY, 3 CLUB 30g,
// 4 STAFF, 5 LEATHER 40g, 6 BUCKLER, 7 IRON CAP 30g
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const row = (e, r, c = 3, n = 26) => String.fromCharCode(...e.nes.ppu.vramMem.slice(0x2000 + r * 32 + c, 0x2000 + r * 32 + c + n)).replace(/[\0\s]+$/, "");
const box = (e) => [21, 23, 25].map((r) => row(e, r)).join("|");
const gold = (e) => e.ram("gold") + e.ram("gold", 1) * 256;
const carried = (e, p) => [0, 1, 2].map((k) => {
  const out = [];
  for (let s = 0; s < 8; s++) { const v = e.ram("inv", k * 8 + s); if (v & 0x7f) out.push(p.items[(v & 0x7f) - 1].name + (v & 0x80 ? "*" : "")); }
  return out;
});
// a shopkeeper (or innkeeper) right below the start
function keeper(script, p = clone(STARTER)) {
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script }] });
  return p;
}
const shopP = (items, gold = 100) => { const p = keeper([{ op: "text", text: "Welcome!" }, { op: "shop", items }, { op: "text", text: "Come again!" }]); p.gold = gold; return p; };
const enter = (e) => { e.press("a", 2, 40); e.press("a", 2, 40); };   // talk, past "Welcome!"
const press = (e, ...keys) => { for (const k of keys) e.press(k, 2, k === "a" || k === "b" ? 40 : 4); };

test("shop: the menu, the gold, and what's for sale with prices", () => {
  const e = boot(shopP([3, 5, 0]));
  enter(e);
  assert.equal(e.ram("mn_n"), 3, "BUY / SELL / LEAVE");
  assert.deepEqual([row(e, 3, 4, 5), row(e, 4, 4, 5), row(e, 5, 4, 5)], ["BUY", "SELL", "LEAVE"]);
  assert.deepEqual([row(e, 9, 3, 4), row(e, 10, 3, 8).trim()], ["GOLD", "100"]);
  assert.match(box(e), /What would you like\?/);
  press(e, "a");                                // BUY
  assert.deepEqual([3, 4, 5].map((r) => row(e, r, 14, 14)), ["CLUB        30", "LEATHER     40", "HERB         8"]);
});

test("shop: buy for someone, pay, and put gear on right away", () => {
  const p = shopP([3, 5, 0]);
  const e = boot(p);
  enter(e);
  press(e, "a", "a");                           // BUY, CLUB
  assert.match(box(e), /Who will carry it\?/);
  press(e, "down", "a");                        // BRUNO
  e.frames(30);                                 // the question types out
  assert.match(box(e), /BRUNO gets CLUB\.\|Wear it now\?/);
  assert.equal(gold(e), 70);
  press(e, "a");                                // yes
  assert.deepEqual(carried(e, p)[1], ["LEATHER*", "CLUB*"]);
  assert.match(box(e), /Anything else\?/);
  // HERB isn't gear: no question; the cursor stays where it was
  assert.equal(e.ram("mn_sel"), 0);
  press(e, "down", "down", "a", "a");           // HERB for ARIN
  assert.match(box(e), /ARIN gets HERB\./);
  press(e, "a");
  assert.deepEqual(carried(e, p)[0], ["HERB", "CLUB*", "HERB"]);
  assert.equal(gold(e), 62);
  assert.equal(e.ram("mn_sel"), 2);
});

test("shop: gear someone can't wear isn't offered to wear; no is no", () => {
  const p = shopP([4, 7]);                      // STAFF (mage only), IRON CAP
  const e = boot(p);
  enter(e);
  press(e, "a", "a", "a");                      // BUY, STAFF, ARIN
  assert.match(box(e), /ARIN gets STAFF\./);
  assert.doesNotMatch(box(e), /Wear/);
  press(e, "a");
  press(e, "down", "a", "a");                   // IRON CAP, ARIN
  e.frames(30);
  assert.match(box(e), /Wear it now\?/);
  press(e, "down", "a");                        // no
  assert.deepEqual(carried(e, p)[0], ["HERB", "CLUB*", "STAFF", "IRON CAP"]);
});

test("shop: not enough gold, or no room, buys nothing", () => {
  const p = shopP([5], 39);                     // LEATHER costs 40
  let e = boot(p);
  enter(e);
  press(e, "a", "a");
  assert.match(box(e), /You need more gold\./);
  assert.equal(gold(e), 39);
  const q = shopP([0]);
  q.party[0].items = new Array(8).fill(0);
  e = boot(q);
  enter(e);
  press(e, "a", "a", "a");                      // HERB for ARIN, who's full
  assert.match(box(e), /ARIN can't carry any more\./);
  assert.equal(gold(e), 100);
});

test("shop: sell for half the price; key items can't be sold", () => {
  const p = shopP([3]);
  p.party[0].items = [0, 3, 2];                 // HERB, CLUB (worn), OLD KEY
  p.party[1].items = [];
  const e = boot(p);
  enter(e);
  press(e, "down", "a");                        // SELL
  assert.match(box(e), /Whose item will you sell\?/);
  press(e, "down", "a");                        // BRUNO has nothing
  assert.match(box(e), /BRUNO has nothing to sell\./);
  press(e, "a", "a");                           // ARIN (the cursor starts there again)
  assert.deepEqual([3, 4, 5].map((r) => row(e, r, 14, 10)), ["  HERB", "E CLUB", "  OLD KEY"]);
  press(e, "down", "a");                        // CLUB
  e.frames(20);
  assert.match(box(e), /I'll pay 15 gold for\|your CLUB\./);
  press(e, "down", "a");                        // no
  assert.equal(gold(e), 100);
  press(e, "a");                                // CLUB again
  e.frames(20);
  press(e, "a");                                // yes
  assert.equal(gold(e), 115);
  assert.deepEqual(carried(e, p)[0], ["HERB", "OLD KEY"]);
  assert.equal(e.ram("mn_sel"), 1, "the cursor stays on the same row");
  press(e, "a");                                // OLD KEY
  assert.match(box(e), /I can't buy that\./);
  assert.deepEqual(carried(e, p)[0], ["HERB", "OLD KEY"]);
});

test("shop: LEAVE (or B) goes on to the next steps", () => {
  for (const how of [["down", "down", "a"], ["b"]]) {
    const e = boot(shopP([0]));
    enter(e);
    press(e, ...how);
    e.frames(40);
    assert.match(box(e), /Come again!/);
    press(e, "a");
    assert.equal(e.ram("box_open"), 0);
    e.press("down", 2, 20);
    assert.equal(e.ram("py"), 8, "the hero can move (the keeper is in the way)");
  }
});

const innP = (price, gold = 30) => { const p = keeper([{ op: "inn", price }, { op: "text", text: "Good morning!" }]); p.gold = gold; return p; };
function hurt(e) {
  const m = e.nes.cpu.mem, L = e.lbl;
  m[L.pm_hpl] = 3; m[L.pm_hpl + 2] = 0; m[L.pm_mpl + 2] = 1;   // ARIN hurt, CORA down and out of MP
}

test("inn: staying costs gold and brings everyone back to full, even someone down", () => {
  const e = boot(innP(12));
  hurt(e);
  e.press("a", 2, 60);
  assert.match(box(e), /A night is 12 gold\.\|Will you stay\?/);
  press(e, "a");
  e.frames(450);                                // (the inn's song plays while they sleep)
  assert.match(box(e), /Good morning!/);
  assert.equal(gold(e), 18);
  assert.deepEqual([0, 1, 2].map((k) => e.ram("pm_hpl", k)), [24, 30, 16]);
  assert.equal(e.ram("pm_mpl", 2), 12);
  assert.equal(e.ram("fade_lv"), 0, "faded back in");
});

test("inn: no, or not enough gold, stops the steps and heals no one", () => {
  let e = boot(innP(12));
  hurt(e);
  e.press("a", 2, 60);
  press(e, "down", "a");
  e.frames(60);
  assert.equal(e.ram("box_open"), 0, "nothing more is said");
  assert.equal(gold(e), 30);
  assert.equal(e.ram("pm_hpl", 0), 3);
  e = boot(innP(31));
  hurt(e);
  e.press("a", 2, 60);
  press(e, "a");
  assert.match(box(e), /You need more gold\./);
  press(e, "a");
  e.frames(30);
  assert.doesNotMatch(box(e), /Good morning/);
  assert.equal(gold(e), 30);
  assert.equal(e.ram("pm_hpl", 0), 3);
});

test("shops in the editor data: deleting an item takes it off shops; export checks", () => {
  const p = shopP([3, 0, 5]);
  assert.equal(removeItem(p, 3), null, "a shop selling it doesn't stop a delete");
  const shop = p.maps[0].events.at(-1).pages[0].script[1];
  assert.deepEqual(shop.items, [0, 4], "LEATHER moved down one");
  buildRom(p, engineBytes());
  assert.throws(() => buildRom(shopP([]), engineBytes()), /a shop needs at least one item/);
  assert.throws(() => buildRom(shopP([0, 1, 3, 4, 5, 6, 7, 0, 1]), engineBytes()), /up to 8 items/);
  assert.throws(() => buildRom(shopP([40]), engineBytes()), /sells an item that doesn't exist/);
});

// ---- the sample game: shop, inn, the OLD KEY and the locked shed ----

const flat = (e) => box(e).replace(/\|+/g, " ").trim();
const at = (map, x, y, dir = "up") => { const p = clone(STARTER); p.start = { map, x, y, dir }; return p; };
// talk, then keep pressing A until the box closes; every box seen
function talkAll(e) {
  const seen = [];
  e.press("a", 2, 10);
  for (let i = 0; i < 40; i++) {
    e.frames(30);
    const b = flat(e);
    if (b && seen.at(-1) !== b) seen.push(b);
    if (!e.ram("box_open")) break;
    e.press("a", 2, 0);
  }
  return seen.join(" ");
}

test("sample: the village shop sells 7 things, and the inn costs 6 gold", () => {
  let e = boot(at(0, 3, 3));
  e.press("a", 2, 60);
  assert.match(flat(e), /Herbs and gear for the road/);
  press(e, "a", "a");                           // past the welcome, BUY
  assert.deepEqual([3, 9].map((r) => row(e, r, 14, 14)), ["HERB         8", "IRON CAP    30"]);
  e = boot(at(0, 14, 7));
  e.nes.cpu.mem[e.lbl.pm_hpl] = 3;
  e.press("a", 2, 60);
  assert.match(flat(e), /Rest at my inn/);
  press(e, "a");
  e.frames(30);
  assert.match(box(e), /A night is 6 gold\./);
  press(e, "a");
  e.frames(450);                                // (the inn's song plays while they sleep)
  assert.match(flat(e), /Good morning! Safe travels\./);
  assert.equal(gold(e), STARTER.gold - 6);
  assert.equal(e.ram("pm_hpl", 0), 24);
});

test("sample: the OLD KEY is in a field chest; it opens the shed, where a SWORD waits", () => {
  // the chest at the west end of the field path
  let p = at(2, 5, 23, "down");
  let e = boot(p);
  talkAll(e);                                   // (the field scrolls, so the box isn't at the usual rows)
  assert.deepEqual(carried(e, p)[0], ["HERB", "CLUB*", "OLD KEY"]);
  // the shed door, without the key: locked, and it blocks the way
  // stepping on the door: locked, and back you go
  const walkIn = (e) => {
    const seen = [];
    e.press("up", 2, 40);
    for (let i = 0; i < 30 && e.ram("box_open"); i++) { const b = flat(e); if (b && seen.at(-1) !== b) seen.push(b); e.press("a", 2, 30); }
    e.frames(60);
    return seen.join(" ");
  };
  e = boot(at(0, 12, 13));
  assert.match(walkIn(e), /The shed is locked\./);
  assert.deepEqual([e.ram("map_id"), e.ram("px"), e.ram("py")], [0, 12, 13], "sent back out");
  // with the key: it opens (the key is used up) and in you go; after
  // that the door just leads in
  p = at(0, 12, 13);
  p.party[1].items = [5, 2];
  e = boot(p);
  assert.match(walkIn(e), /The OLD KEY opens the door!/);
  assert.equal(e.ram("inv", 9), 0, "the key is gone");
  assert.equal(e.ram("map_id"), 3, "inside the shed");
  e.press("down", 2, 90);                       // out the shed door
  assert.equal(e.ram("map_id"), 0);
  e.press("up", 2, 90);
  assert.equal(e.ram("map_id"), 3, "the door stays open");
  // the shed's chest
  e = boot(at(3, 8, 6));
  assert.match(talkAll(e), /ARIN gets SWORD\./);
});
