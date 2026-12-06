// Steps added in phase 2: move person, wait, fade out / fade in.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, removeEvent } from "../src/core/project.js";

// The hero starts at 8,8 facing down; a person stands at 8,9.
function withPerson(script, extra = []) {
  const p = clone(STARTER);
  p.maps[0].events.push(...extra, { x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script }] });
  return p;
}
const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const last = (p) => p.maps[0].events.length - 1;

test("move person: this person walks a path and stays there", () => {
  const p = withPerson([{ op: "text", text: "Excuse me." }, { op: "move", who: "self", path: ["right", "right", "down"] }]);
  const e = boot(p), i = last(p);
  e.press("a", 2, 120); e.press("a", 2, 80);
  assert.deepEqual([e.ram("ev_x", i), e.ram("ev_y", i)], [10, 10]);
  assert.equal(e.ram("ev_dir", i), 0, "faces the last direction (down)");
  e.frames(30);
  assert.deepEqual([e.ram("ev_x", i), e.ram("ev_y", i)], [10, 10], "still there after the script");
  e.press("down", 2, 20);
  assert.equal(e.ram("py"), 9, "the way is clear now");
});

test("move person: the hero, and someone else by number; the map edge stops them", () => {
  const other = { x: 2, y: 2, pages: [{ trigger: "talk", char: 2, script: [] }] };
  const p = withPerson([{ op: "move", who: "hero", path: ["left", "left", "up"] },
    { op: "move", who: p0(), path: ["up", "up", "up", "left"] }], [other]);
  function p0() { return clone(STARTER).maps[0].events.length; }   // index of `other`
  const e = boot(p);
  const oi = p0();
  e.press("a", 2, 200);
  assert.deepEqual([e.ram("px"), e.ram("py")], [6, 7]);
  assert.deepEqual([e.ram("ev_x", oi), e.ram("ev_y", oi)], [1, 0], "stopped at the top edge");
});

test("wait pauses for tenths of a second", () => {
  const p = withPerson([{ op: "wait", tenths: 10 }, { op: "switch", sw: 0, on: true }]);
  const e = boot(p);
  e.press("a", 2, 30);
  assert.equal(e.ram("switches", 0) & 1, 0, "not yet after half a second");
  e.frames(60);
  assert.equal(e.ram("switches", 0) & 1, 1, "done after a second");
});

test("fade out stays dark through a door, fade in brings colors back", () => {
  const p = withPerson([{ op: "fade", dir: "out" }, { op: "warp", map: 1, x: 7, y: 7 }, { op: "wait", tenths: 20 }, { op: "fade", dir: "in" }]);
  const e = boot(p);
  e.press("a", 2, 30);
  assert.equal(e.ram("fade_lv"), 4, "faded out");
  e.frames(30);
  assert.equal(e.ram("map_id"), 1);
  assert.equal(e.ram("fade_lv"), 4, "still dark on the new map");
  const dark = e.fb.slice();
  assert.ok(dark.every((c) => c === dark[0]), "the screen is one color (black)");
  e.frames(120);
  assert.equal(e.ram("fade_lv"), 0, "faded back in");
});

test("a script that forgets to fade in fades in by itself", () => {
  const p = withPerson([{ op: "fade", dir: "out" }]);
  const e = boot(p);
  e.press("a", 2, 60);
  assert.equal(e.ram("fade_lv"), 0);
});

test("deleting a person keeps move steps pointing at the right people", () => {
  const map = { events: [
    { x: 0, y: 0, pages: [{ script: [] }] },
    { x: 1, y: 0, pages: [{ script: [] }] },
    { x: 2, y: 0, pages: [{ script: [{ op: "move", who: 1, path: [] }, { op: "move", who: 0, path: [] }] }] },
  ] };
  removeEvent(map, 0);
  assert.deepEqual(map.events[1].pages[0].script.map((c) => c.who), [0, "self"]);
});

test("export checks who moves and how far", () => {
  const p = withPerson([{ op: "move", who: 40, path: ["up"] }]);
  assert.throws(() => buildRom(p, engineBytes()), /isn't on this map/);
  const q = withPerson([{ op: "move", who: "self", path: Array(17).fill("up") }]);
  assert.throws(() => buildRom(q, engineBytes()), /16 steps/);
});
