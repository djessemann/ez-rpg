// Live budgets: the editor's piece counts match what the ROM stores, and
// going over is caught. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { engineBytes } from "./emu.mjs";
import { buildRom, tileBudget, tileBudgetSays, enemyBudget, enemyPieces, LIMITS } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone } from "../src/core/project.js";

// a 16x16 tile whose 4 quarters are all different from any other tile's
const uniqueTile = (n) => {
  let px = "";
  for (let i = 0; i < 256; i++) px += ((i * 7 + n * 13 + (i >> 4) * n) % 5 === 0 ? 1 : 0) + (i % (n + 3) === 0 ? 2 : 0);
  return { name: `t${n}`, pal: 0, solid: false, px };
};

test("the map tile piece count matches the ROM's", () => {
  const p = clone(STARTER);
  assert.equal(tileBudget(p.tiles).used, buildRom(p, engineBytes()).report.pieces);
  p.tiles.push(uniqueTile(1), uniqueTile(2));
  assert.equal(tileBudget(p.tiles).used, buildRom(p, engineBytes()).report.pieces);
});

test("going over the map tile pieces is caught, with tiles to reuse", () => {
  const p = clone(STARTER);
  let n = 0;
  while (tileBudget(p.tiles).used <= LIMITS.pieces) p.tiles.push(uniqueTile(++n));
  const b = tileBudget(p.tiles);
  assert.ok(b.used > LIMITS.pieces);
  assert.throws(() => buildRom(p, engineBytes()), /too many unique 8x8 pieces/);
  const says = tileBudgetSays(p.tiles, b);
  assert.match(says, /limit is 128/);
  assert.match(says, /most pieces of their own: \S.* \(4\)/);
  // a tile's own pieces: an exact copy shares all of them
  p.tiles.push({ ...p.tiles.at(-1) });
  const b2 = tileBudget(p.tiles);
  assert.equal(b2.own.at(-1), 0);
});

test("an enemy's budget is its fullest group", () => {
  const p = clone(STARTER);
  const ogre = enemyBudget(p, 2);
  const sizes = p.enemies.map((e) => enemyPieces(e).tiles.length);
  assert.equal(ogre.own, sizes[2]);
  assert.equal(ogre.worst, sizes[2] + sizes[1]);       // with the batlings in group 6
  assert.equal(p.groups[ogre.worstGroup].enemies.includes(1), true);
  p.groups = [];
  const alone = enemyBudget(p, 2);
  assert.equal(alone.worstGroup, -1);
  assert.equal(alone.worst, sizes[2]);
});
