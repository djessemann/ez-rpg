// Common events: named step lists any script can run, which can run each
// other (4 deep, never themselves). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, newCommon, removeCommon, commonUses, removeItem } from "../src/core/project.js";

const add = (v, n) => ({ op: "var", v, mode: "add", n });
const run = (ev) => ({ op: "common", ev });
// a person right below the start (8,8 facing down) running `script`
function game(script, commons) {
  const p = normalize(clone(STARTER));
  p.commons = commons;
  p.maps[0].events.push({ x: 8, y: 9, pages: [{ trigger: "talk", char: 1, script }] });
  return p;
}
const talk = (p) => {
  const e = new Emu(buildRom(p, engineBytes()).rom);
  e.frames(40);
  e.press("a", 2, 60);
  return e;
};
const vars = (e) => [0, 1, 2].map((i) => e.ram("vars", i));

test("a common event runs, runs another, and the script goes on after", () => {
  const e = talk(game([run(0), add(1, 1)], [
    { name: "a", script: [add(0, 1), run(1), add(0, 10)] },
    { name: "b", script: [add(2, 5)] },
  ]));
  assert.deepEqual(vars(e), [11, 1, 5]);
  assert.equal(e.ram("sc_depth"), 0);
  e.press("a", 2, 60);
  assert.deepEqual(vars(e), [22, 2, 10], "and again");
});

test("a step that gives up inside a common event ends everything", () => {
  const e = talk(game([run(0), add(1, 1)], [{ name: "pay", script: [{ op: "gold", mode: "take", n: 60000 }, add(0, 1)] }]));
  assert.deepEqual(vars(e), [0, 0, 0]);
});

test("4 deep runs; 5 deep, running itself, or a missing one can't export", () => {
  const chain = (n) => Array.from({ length: n }, (_, i) => ({ name: `c${i}`, script: i < n - 1 ? [run(i + 1)] : [add(0, 7)] }));
  assert.deepEqual(vars(talk(game([run(0)], chain(4)))), [7, 0, 0]);
  assert.throws(() => buildRom(game([run(0)], chain(5)), engineBytes()), /"c0" runs common events inside common events 5 deep/);
  const loop = [{ name: "x", script: [run(1)] }, { name: "y", script: [run(0)] }];
  assert.throws(() => buildRom(game([], loop), engineBytes()), /runs itself/);
  assert.throws(() => buildRom(game([run(3)], chain(1)), engineBytes()), /run common event/);
});

test("making, deleting, and keeping steps pointing at the right one", () => {
  const p = game([run(1)], []);
  for (let i = 0; i < 3; i++) assert.equal(newCommon(p), null);
  p.commons[2].script = [{ op: "give", item: 0 }];
  assert.match(removeCommon(p, 1), /village 8,9/);
  assert.equal(commonUses(p, 0), null);
  assert.equal(removeCommon(p, 0), null);
  assert.deepEqual(p.maps[0].events.at(-1).pages[0].script, [run(0)], "moved up");
  assert.match(removeItem(p, 0), /gives, takes/, "a common event's steps count");
  while (p.commons.length < 32) newCommon(p);
  assert.match(newCommon(p), /up to 32/);
  const old = clone(STARTER); delete old.commons;
  assert.deepEqual(normalize(old).commons, []);
});
