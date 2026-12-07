// Scrolling maps: walk around a 128x128 map and check that what's on screen
// is exactly what a fresh start at the same spot draws. Any mistake in the
// rows and columns written while scrolling shows up as a pixel difference.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Emu, engineBytes } from "./emu.mjs";
import { buildRom, encodeRow } from "../src/core/export.js";
import { STARTER } from "../src/core/starter.js";
import { clone, normalize, resizeMap } from "../src/core/project.js";

const W = 128, H = 128;

// Every tile walkable, the party invisible (so sprite animation and where
// the party stands can't differ),
// and a busy pattern that uses all four palettes.
function bigProject() {
  const p = clone(STARTER);
  p.tiles.forEach((t) => { t.solid = false; });
  const blank = "0".repeat(256);
  for (const c of p.classes) p.chars[c.char].frames = { down: [blank, blank], up: [blank, blank], left: [blank, blank], right: [blank, blank] };
  const cells = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) cells.push((x * 7 + y * 3 + ((x * y) >> 3)) % p.tiles.length);
  p.maps.push({ name: "big", w: W, h: H, cells, events: [
    { x: 41, y: 70, pages: [{ trigger: "talk", char: null, script: [{ op: "text", text: "A sign far from home." }] }] },
  ] });
  return p;
}

const boot = (p) => { const e = new Emu(buildRom(p, engineBytes()).rom); e.frames(40); return e; };
const step = (e, dir, n = 1) => { for (let i = 0; i < n; i++) e.press(dir, 2, 12); };
const startAt = (p, x, y, dir) => { const q = clone(p); q.start = { map: p.maps.length - 1, x, y, dir }; return q; };

function sameScreen(a, b, label) {
  let diff = 0;
  for (let i = 0; i < a.fb.length; i++) if (a.fb[i] !== b.fb[i]) diff++;
  assert.equal(diff, 0, `${label}: ${diff} pixels differ from a fresh start`);
}

test("walking across a big map draws exactly what a fresh start draws", () => {
  const p = bigProject();
  const e = boot(startAt(p, 2, 2, "down"));
  const route = [["right", 40], ["down", 70], ["left", 30], ["up", 50], ["right", 3], ["down", 1]];
  for (const [dir, n] of route) {
    step(e, dir, n);
    e.frames(10);
    const x = e.ram("px"), y = e.ram("py");
    sameScreen(e, boot(startAt(p, x, y, dir)), `after ${dir} ${n} at ${x},${y}`);
  }
});

test("a long wandering walk, including the far corner, still draws exactly right", () => {
  const p = bigProject();
  const e = boot(startAt(p, 100, 100, "down"));
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const dirs = ["down", "up", "left", "right", "right", "down"];  // drift toward the corner
  for (let i = 0; i < 24; i++) {
    const dir = dirs[Math.floor(rnd() * dirs.length)];
    step(e, dir, 1 + Math.floor(rnd() * 5));
    if (i % 4 === 3) {
      e.frames(10);
      sameScreen(e, boot(startAt(p, e.ram("px"), e.ram("py"), dir)), `wander ${i}`);
    }
  }
});

test("the hero can't walk off the edge of a big map", () => {
  const p = bigProject();
  const e = boot(startAt(p, 1, 1, "down"));
  step(e, "left", 3); step(e, "up", 3);
  assert.deepEqual([e.ram("px"), e.ram("py")], [0, 0]);
  const f = boot(startAt(p, W - 2, H - 2, "down"));
  step(f, "right", 3); step(f, "down", 3);
  assert.deepEqual([f.ram("px"), f.ram("py")], [W - 1, H - 1]);
});

test("a text box on a scrolled map puts the map back exactly when it closes", () => {
  const p = bigProject();
  const e = boot(startAt(p, 40, 70, "right"));
  const before = e.fb.slice();
  e.press("a", 2, 200);
  assert.equal(e.ram("box_open"), 1);
  e.press("a", 2, 60);
  assert.equal(e.ram("box_open"), 0);
  e.frames(10);
  let diff = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== e.fb[i]) diff++;
  assert.equal(diff, 0, `${diff} pixels differ after the box closed`);
});

test("rows are packed as runs when that's shorter", () => {
  assert.deepEqual(encodeRow([5, 5, 5, 5, 2]), [1, 4, 5, 1, 2]);
  assert.deepEqual(encodeRow([1, 2, 3]), [0, 1, 2, 3]);
});

test("old one-screen projects still load and get a size", () => {
  const p = clone(STARTER);
  p.version = 1;
  p.maps.forEach((m) => { delete m.w; delete m.h; });
  p.maps.splice(2);                                // the field and shed are new
  delete p.titleMap; delete p.titleName;           // so is the title picture
  p.maps[0].events = p.maps[0].events.filter((ev) => ev.y !== 14 && !(ev.x === 12 && ev.y === 12));
  normalize(p);
  assert.equal(p.maps[0].w, 16);
  assert.equal(p.maps[0].h, 15);
  assert.ok(buildRom(p, engineBytes()).rom.length > 0);
});

test("resizing keeps the top-left, fills new space, and protects the start", () => {
  const p = clone(STARTER);
  const m = p.maps[0];
  const corner = m.cells[0];
  assert.equal(resizeMap(p, 0, 40, 30).lost, 0);
  assert.equal(m.cells.length, 40 * 30);
  assert.equal(m.cells[0], corner);
  p.start = { map: 0, x: 30, y: 20, dir: "down" };
  assert.match(resizeMap(p, 0, 16, 15).error ?? "", /starts/);
  p.start = { map: 0, x: 8, y: 8, dir: "down" };
  const n = m.events.length;
  m.events.push({ x: 35, y: 25, pages: [{ trigger: "talk", char: null, script: [] }] });
  assert.equal(resizeMap(p, 0, 16, 15, true).lost, 1);   // dry run reports it
  assert.equal(m.events.length, n + 1);
  assert.equal(resizeMap(p, 0, 16, 15).lost, 1);
  assert.equal(m.events.length, n);
  assert.ok(resizeMap(p, 0, 8, 15).error);         // too small
});

test("a yes/no window that crosses the screen's wrap point puts the map back exactly", () => {
  const p = bigProject();
  // camera x = 10*16 - 112 = 48 px = tile 6, so the window (screen columns
  // 22-29) sits on nametable columns 28-35: it wraps.
  p.maps[p.maps.length - 1].events.push({ x: 11, y: 20, pages: [{ trigger: "talk", char: null, script: [{ op: "ask", text: "Sure?", sw: 0 }] }] });
  const e = boot(startAt(p, 10, 20, "right"));
  assert.equal(e.ram("cam_tx"), 6);
  e.frames(10);
  const before = e.fb.slice();
  e.press("a", 2, 120);
  assert.equal(e.ram("mn_n"), 2);
  e.press("a", 2, 60);
  e.frames(10);
  let diff = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== e.fb[i]) diff++;
  assert.equal(diff, 0, `${diff} pixels differ after the window closed`);
});
