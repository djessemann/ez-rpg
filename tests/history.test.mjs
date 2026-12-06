// Drawing undo: one step per stroke, redo, skipping deleted things. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHistory, record, undo, redo, canUndo, canRedo } from "../src/core/history.js";
import { STARTER } from "../src/core/starter.js";
import { clone, removeMap } from "../src/core/project.js";

const mapStroke = (h, p, map, i, tile) => {
  const before = map.cells.slice();
  map.cells[i] = tile;
  return record(h, { list: "maps", owner: map, obj: map, key: "cells", before, after: map.cells, where: { tab: "map" } });
};

test("undo and redo a map stroke", () => {
  const p = clone(STARTER), h = createHistory(), map = p.maps[0];
  const was = map.cells[0];
  assert.ok(mapStroke(h, p, map, 0, was === 1 ? 2 : 1));
  undo(h, p);
  assert.equal(map.cells[0], was);
  assert.ok(canRedo(h, p));
  redo(h, p);
  assert.notEqual(map.cells[0], was);
});

test("a stroke that changes nothing isn't recorded", () => {
  const p = clone(STARTER), h = createHistory(), map = p.maps[0];
  assert.equal(mapStroke(h, p, map, 0, map.cells[0]), false);
  assert.equal(canUndo(h, p), false);
});

test("a new stroke clears redo", () => {
  const p = clone(STARTER), h = createHistory(), map = p.maps[0];
  mapStroke(h, p, map, 0, 1);
  undo(h, p);
  mapStroke(h, p, map, 1, 1);
  assert.equal(canRedo(h, p), false);
});

test("steps for a deleted map are skipped", () => {
  const p = clone(STARTER), h = createHistory();
  const other = p.maps.findIndex((_, i) => i !== p.start.map);
  // remove "go to map" commands into it so removeMap allows the delete
  p.maps.forEach((m) => m.events.forEach((ev) => ev.pages.forEach((pg) => { pg.script = (pg.script ?? []).filter((c) => !(c.op === "warp" && c.map === other)); })));
  const keep = p.maps[p.start.map], gone = p.maps[other];
  const was = keep.cells[0];
  mapStroke(h, p, keep, 0, was === 1 ? 2 : 1);
  mapStroke(h, p, gone, 0, 3);
  assert.equal(removeMap(p, other), null);
  undo(h, p);                       // skips the deleted map's step
  assert.equal(keep.cells[0], was);
  assert.equal(canUndo(h, p), false);
});

test("character frames undo through ch.frames", () => {
  const p = clone(STARTER), h = createHistory(), ch = p.chars[0];
  const before = ch.frames.right;
  const next = before.map((f) => f.split("").reverse().join(""));
  record(h, { list: "chars", owner: ch, obj: ch.frames, key: "right", before, after: next, where: { tab: "art" } });
  ch.frames.right = next;
  undo(h, p);
  assert.deepEqual(ch.frames.right, before);
});

test("keeps at most 100 steps", () => {
  const p = clone(STARTER), h = createHistory(), map = p.maps[0];
  for (let i = 0; i < 120; i++) mapStroke(h, p, map, i % 200, (map.cells[i % 200] + 1) % p.tiles.length);
  let n = 0;
  while (undo(h, p)) n++;
  assert.equal(n, 100);
});
