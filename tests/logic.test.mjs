// Logic: 128 switches, counters (variables), and pages that check a switch
// and a counter together. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

// A person right below the start (8,8 facing down) with the given pages.
function withPerson(pages) {
  const p = clone(STARTER);
  p.maps[0].events.push({ x: 8, y: 9, pages });
  return p;
}
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const talk = (e) => { e.press("a", 2, 120); e.press("a", 2, 40); };
const say = (text, ...more) => [{ op: "text", text }, ...more];
const evIndex = (p) => p.maps[0].events.length - 1;
// which page is active: compare the script pointer with each page's
function activePage(e, p, n) {
  const i = evIndex(p);
  return [e.ram("ev_slo", i), e.ram("ev_shi", i)].join(",");
}

test("a counter goes up each talk and changes what someone says at 3", () => {
  const p = withPerson([
    { trigger: "talk", char: 1, script: say("One more time.", { op: "var", v: 0, mode: "add", n: 1 }) },
    { trigger: "talk", char: 1, vcond: { v: 0, min: 3 }, script: say("You came back three times!") },
  ]);
  const e = boot(p);
  const first = activePage(e, p);
  talk(e); talk(e);
  assert.equal(e.ram("vars", 0), 2);
  assert.equal(activePage(e, p), first, "still page 1 at 2");
  talk(e);
  assert.equal(e.ram("vars", 0), 3);
  assert.notEqual(activePage(e, p), first, "page 2 takes over at 3");
  talk(e);
  assert.equal(e.ram("vars", 0), 3, "page 2 doesn't add");
});

test("set, add and subtract stop at 0 and 255", () => {
  const p = withPerson([{ trigger: "talk", char: 1, script: say("Numbers.",
    { op: "var", v: 5, mode: "set", n: 250 }, { op: "var", v: 5, mode: "add", n: 10 },
    { op: "var", v: 6, mode: "set", n: 4 }, { op: "var", v: 6, mode: "sub", n: 9 },
    { op: "var", v: 15, mode: "set", n: 7 }, { op: "var", v: 15, mode: "sub", n: 2 }) }]);
  const e = boot(p);
  talk(e);
  assert.deepEqual([e.ram("vars", 5), e.ram("vars", 6), e.ram("vars", 15)], [255, 0, 5]);
});

test("a page can need a switch and a counter at the same time; switch 127 works", () => {
  const p = withPerson([
    { trigger: "talk", char: 1, script: say("Again.", { op: "var", v: 1, mode: "add", n: 1 }, { op: "switch", sw: 127, on: true }) },
    { trigger: "talk", char: 1, cond: { sw: 127, on: true }, vcond: { v: 1, min: 2 }, script: say("Both!") },
  ]);
  while (p.switches.length < 128) p.switches.push("");
  const e = boot(p);
  const first = activePage(e, p);
  talk(e);
  assert.equal(e.ram("switches", 15) & 0x80, 0x80, "switch 128 is on");
  assert.equal(activePage(e, p), first, "switch on but counter only 1");
  talk(e);
  assert.notEqual(activePage(e, p), first, "both true: page 2");
});

test("export checks counters and step counts", () => {
  const bad = withPerson([{ trigger: "talk", char: 1, script: [{ op: "var", v: 16, mode: "add", n: 1 }] }]);
  assert.throws(() => buildRom(bad, engineBytes()), /counter 17 doesn't exist/);
  const long = withPerson([{ trigger: "talk", char: 1, script: Array.from({ length: 33 }, () => ({ op: "switch", sw: 0, on: true })) }]);
  assert.throws(() => buildRom(long, engineBytes()), /33 steps; the limit is 32/);
});
