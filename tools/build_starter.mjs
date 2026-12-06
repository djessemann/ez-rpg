// Builds src/core/starter.js (the sample project every new game starts from)
// from the text-grid art in art/starter/. Run: node tools/build_starter.mjs
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const read = (f) => readFileSync(root + f, "utf8");
const norm = (row) => row.replace(/\./g, "0");

// ---- tiles ----
const tiles = [];
let cur = null;
for (const raw of read("art/starter/tiles.txt").split("\n")) {
  const line = raw.split("#")[0].trim();
  if (!line) continue;
  if (line.startsWith("tile ")) {
    const [, name, pal, solid] = line.split(/\s+/);
    cur = { name, pal: +pal, solid: solid === "solid", rows: [] };
    tiles.push(cur);
  } else cur.rows.push(norm(line));
}
for (const t of tiles) {
  if (t.rows.length !== 16 || t.rows.some((r) => r.length !== 16)) throw new Error(`tile ${t.name} is not 16x16`);
  t.px = t.rows.join("");
  delete t.rows;
}

// ---- characters ----
function frames(file) {
  const out = {};
  let name = null;
  for (const raw of read(file).split("\n")) {
    const line = raw.split("#")[0].trim();
    if (!line || line.startsWith("palette")) continue;
    if (line.startsWith("frame ")) { name = line.split(/\s+/)[1]; out[name] = []; }
    else out[name].push(norm(line));
  }
  return out;
}
const mirror = (rows) => rows.map((r) => [...r].reverse().join(""));
const join = (rows) => rows.join("");

function character(name, pal, f) {
  return {
    name, pal,
    frames: {
      down: [join(f.down_0), join(mirror(f.down_0))],
      up: [join(f.up_0), join(mirror(f.up_0))],
      left: [join(mirror(f.right_0)), join(mirror(f.right_1))],
      right: [join(f.right_0), join(f.right_1)],
    },
  };
}

const hero = frames("art/starter/hero.txt");

// villager: same body, black hair instead of the helmet
const hairRows = { down_0: 4, up_0: 8, right_0: 4, right_1: 4 };
const villager = {};
for (const [k, rows] of Object.entries(hero))
  villager[k] = rows.map((r, y) => (y < hairRows[k] ? r.replace(/2/g, "1") : r));

// elder: long robe over the legs
const robe = ["...1122222211...", "...1222222221...", "...1222222221...", "...1111111111..."].map(norm);
const elder = {};
for (const [k, rows] of Object.entries(hero)) elder[k] = [...rows.slice(0, 12), ...robe];

const chars = [
  character("hero", 0, hero),
  character("villager", 1, villager),
  character("elder", 2, elder),
  character("sister", 3, villager),
];

// ---- maps ----
const T = Object.fromEntries(tiles.map((t, i) => [t.name, i]));
const key = { "#": T.void, ".": T.grass, T: T.tree, W: T.water, "=": T.path, B: T.wall, F: T.floor, D: T.door, R: T.roof };
const grid = (rows) => rows.join("").split("").map((c) => {
  if (!(c in key)) throw new Error("bad map char " + c);
  return key[c];
});

const village = grid([
  "TTTTTTTTTTTTTTTT",
  "T..............T",
  "T.....RRRR.....T",
  "T.....RRRR.....T",
  "T.....BBDB.....T",
  "T.......=......T",
  "T.......=......T",
  "T==============T",
  "T.......=......T",
  "T.WWW...=......T",
  "T.WWW...=...T..T",
  "T.......=......T",
  "T..T....=......T",
  "T.......=......T",
  "TTTTTTTTTTTTTTTT",
]);
const house = grid([
  "################",
  "################",
  "####BBBBBBBB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BFFFFFFB####",
  "####BBBDBBBB####",
  "################",
  "################",
  "################",
  "################",
  "################",
  "################",
]);

const project = {
  format: "ez-rpg",
  version: 1,
  title: "my rpg",
  palettes: {
    bg: [[0x0f, 0x00, 0x10, 0x30], [0x0f, 0x09, 0x1a, 0x29], [0x0f, 0x01, 0x11, 0x21], [0x0f, 0x07, 0x17, 0x37]],
    spr: [[0x0f, 0x0f, 0x12, 0x37], [0x0f, 0x0f, 0x16, 0x37], [0x0f, 0x0f, 0x00, 0x37], [0x0f, 0x0f, 0x14, 0x37]],
  },
  tiles,
  chars,
  switches: ["talked to elder"],
  start: { map: 0, x: 8, y: 8, dir: "down" },
  maps: [
    {
      name: "village",
      cells: village,
      events: [
        { x: 8, y: 4, pages: [{ trigger: "touch", char: null, script: [{ op: "warp", map: 1, x: 7, y: 7 }] }] },
        {
          x: 4, y: 6,
          pages: [{ trigger: "talk", char: 1, script: [{ op: "text", text: "The house up north belongs to my sister. She loves visitors!" }] }],
        },
        {
          x: 11, y: 5,
          pages: [
            {
              trigger: "talk", char: 2,
              script: [
                { op: "text", text: "Welcome, traveler! Everything in this village was made without writing a single line of code.\nTalk to me again!" },
                { op: "switch", sw: 0, on: true },
              ],
            },
            {
              cond: { sw: 0, on: true }, trigger: "talk", char: 2,
              script: [{ op: "text", text: "See? I remembered you. That's a switch at work." }],
            },
          ],
        },
      ],
    },
    {
      name: "house",
      cells: house,
      events: [
        { x: 7, y: 8, pages: [{ trigger: "touch", char: null, script: [{ op: "warp", map: 0, x: 8, y: 5 }] }] },
        { x: 9, y: 4, pages: [{ trigger: "talk", char: 3, script: [{ op: "text", text: "Oh, hello! Make yourself at home." }] }] },
      ],
    },
  ],
};

writeFileSync(root + "src/core/starter.js",
  "// Generated by tools/build_starter.mjs from art/starter/. Don't edit by hand.\n" +
  "export const STARTER = " + JSON.stringify(project) + ";\n");
console.log(`starter: ${tiles.length} tiles, ${chars.length} characters, ${project.maps.length} maps`);
