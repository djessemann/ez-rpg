// The battle simulator: same rules as the engine, so its numbers can be
// trusted. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize } from "../src/core/project.js";
import { fight, makeParty, rng, winRate, fightsToLevel } from "../src/core/battlesim.js";

// the practice soldier (village 5,12) sends group g; everyone at level lv,
// no spells (the engine run just presses A: FIGHT)
function practice(g, lv) {
  const p = normalize(clone(STARTER));
  for (const c of p.classes) c.spells = [];
  for (const m of p.party) m.level = lv;
  p.start = { map: 0, x: 5, y: 11, dir: "down" };
  const tr = p.maps[0].events.find((ev) => ev.pages[0].script.some((c) => c.op === "battle"));
  for (const pg of tr.pages) for (const c of pg.script) if (c.op === "battle") c.group = g;
  return p;
}
const sum = (e, lo, hi) => [0, 1, 2].reduce((s, k) => s + e.ram(lo, k) + 256 * e.ram(hi, k), 0);

test("the simulator loses about as much HP as the real game", () => {
  const p = practice(4, 4), rom = buildRom(p, engineBytes()).rom;   // the OGRE
  let lost = 0, n = 12;
  for (let i = 0; i < n; i++) {
    const e = new Emu(rom);
    e.frames(40 + i * 7);                         // a different roll each time
    e.press("a", 2, 120); e.press("a", 2, 20);
    for (let j = 0; j < 400 && (e.ram("bt_on") || j < 5); j++) { e.press("a", 2, 0); e.frames(30); }
    assert.ok(sum(e, "pm_hpl", "pm_hph") > 0, "the party wins at level 4");
    lost += 1 - sum(e, "pm_hpl", "pm_hph") / sum(e, "pm_mhpl", "pm_mhph");
  }
  const r = rng(3);
  let sim = 0;
  for (let i = 0; i < 300; i++) {
    const party = makeParty(p);
    assert.ok(fight(p, party, 4, r).won);
    sim += 1 - party.reduce((s, m) => s + m.hp, 0) / party.reduce((s, m) => s + m.mhp, 0);
  }
  assert.ok(Math.abs(lost / n - sim / 300) < 0.06, `game ${(lost / n).toFixed(3)}, simulator ${(sim / 300).toFixed(3)}`);
});

test("higher levels win more; more levels take more fights; empty zones say so", () => {
  const p = normalize(clone(STARTER));
  const w1 = winRate(p, 1, 1), w4 = winRate(p, 1, 4);
  assert.ok(w4.win >= w1.win && w4.hpLost < w1.hpLost, JSON.stringify([w1, w4]));
  const a = fightsToLevel(p, 0, 4), b = fightsToLevel(p, 0, 7);
  assert.ok(b.fights > a.fights && !b.stuck, JSON.stringify([a, b]));
  p.zones[0].groups = [];
  assert.equal(winRate(p, 0, 1), null);
  assert.equal(fightsToLevel(p, 0, 3), null);
});
